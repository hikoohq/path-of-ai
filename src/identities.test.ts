import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { notFound, type RpcCallContext } from '@hikoo-core/ai-law-contracts';
import type { Document } from '@hikoo-core/ai-scroll-spec';
import { aiPathPlugin } from './plugin.js';
import { temporaryHome } from './testing/home.js';

test('Path relays identity list and copy with caller checks', async t => {
  const home = await temporaryHome(t);
  const ownUi = { callerKind: 'ui', callerId: aiPathPlugin.manifest.id } as const;
  const base = { specVersion: '1', harness: 'local' };
  const catalog = { identities: [], harnesses: [], tools: [], gateways: [], adapterProtocols: {}, adapterCapabilities: {}, issues: [] };
  const copy = { harness: 'local', newId: 'copy', combinationId: 'review' }, copied = { ref: { identity: 'copy' }, document: base, adapterCapabilities: {} };
  const handlers: Record<string, (params: Document) => unknown> = {
    'identities.catalog': p => { assert.deepEqual(p, { includeDocument: true }); return catalog; },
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
      return { ref: { identity: p.identity }, document, ...(document.accountPool === true && { accountPool: true }) };
    },
    'identities.save': p => {
      saved.set(String(p.id), p.document as Document);
      return { ref: { identity: p.id }, document: p.document };
    },
    'identities.userTags.set': p => ({ ref: { identity: p.identity }, userTags: p.userTags }),
    'identities.remove': () => ({ removed: true }),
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
  assert.deepEqual(await call('identities.save', { id: 'eng', document: doc, create: false }), { ref: { identity: 'eng' }, document: doc });
  assert.deepEqual(await call('identities.userTags.set', { identity: 'eng', userTags: ['core'] }), { ref: { identity: 'eng' }, userTags: ['core'] });
  assert.deepEqual(await call('identities.remove', { identity: 'eng', removeBrowsers: true }), { removed: true });
  await assert.rejects(call('identities.get', { identity: 'eng', harness: 'local' }), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(call('identities.remove', {}), { code: 'INVALID_ARGUMENT' });
  await assert.rejects(call('identities.remove', { identity: 'eng' }, { callerKind: 'plugin', callerId: 'hikoo.market' }), { code: 'FORBIDDEN' });

  const market = { callerKind: 'plugin', callerId: 'hikoo.market', callerPrivileges: ['market'] } as const;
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
  assert.ok(calls.every(c => c.capability === 'hikoo.core'));
});
