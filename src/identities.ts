import { readFile } from 'node:fs/promises';
import {
  conflict, failedPrecondition, invalidArgument, isVortexError, MARKET_MARKER, nativeHarnessAccountId, notFound, DETAIL_CODES,
  type AdapterCapabilitySummary, type CoreIdentityDocumentItem, type HarnessAccountsListResult,
  type HarnessAdapterInfo, type IdentityMarketRecommendations, type IdentityUserTagsResult,
} from '@hikoo-core/ai-law-contracts';
import {
  configDigest, object, parseJson, readCatalog, requireIdentityFile,
  type Catalog, type Document, type IdentitiesCatalogResult, type Kind,
} from '@hikoo-core/ai-scroll-spec';

export type IdentityItem = CoreIdentityDocumentItem;
type PathIdentityItem = IdentityItem & { adapterCapabilities: Record<string, AdapterCapabilitySummary> };
type IdentityCoreCall = <T = unknown>(method: string, params: Document) => Promise<T>;
type InitialBindings = {
  harness: string; gateway?: string; accountId?: string; accountPool?: boolean; native?: true;
};

const bindingFields = ['harness', 'gateway', 'accountId', 'accountPool', 'login', 'supply'] as const;
const excludedFields = [...bindingFields, 'permissionMode', 'marketRecommendations'] as const;

function marketDocument(document: Document) {
  const exposed = { ...document };
  for (const field of [...excludedFields, MARKET_MARKER, 'userTags', 'localCategories', 'category']) delete exposed[field];
  return exposed;
}

function labelText(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return undefined;
  const label = value.trim();
  return label && [...label].length <= 40 ? label : undefined;
}

function legacyIdentityDocument(document: Document): Document {
  const { tags, categories, ...readable } = document;
  if (typeof readable.avatar === 'string' && !readable.avatar.trim()) delete readable.avatar;
  const readableTags = Array.isArray(tags) ? [...new Set(tags.map(labelText).filter(tag => tag !== undefined))] : [];
  const readableCategories = [...new Set((Array.isArray(categories) ? categories : [categories])
    .map(labelText).filter(category => category !== undefined))].slice(0, 16);
  if (readableTags.length) readable.tags = readableTags;
  if (readableCategories.length) readable.categories = readableCategories;
  return readable;
}

export async function readIdentityCatalog(home: string, kinds: Kind[]): Promise<Catalog> {
  const catalog = await readCatalog(home, kinds);
  const errors: Catalog['errors'] = [];
  for (const issue of catalog.errors) {
    if (issue.kind === 'identity' && issue.file.endsWith('.json')) {
      try {
        const key = issue.file.slice(0, -5);
        const file = await requireIdentityFile(home, key);
        const document = object(JSON.parse(await readFile(file, 'utf8')), 'document');
        const resource = parseJson('identity', key, legacyIdentityDocument(document));
        catalog.resources.push({ ...resource, document });
        continue;
      } catch {
        // Keep the diagnostic when the legacy identity still cannot be read.
      }
    }
    errors.push(issue);
  }
  return { resources: catalog.resources, errors };
}

export class Identities {
  constructor(
    readonly home: string,
    private readonly core: IdentityCoreCall,
    private readonly forgetMarketIdentity: (localId: string) => Promise<unknown>,
  ) {}

  list() {
    return this.core<IdentitiesCatalogResult>('identities.catalog', { includeDocument: true });
  }

  get(params: Document) {
    return this.core<PathIdentityItem>('identities.get', params);
  }

  save(params: Document) {
    return this.core<PathIdentityItem>('identities.save', params);
  }

  setUserTags(params: Document) {
    return this.core<IdentityUserTagsResult>('identities.userTags.set', params);
  }

  copy(params: Document) {
    return this.core<PathIdentityItem>('identities.copy', params);
  }

  async remove(params: Document) {
    const result = await this.core<{ removed: true }>('identities.remove', params);
    if (typeof params.identity !== 'string') return result;
    try {
      await this.forgetMarketIdentity(params.identity);
    } catch (error) {
      if (isVortexError(error) && error.code === 'NOT_FOUND') return result;
      return { ...result, marketForgetError: error instanceof Error ? error.message : String(error) };
    }
    return result;
  }

