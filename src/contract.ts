import {
  PLUGIN_MANIFEST_VERSION,
  PLUGIN_PROTOCOL_MAJOR,
  type PluginManifest,
} from '@hikoo-core/ai-law-contracts';

export type { AdapterCapabilitySummary, CoreIdentityRef, CoreIdentityIssue, CoreIdentityItem } from '@hikoo-core/ai-law-contracts';

export const PLUGIN_ID = 'hikoo.path-of-ai';
export const PLUGIN_NAME = '身份 · Identities';

export const IDENTITY_METHODS = [
  'identities.list',
  'identities.get',
  'identities.save',
  'identities.userTags.set',
  'market.identities.export',
  'market.identities.exists',
  'market.identities.apply',
  'identities.copy',
  'identities.remove',
] as const;

export const PLUGIN_MANIFEST: PluginManifest = {
  manifestVersion: PLUGIN_MANIFEST_VERSION,
  protocolMajor: PLUGIN_PROTOCOL_MAJOR,
  id: PLUGIN_ID,
  name: PLUGIN_NAME,
  version: '0.1.10',
  kind: 'composite',
  description: 'Manage open identities without copying native login or browser data.',
  privileges: ['identity-auth', 'harness', 'avatar'],
  capabilities: [{ name: 'identities', version: 1, methods: [...IDENTITY_METHODS] }],
  entry: { module: './dist/index.js' },
  ui: { entry: 'ui/index.html', title: PLUGIN_NAME, modes: ['embedded', 'standalone'] },
};
