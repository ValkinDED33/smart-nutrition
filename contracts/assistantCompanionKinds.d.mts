import type registry from "./assistantCompanionKinds.json";

export type CatalogCompanionKind = keyof typeof registry.catalog;
export type LegacyCompanionKind = keyof typeof registry.legacy;
export type AssistantCompanionKind = CatalogCompanionKind | LegacyCompanionKind;

export const catalogCompanionKinds: readonly CatalogCompanionKind[];
export const legacyCompanionKinds: readonly LegacyCompanionKind[];
export const assistantCompanionKinds: readonly AssistantCompanionKind[];
export function isAssistantCompanionKind(value: unknown): value is AssistantCompanionKind;
export function isCatalogCompanionKind(value: unknown): value is CatalogCompanionKind;
