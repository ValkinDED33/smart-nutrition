

export const getIndexedValue = <T,>(items: readonly T[], requestedIndex: number) =>
  items.find((_, index) => index === requestedIndex);

export const getRotatedItems = <T,>(
  items: readonly T[],
  startIndex: number,
  count: number,
) => {
  if (items.length === 0) {
    return [];
  }

  const rotatedItems: T[] = [];
  Array.from({ length: Math.min(count, items.length) }).forEach((_, index) => {
    const normalizedIndex = (startIndex + index) % items.length;
    const item = items.at(normalizedIndex);

    if (item) {
      rotatedItems.push(item);
    }
  });

  return rotatedItems;
};

export const createLandingRotationStart = (itemCount: number) => {
  if (itemCount <= 0) {
    return 0;
  }

  if (globalThis.crypto?.getRandomValues) {
    const randomValues = new Uint32Array(1);
    globalThis.crypto.getRandomValues(randomValues);
    return (randomValues[0] ?? 0) % itemCount;
  }

  return Date.now() % itemCount;
};
