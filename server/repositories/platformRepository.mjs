export const createPlatformRepository = (storage) => ({
  ...(typeof storage.createCatalogSubmission === "function" ? { createCatalogSubmission: (actorId, command, dailyLimit) => storage.createCatalogSubmission(actorId, command, dailyLimit) } : {}),
  ...(typeof storage.listCatalogRecipes === "function" ? { listCatalogRecipes: (query) => storage.listCatalogRecipes(query) } : {}),
  ...(typeof storage.mutateCatalogRecipe === "function" ? { mutateCatalogRecipe: (actorId, publicationId, command) => storage.mutateCatalogRecipe(actorId, publicationId, command) } : {}),
  findUserById: (userId) => storage.findUserById(userId),
  listUsers: () => storage.listUsers(),
  updateUserRole: (payload) => storage.updateUserRole(payload),
  updateUserBan: (payload) => storage.updateUserBan(payload),
  hasUserWithRole: (role) => storage.hasUserWithRole(role),
  promoteUserByEmailToOwner: (email) =>
    storage.promoteUserByEmailToOwner?.(email) ??
    storage.promoteUserByEmailToSuperAdmin?.(email) ??
    null,
  promoteUserByEmailToSuperAdmin: (email) =>
    storage.promoteUserByEmailToOwner?.(email) ??
    storage.promoteUserByEmailToSuperAdmin?.(email) ??
    null,
  createAuditLog: (entry) => storage.createAuditLog(entry),
  listAuditLogs: (limit) => storage.listAuditLogs(limit),
  listContentReportLogs: (limit) => storage.listContentReportLogs(limit),
  countCatalogProductsByOwnerSince: (userId, sinceIso) =>
    storage.countCatalogProductsByOwnerSince(userId, sinceIso),
  findCatalogProductById: (productId) => storage.findCatalogProductById(productId),
  listCatalogProducts: (options) => storage.listCatalogProducts(options),
  findCatalogDuplicateCandidates: (options) => storage.findCatalogDuplicateCandidates(options),
  insertCatalogProduct: (product) => storage.insertCatalogProduct(product),
  updateCatalogProduct: (product) => storage.updateCatalogProduct(product),
  createCatalogProductVersion: (version) => storage.createCatalogProductVersion(version),
});
