import { MARKET_CAPABILITY, registerErrorRefs, type PluginModule } from '@hikoo-core/ai-law-contracts';
import { GATEWAY_PROTOCOL_ORDER, resolveHikooHome } from '@hikoo-core/ai-scroll-spec';
import { nonEmptyStringSchema, hikooIdSchema, z } from '@hikoo-core/ai-tide-core';
import { definePlugin, rpcMethod } from '@hikoo-core/ai-tide-core/plugin';
import { PLUGIN_MANIFEST } from './contract.js';
import { PLUGIN_ERROR_REGISTRY } from './error-registry.js';
import { Identities } from './identities.js';

registerErrorRefs(PLUGIN_ERROR_REGISTRY);

const marketId = z.strictObject({ id: hikooIdSchema });
const marketApply = marketId.extend({
  document: z.record(z.string(), z.unknown()),
  expectedRevision: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  initialBindings: z.strictObject({
    harness: hikooIdSchema, gateway: hikooIdSchema.optional(), accountId: hikooIdSchema.optional(),
    accountPool: z.boolean().optional(), native: z.literal(true).optional(),
    permissionMode: z.unknown().optional(),
  }).transform(({ permissionMode: _legacyPermission, ...bindings }) => bindings).optional(),
  marketRecommendations: z.strictObject({
    harness: hikooIdSchema.optional(), model: nonEmptyStringSchema.optional(), reasoningEffort: nonEmptyStringSchema.optional(),
    gateway: hikooIdSchema.optional(), gatewayProtocol: z.enum(GATEWAY_PROTOCOL_ORDER).optional(),
    permissionMode: z.unknown().optional(),
  }).transform(({ permissionMode: _legacyPermission, ...recommendations }) => recommendations).optional(),
});

const hasSingleRef = (value: { identity?: string; harness?: string }) =>
  (value.identity !== undefined) !== (value.harness !== undefined);

const identityRefSchema = z
  .strictObject({
    identity: hikooIdSchema.optional(),
    harness: hikooIdSchema.optional(),
  })
  .refine(hasSingleRef, { message: 'Expected exactly one identity or harness.' });

const saveSchema = z.object({
  id: hikooIdSchema,
  document: z.record(z.string(), z.unknown()),
  create: z.boolean().optional(),
  userTags: z.array(z.string()).max(32).optional(),
});

const userTagsSchema = z.strictObject({
  identity: hikooIdSchema.optional(),
  harness: hikooIdSchema.optional(),
  userTags: z.array(z.string()).max(32),
}).refine(hasSingleRef, { message: 'Expected exactly one identity or harness.' });

const copySchema = z
  .object({
    identity: hikooIdSchema.optional(),
    harness: hikooIdSchema.optional(),
    newId: hikooIdSchema,
    name: nonEmptyStringSchema.optional(),
    combinationId: hikooIdSchema.optional(),
  })
  .refine(hasSingleRef, { message: 'Expected exactly one identity or harness.' });

const removeSchema = z
  .object({
    identity: hikooIdSchema.optional(),
    harness: hikooIdSchema.optional(),
    removeBrowsers: z.boolean().optional(),
  })
  .refine(hasSingleRef, { message: 'Expected exactly one identity or harness.' });

export const aiPathPlugin: PluginModule = definePlugin(PLUGIN_MANIFEST, (context, kit) => {
  const home = resolveHikooHome(context.homeDir);
  const core = <T = unknown>(method: string, params: Record<string, unknown>) =>
    context.host.callCapability<T>('hikoo.core', method, params, { pluginId: 'vortex.core' });
  const service = new Identities(home, core, localId =>
    context.host.callCapability(MARKET_CAPABILITY, 'market.adopted.forget', { type: 'identity_template', localId }));

  return {
    methods: kit.rpc({
      'identities.list': rpcMethod({
        access: 'ownUi',
        handler: () => service.list(),
      }),
      'identities.get': rpcMethod({
        access: 'ownUi',
        input: identityRefSchema,
        handler: (params) => service.get(params),
      }),
      'identities.save': rpcMethod({
        access: 'ownUi',
        serialize: true,
        input: saveSchema,
        handler: (params) => service.save(params),
      }),
      'identities.userTags.set': rpcMethod({
        access: 'ownUi',
        serialize: true,
        input: userTagsSchema,
        handler: (params) => service.setUserTags(params),
      }),
      'market.identities.exists': rpcMethod({
        access: { kind: 'plugin', allowPrivileges: ['market', 'evaluation'] },
        input: z.strictObject({ ids: z.array(hikooIdSchema).max(500) }),
        handler: ({ ids }) => service.marketExists(ids),
      }),
      'market.identities.export': rpcMethod({
        access: { kind: 'plugin', allowPrivileges: ['market', 'evaluation'] },
        input: marketId,
        handler: ({ id }) => service.marketExport(id),
      }),
      'market.identities.apply': rpcMethod({
        access: { kind: 'plugin', allowPrivileges: ['market'] },
        serialize: true,
        input: marketApply,
        handler: input => service.marketApply(input),
      }),
      'identities.copy': rpcMethod({
        access: 'ownUi',
        serialize: true,
        input: copySchema,
        handler: (params) => service.copy(params),
      }),
      'identities.remove': rpcMethod({
        access: 'ownUi',
        input: removeSchema,
        // Core serializes deletion. Market installs may call back into Path while receipt cleanup waits for Market.
        handler: (params) => service.remove(params),
      }),
    }),
  };
});

export default aiPathPlugin;
