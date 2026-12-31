import { strict as assert } from 'node:assert';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { notFound, type RpcCallContext } from '@hikoo-core/ai-law-contracts';
import { parseJson, type Document, type Identity } from '@hikoo-core/ai-scroll-spec';
import { aiPathPlugin } from './plugin.js';
import { temporaryHome } from './testing/home.js';

test('market identity existence checks the local file without invoking Core', async t => {
  const home = await temporaryHome(t), directory = join(home, 'identities');
  await mkdir(directory, { recursive: true });
  const file = join(directory, 'existing.json');
  await writeFile(file, '{');
  await symlink(file, join(directory, 'link.json'));
  const plugin = await aiPathPlugin.activate({ pluginId: aiPathPlugin.manifest.id, homeDir: home, dataDir: home, configDir: home, cacheDir: home, logger: console,
    host: { async callCapability() { throw new Error('Existence must stay local.'); },
      listCapabilityProviders: () => [], listCapabilities: () => [], emitEvent() {}, onEvent: () => () => undefined } });
  t.after(() => plugin.dispose?.());
  const exists = plugin.methods!['market.identities.exists'];
  const market = { callerKind: 'plugin', callerId: 'hikoo.market', callerPrivileges: ['market'] } as const;
  assert.deepEqual(await exists({ ids: ['existing', 'missing', 'constructor', 'existing'] }, market),
    { exists: { existing: true, missing: false, constructor: false } });
  await assert.rejects(async () => exists({ ids: ['link'] }, market), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(async () => exists({ ids: Array(501).fill('existing') }, market), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(async () => exists({ ids: ['existing'] }, { callerKind: 'plugin', callerId: 'other' }), { code: 'FORBIDDEN' });
});

test('Path relays identity quota buckets from Core catalog and get with caller checks', async t => {
  const home = await temporaryHome(t);
  const ownUi = { callerKind: 'ui', callerId: aiPathPlugin.manifest.id } as const;
  const base = { specVersion: '1', harness: 'local' };
  const derived = { ref: { identity: 'spark' }, model: 'gpt-5.3-codex-spark', quotaBuckets: ['spark'], document: base };
  const native = { ref: { harness: 'local' }, default: true, document: base };
  const catalog = { identities: [derived, native], harnesses: [], tools: [], gateways: [], adapterProtocols: {}, adapterCapabilities: {}, issues: [] };
  const copy = { harness: 'local', newId: 'copy', combinationId: 'review' }, copied = { ref: { identity: 'copy' }, document: base, adapterCapabilities: {} };
  const handlers: Record<string, (params: Document) => unknown> = {
    'identities.catalog': p => { assert.deepEqual(p, { includeDocument: true }); return catalog; },
    'identities.get': p => { assert.deepEqual(p, derived.ref); return derived; },
    'identities.copy': p => { assert.deepEqual(p, copy); return copied; },
  };
  const { methods } = await aiPathPlugin.activate({ pluginId: ownUi.callerId, homeDir: home, dataDir: home, configDir: home, cacheDir: home, logger: console,
    host: { async callCapability<T>(capability: string, method: string, params: Document = {}) {
      assert.equal(capability, 'hikoo.core');
      assert.ok(handlers[method], method);
      return await handlers[method](params) as T;
    }, listCapabilityProviders: () => [], listCapabilities: () => [], emitEvent() {}, onEvent: () => () => undefined } });
  const call = async <T = unknown>(method: string, params: Document = {}, caller: RpcCallContext = ownUi) => await methods![method](params, caller) as T;
  assert.deepEqual(await call('identities.list'), catalog);
  assert.deepEqual(await call('identities.get', derived.ref), derived);
  assert.deepEqual(await call('identities.copy', copy), copied);
  await assert.rejects(call('identities.copy', { ...copy, identity: 'extra' }), { code: 'INVALID_ARGUMENT' });
  for (const method of ['identities.list', 'identities.get', 'identities.save'])
    await assert.rejects(call(method, copy, { callerKind: 'plugin', callerId: 'other' }), { code: 'FORBIDDEN' });

});

test('Path relays identity changes and validates locally selected Market accounts', async t => {
  const home = await temporaryHome(t);
  const ownUi = { callerKind: 'ui', callerId: aiPathPlugin.manifest.id } as const;
  const calls: Array<{ capability: string; method: string; params: Document }> = [];
  const doc = { specVersion: '1', harness: 'local', name: 'Engineer' };
  let identityLogin = true;
  const saved = new Map<string, Document>([['eng', doc]]);
  const handlers: Record<string, (p: Document) => unknown> = {
    'identities.get': p => {
      const document = saved.get(String(p.identity));
      if (!document) throw notFound('Identity not found.');
      const { marketRecommendations, permissionMode, supply } = parseJson('identity', String(p.identity), document) as Identity;
      return { ref: { identity: p.identity }, document, ...(document.accountPool === true && { accountPool: true }),
        ...(marketRecommendations && { marketRecommendations }), ...(permissionMode && { permissionMode }), ...(supply && { supply }) };
    },
    'identities.save': p => {
      saved.set(String(p.id), p.document as Document);
      return { ref: { identity: p.id }, document: p.document, ...(p.userTags !== undefined && { userTags: p.userTags }) };
    },
    'identities.userTags.set': p => ({ ref: { identity: p.identity }, userTags: p.userTags }),
    'harnesses.list': () => ({ harnesses: [{ id: 'local', targetId: 'engine' }], adapters: [{ targetId: 'engine', capabilities: { identityLogin } }] }),
    'harnessAccounts.list': () => ({ accounts: [{ id: 'local-account', targetId: 'engine' }, { id: 'foreign', targetId: 'other-engine' }] }),
  };
  const { methods } = await aiPathPlugin.activate({
    pluginId: ownUi.callerId, homeDir: home, dataDir: home, configDir: home, cacheDir: home, logger: console,
    host: {
      async callCapability<T>(capability: string, method: string, params: Document = {}) {
        calls.push({ capability, method, params });
        assert.ok(handlers[method], method);
        return await handlers[method](params) as T;
      },
      listCapabilityProviders: () => [], listCapabilities: () => [], emitEvent() {}, onEvent: () => () => undefined,
    },
  });
  const call = <T = unknown>(method: string, params: Document = {}, caller: RpcCallContext = ownUi) => methods![method](params, caller) as Promise<T>;

  assert.deepEqual(await call('identities.get', { identity: 'eng' }), { ref: { identity: 'eng' }, document: doc });
  const edit = { id: 'eng', document: { ...doc, name: 'Edited' }, create: false, userTags: ['single save'] };
  const beforeEdit = calls.length;
  assert.deepEqual(await call('identities.save', edit), { ref: { identity: 'eng' }, document: edit.document, userTags: edit.userTags });
  assert.deepEqual(calls.slice(beforeEdit), [{ capability: 'hikoo.core', method: 'identities.save', params: edit }]);
  assert.deepEqual(await call('identities.userTags.set', { identity: 'eng', userTags: ['core'] }), { ref: { identity: 'eng' }, userTags: ['core'] });
  await assert.rejects(call('identities.get', { identity: 'eng', harness: 'local' }), { code: 'INVALID_ARGUMENT' });

  const market = { callerKind: 'plugin', callerId: 'hikoo.market', callerPrivileges: ['market'] } as const;
  const direct = { id: 'direct', document: { ...doc, model: 'chosen' }, initialBindings: { harness: 'local', native: true } };
  const created = await call<{ revision: string }>('market.identities.apply', { ...direct, expectedRevision: null }, market);
  const locked = { ...direct.document, supply: { mode: 'locked-whitelist', whitelist: ['acct:native-engine'] } };
  assert.deepEqual(saved.get('direct'), locked);
  await call('market.identities.apply', { id: 'direct', document: direct.document, expectedRevision: created.revision }, market);
  assert.deepEqual((await call<{ document: Document }>('market.identities.export', { id: 'direct' }, market)).document.supply, undefined);
  assert.deepEqual(saved.get('direct')?.supply, locked.supply);
  const local = await call<{ localBindings: Document }>('market.identities.export', { id: 'direct' }, market);
  assert.deepEqual(local.localBindings.supply, locked.supply);
  const apply = (accountId: string) => call('market.identities.apply', {
    id: 'adopted', expectedRevision: null, document: { ...doc, accountId: 'foreign' }, initialBindings: { harness: 'local', accountId },
  }, market);
  await assert.rejects(apply('foreign'), { code: 'FAILED_PRECONDITION', details: { code: 'ACCOUNT_TARGET_MISMATCH' } });
  await apply('local-account');
  assert.deepEqual(calls.at(-1)?.params, { id: 'adopted', document: { ...doc, accountId: 'local-account' }, create: true, preservePublicLabels: true });
  const pool = (bindings: Document = {}) => call('market.identities.apply', {
    id: 'pool', expectedRevision: null, document: { ...doc, accountId: 'foreign' },
    initialBindings: { harness: 'local', accountPool: true, ...bindings },
  }, market);
  await assert.rejects(pool({ gateway: 'gateway' }), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(pool({ accountId: 'local-account' }), { code: 'INVALID_ARGUMENT' });
  identityLogin = false;
  await assert.rejects(pool(), { code: 'FAILED_PRECONDITION', details: { code: 'IDENTITY_LOGIN_UNSUPPORTED' } });
  identityLogin = true;
  await pool();
  assert.deepEqual(saved.get('pool'), { ...doc, accountPool: true });
  const exported = await call<{ excludedFields: string[]; document: Document; localBindings: Document }>(
    'market.identities.export', { id: 'pool' }, market);
  assert.ok(exported.excludedFields.includes('accountPool'));
  assert.equal(exported.document.accountPool, undefined);
  assert.equal(exported.localBindings.accountPool, true);

  const marketRecommendations = { harness: 'engine', model: 'market-model', reasoningEffort: 'high' };
  const downloaded = { id: 'downloaded', expectedRevision: null, marketRecommendations: { ...marketRecommendations, permissionMode: 'full-access' },
    document: { ...doc, model: 'market-model', reasoningEffort: 'high', permissionMode: 'full-access' } };
  await assert.rejects(call('market.identities.apply', { ...downloaded, marketRecommendations: { apiKey: 'fixture' } }, market),
    { code: 'INVALID_ARGUMENT' });
  const { revision } = await call<{ revision: string }>('market.identities.apply', downloaded, market);
  assert.deepEqual(saved.get('downloaded'), { specVersion: '1', name: 'Engineer', model: 'market-model', reasoningEffort: 'high', marketRecommendations });
  saved.set('downloaded', { ...saved.get('downloaded'), permissionMode: 'full-access' });
  const legacy = await call<{ revision: string; excludedFields: string[]; localBindings: Document }>('market.identities.export', { id: 'downloaded' }, market);
  assert.notEqual(legacy.revision, revision);
  assert.ok(legacy.excludedFields.includes('permissionMode'));
  assert.equal(legacy.localBindings.permissionMode, undefined);
  const nextRecommendations = { ...marketRecommendations, model: 'next-model' };
  const next = await call<{ revision: string }>('market.identities.apply', { ...downloaded, expectedRevision: legacy.revision,
    marketRecommendations: { ...nextRecommendations, permissionMode: 'read-only' } }, market);
  assert.equal(saved.get('downloaded')?.permissionMode, undefined);
  assert.deepEqual(saved.get('downloaded')?.marketRecommendations, nextRecommendations);
  await call('market.identities.apply', { id: 'downloaded', expectedRevision: next.revision, document: downloaded.document }, market);
  assert.deepEqual(saved.get('downloaded')?.marketRecommendations, nextRecommendations);
  const publication = await call<{ excludedFields: string[]; document: Document }>('market.identities.export', { id: 'downloaded' }, market);
  assert.ok(publication.excludedFields.includes('marketRecommendations'));
  assert.equal(Object.hasOwn(publication.document, 'marketRecommendations'), false);
  assert.equal(publication.document.model, 'market-model');
  assert.equal(publication.document.reasoningEffort, 'high');
  await call('market.identities.apply', { ...downloaded, id: 'restricted', marketRecommendations: nextRecommendations,
    initialBindings: { harness: 'local', permissionMode: 'full-access' },
    document: { ...downloaded.document, permissionMode: 'read-only' } }, market);
  assert.equal(saved.get('restricted')?.permissionMode, undefined);
  assert.ok(calls.every(c => c.capability === 'hikoo.core'));
});

test('Path removes the named identity before clearing its market receipt', { timeout: 5000 }, async t => {
  const home = await temporaryHome(t);
  const ownUi = { callerKind: 'ui', callerId: aiPathPlugin.manifest.id } as const;
  const market = { callerKind: 'plugin', callerId: 'hikoo.market', callerPrivileges: ['market'] } as const;
  const calls: Array<[string, string, Document]> = [];
  const removed = { removed: true };
  let removeError: Error | undefined, forgetError: Error | undefined;
  let installAnotherIdentity: (() => Promise<unknown>) | undefined;
  const { methods } = await aiPathPlugin.activate({
    pluginId: ownUi.callerId, homeDir: home, dataDir: home, configDir: home, cacheDir: home, logger: console,
    host: {
      async callCapability<T>(capability: string, method: string, params: Document = {}) {
        calls.push([capability, method, params]);
        if (method === 'market.adopted.forget') {
          if (forgetError) throw forgetError;
          await installAnotherIdentity?.();
          return removed as T;
        }
        if (method === 'identities.remove') {
          if (removeError) throw removeError;
          return removed as T;
        }
        if (method === 'identities.get') throw notFound('Identity not found.');
        if (method === 'identities.save') return { document: params.document } as T;
        assert.fail(`Unexpected method ${method}`);
      },
      listCapabilityProviders: () => [], listCapabilities: () => [], emitEvent() {}, onEvent: () => () => undefined,
    },
  });
  const remove = async (params: Document, caller: RpcCallContext = ownUi) => methods!['identities.remove'](params, caller);
  const input = { identity: 'adopted', removeBrowsers: true };
  const namedRemoval = ['hikoo.core', 'identities.remove', input];
  const cleanup = ['market', 'market.adopted.forget', { type: 'identity_template', localId: 'adopted' }];

  await assert.rejects(remove({}), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(remove(input, market), { code: 'FORBIDDEN' });
  assert.deepEqual(await remove(input), removed);
  assert.deepEqual(calls.splice(0), [namedRemoval, cleanup]);
  assert.deepEqual(await remove({ identity: 'adopted' }), removed);
  assert.deepEqual(calls.splice(0), [['hikoo.core', 'identities.remove', { identity: 'adopted' }], cleanup]);
  assert.deepEqual(await remove({ harness: 'native' }), removed);
  assert.deepEqual(calls.splice(0), [['hikoo.core', 'identities.remove', { harness: 'native' }]]);

  removeError = notFound('Identity not found.');
  await assert.rejects(remove(input), { code: 'NOT_FOUND' });
  assert.deepEqual(calls.splice(0), [namedRemoval]);
  removeError = undefined;

  forgetError = notFound('No market plugin registered.', { capability: 'market' });
  assert.deepEqual(await remove(input), removed);
  assert.deepEqual(calls.splice(0), [namedRemoval, cleanup]);
  forgetError = new Error('Receipt write failed.');
  assert.deepEqual(await remove(input), { removed: true, marketForgetError: forgetError.message });
  assert.deepEqual(calls.splice(0), [namedRemoval, cleanup]);

  forgetError = undefined;
  installAnotherIdentity = async () => methods!['market.identities.apply']({ id: 'another', document: {}, expectedRevision: null }, market);
  assert.deepEqual(await remove(input), removed);
  assert.deepEqual(calls.splice(0).map(([, method]) => method),
    ['identities.remove', 'market.adopted.forget', 'identities.get', 'identities.save']);
});
