const normalizeName = (value) => String(value ?? "").trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
const normalizeBarcode = (value) => String(value ?? "").replace(/\D/g, "");
const nameTokens = (value) => value.replace(/[^\p{Letter}\p{Number}\s]+/gu, " ").split(/\s+/).filter(Boolean);

// Keep the existing heuristic shared by all adapters; apply it before the result limit.
export const createCatalogDuplicateMatcher = ({ name, barcode = "", excludeProductId = null }) => {
  const normalizedName = normalizeName(name);
  const normalizedBarcode = normalizeBarcode(barcode);
  if (!normalizedName && !normalizedBarcode) return null;
  const queryTokens = nameTokens(normalizedName);

  return (product) => {
    if (product.id === excludeProductId) return false;
    const productBarcode = normalizeBarcode(product.barcode);
    const productName = normalizeName(product.name);
    const productTokens = nameTokens(productName);
    const overlap = queryTokens.filter((token) => productTokens.includes(token)).length;
    const tokenThreshold = Math.min(2, queryTokens.length, productTokens.length);
    return Boolean(
      (normalizedBarcode && productBarcode && productBarcode === normalizedBarcode) ||
      productName === normalizedName ||
      (normalizedName.length >= 4 && (productName.includes(normalizedName) || normalizedName.includes(productName))) ||
      (tokenThreshold > 0 && overlap >= tokenThreshold)
    );
  };
};
