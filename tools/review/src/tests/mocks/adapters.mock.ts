import { API_REVIEW_ADAPTERS } from '../../vendors/registry.ts';

export const ADAPTERS = Object.values(API_REVIEW_ADAPTERS).map((adapter) => [adapter.name, adapter] as const);
