import registry from "./assistantCompanionKinds.json" with { type: "json" };

// JSON keys also define the TypeScript unions, so no second ID list is needed.
export const catalogCompanionKinds = Object.freeze(Object.keys(registry.catalog));
export const legacyCompanionKinds = Object.freeze(Object.keys(registry.legacy));
export const assistantCompanionKinds = Object.freeze([...catalogCompanionKinds, ...legacyCompanionKinds]);

const supportedKinds = new Set(assistantCompanionKinds);
const catalogKinds = new Set(catalogCompanionKinds);

export const isAssistantCompanionKind = (value) => typeof value === "string" && supportedKinds.has(value);
export const isCatalogCompanionKind = (value) => typeof value === "string" && catalogKinds.has(value);
