import type { ErrorRegistryEntry } from '@hikoo-core/ai-law-contracts';

export const PLUGIN_ERROR_REGISTRY: readonly ErrorRegistryEntry[] = [
  { code: 'HARNESS_NOT_FOUND', ref: 'PT-1009', categories: ['NOT_FOUND'], retryable: false },
];
