import { create } from "zustand";
import type { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";

type SearchOwner = ReturnType<typeof captureRemoteStateOwner>;
type SearchHistory = { categoryFilter: string; recentQueries: string[] };

interface MealSearchState extends SearchHistory {
  owner: SearchOwner | null;
  clearRecentQueries: (owner: SearchOwner) => void;
  rememberQuery: (query: string, owner: SearchOwner) => void;
  setCategoryFilter: (categoryFilter: string, owner: SearchOwner) => void;
}

export const useMealSearchStore = create<MealSearchState>()((set) => {
  const updateHistory = (owner: SearchOwner, update: (state: SearchHistory) => SearchHistory) => {
    if (!owner.ownerUserId || !owner.isCurrent()) return;
    set((state) => ({ owner, ...update(state.owner?.isCurrent() ? state : { categoryFilter: "all", recentQueries: [] }) }));
  };
  return {
    owner: null,
    categoryFilter: "all",
    recentQueries: [],
    clearRecentQueries: (owner) => updateHistory(owner, (state) => ({ ...state, recentQueries: [] })),
    rememberQuery: (query, owner) => {
      const normalizedQuery = query.trim();

      if (normalizedQuery.length < 2) {
        return;
      }

      updateHistory(owner, (state) => ({
        categoryFilter: state.categoryFilter,
        recentQueries: [
          normalizedQuery,
          ...state.recentQueries.filter(
            (item) => item.toLowerCase() !== normalizedQuery.toLowerCase()
          ),
        ].slice(0, 8),
      }));
    },
    setCategoryFilter: (categoryFilter, owner) => updateHistory(owner, (state) => ({ ...state, categoryFilter })),
  };
});