  private async marketItem(id: string) {
    try {
      return await this.get({ identity: id });
    } catch (error) {
      if (isVortexError(error) && error.code === 'NOT_FOUND') return undefined;
      throw error;
    }
  }

  async marketExport(id: string) {
    const item = await this.marketItem(id);
    if (!item) return { exists: false, revision: null, document: null, excludedFields };
    const { harnessId: harness, targetId, gateway, accountId, accountPool, supply } = item;
    return { exists: true, revision: configDigest(item.document), document: marketDocument(item.document), excludedFields,
      localBindings: { harness, targetId, gateway, accountId, ...(accountPool && { accountPool }), ...(supply && { supply }) } };
  }

  async marketExists(ids: readonly string[]) {
    return { exists: Object.fromEntries(await Promise.all([...new Set(ids)].map(async id => {
      try {
        await requireIdentityFile(this.home, id);
        return [id, true] as const;
      } catch (error) {
        if (isVortexError(error) && error.code === 'NOT_FOUND') return [id, false] as const;
        throw error;
      }
    }))) };
  }

  private async validateInitialBindings(bindings: InitialBindings) {
    const { harness: id, gateway, accountId, accountPool, native } = bindings;
    if (native && (gateway || accountId || accountPool)) throw invalidArgument('Native supply cannot be combined with another route.');
    if (gateway && accountId) throw invalidArgument('An identity cannot use both a Harness account and a gateway.');
    if (accountPool !== undefined && typeof accountPool !== 'boolean') throw invalidArgument('accountPool must be a boolean.');
    if (accountPool && (gateway?.trim() || accountId))
      throw invalidArgument('An identity using the account pool cannot specify an account or gateway.');
    const { harnesses, adapters } = await this.core<{
      harnesses: { id: string; targetId: string }[]; adapters: HarnessAdapterInfo[];
    }>('harnesses.list', {});
    const harness = harnesses.find(row => row.id === id);
    if (!harness) throw notFound('Harness not found.', { code: 'HARNESS_NOT_FOUND' });
    if (native) return { harness: id, supply: { mode: 'locked-whitelist', whitelist: ['acct:' + nativeHarnessAccountId(harness.targetId)] } };
    const capabilities = adapters.find(adapter => adapter.targetId === harness.targetId)?.capabilities;
    if (accountPool && capabilities?.identityLogin !== true)
      throw failedPrecondition('Engine does not support managed accounts.', { code: DETAIL_CODES.IDENTITY_LOGIN_UNSUPPORTED });
    if (!accountId) return bindings;
    const { accounts } = await this.core<HarnessAccountsListResult>('harnessAccounts.list', {});
    const account = accounts.find(row => row.id === accountId);
    if (!account) throw notFound('Account not found.', { code: DETAIL_CODES.ACCOUNT_NOT_FOUND, accountId });
    if (capabilities?.identityLogin !== true) {
      throw failedPrecondition('Engine does not support managed accounts.', { code: DETAIL_CODES.IDENTITY_LOGIN_UNSUPPORTED });
    }
    if (account.targetId !== harness.targetId) {
      throw failedPrecondition('Account does not match the engine.', { code: DETAIL_CODES.ACCOUNT_TARGET_MISMATCH });
    }
    return bindings;
  }

  async marketApply({ id, document, expectedRevision, initialBindings, marketRecommendations }: {
    id: string; document: Document; expectedRevision: string | null;
    initialBindings?: InitialBindings; marketRecommendations?: IdentityMarketRecommendations;
  }) {
    const current = await this.marketItem(id);
    if (expectedRevision !== (current ? configDigest(current.document) : null)) {
      throw conflict('Identity configuration changed. Preview the market update again.');
    }
    const recommendations = marketRecommendations ?? current?.marketRecommendations;
    const next = { ...marketDocument(document), specVersion: document.specVersion ?? '1',
      ...(recommendations !== undefined && { marketRecommendations: recommendations }) };
    const saved = await this.save(current ? {
      id, document: { ...next, ...Object.fromEntries(bindingFields.map(field => [field, current.document[field]])) },
      expectedDocument: current.document, replaceDocument: true, preservePublicLabels: true,
    } : {
      id, document: { ...next, ...(initialBindings && await this.validateInitialBindings(initialBindings)) },
      create: true, preservePublicLabels: true,
    });
    return { revision: configDigest(saved.document) };
  }
}
