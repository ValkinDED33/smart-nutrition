import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "../../../app/store";
import { searchProducts } from "../../../shared/api/products";
import { productMatchesPreferences } from "@domain/user/preferences";
import {
  getProductPortionPresets,
} from "@domain/products/productPortions";
import type { MealEntry, MealType } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import { selectRecentProducts, selectSavedProducts } from "../selectors";
import { uniqueProductsByIdentity } from "../productIdentity";
import { MealEntryChangedError, mutateMealEntryDraftInCloud, removeMealEntryFromCloud, updateMealEntryInCloud } from "../mealCloudSync";
import { captureRemoteStateOwner, readCachedRemoteMeta, readCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { normalizeMealDraftProduct, type MealEntryDraftCommandBody } from "../../../../contracts/mealEntryDraft.mjs";

const selectProductPreferences = (state: RootState) => ({
  dietStyle: state.profile.dietStyle,
  allergies: state.profile.allergies,
  excludedIngredients: state.profile.excludedIngredients,
  adaptiveMode: state.profile.adaptiveMode,
});

export const useMealEntryEditor = (
  entry: MealEntry,
  copy: {
    saveFailed: string;
    entryChanged: string;
  }
) => {
  const dispatch = useDispatch<AppDispatch>();
  const savedProducts = useSelector(selectSavedProducts);
  const recentProducts = useSelector(selectRecentProducts);
  const meal = useSelector((state: RootState) => state.meal);
  const preferences = useSelector(selectProductPreferences, shallowEqual);
  const [open, setOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [quantity, setQuantity] = useState<number | "">(entry.quantity);
  const [mealType, setMealType] = useState<MealType>(entry.mealType);
  const [selectedProduct, setSelectedProduct] = useState<Product>(entry.product);
  const [owner] = useState(captureRemoteStateOwner);
  const [saving, setSaving] = useState(false);
  const [draftConfirmation, setDraftConfirmation] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const viewRevision = useRef(0);
  const originalEntry = useRef(entry);
  const draftRevision = useRef<string | null>(null);
  const draftFingerprint = useRef<string | undefined>(undefined);
  const retryCommand = useRef<{ key: string; body: MealEntryDraftCommandBody; baseVersion: string } | null>(null);
  const savedDraft = meal.entryDrafts?.find((draft) => draft.entryId === entry.id && draft.ownerUserId === owner.ownerUserId);
  const workingInput = JSON.stringify({ quantity, mealType, selectedProduct, searchQuery });
  const workingInputRef = useRef(workingInput);
  useLayoutEffect(() => { workingInputRef.current = workingInput; }, [workingInput]);
  const normalizedSearchQuery = searchQuery.trim();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!open || !normalizedSearchQuery) {
      return undefined;
    }

    let cancelled = false;
    const revision = viewRevision.current;
    const timer = window.setTimeout(async () => {
      try {
        const nextResults = await searchProducts(normalizedSearchQuery);

        if (!cancelled && owner.isCurrent() && viewRevision.current === revision) {
          setSearchResults(nextResults);
        }
      } catch {
        if (!cancelled && owner.isCurrent() && viewRevision.current === revision) {
          setSearchResults([]);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedSearchQuery, open, owner]);

  const resetDraft = useCallback(() => {
    setQuantity(entry.quantity);
    setMealType(entry.mealType);
    setSelectedProduct(entry.product);
    setSearchQuery("");
    setSearchResults([]);
  }, [entry]);

  const openEditor = useCallback(() => {
    if (inFlight.current || !owner.ownerUserId || !owner.isCurrent()) return;
    viewRevision.current += 1;
    originalEntry.current = entry;
    resetDraft();
    draftRevision.current = savedDraft?.revision ?? null;
    draftFingerprint.current = savedDraft?.originalFingerprint;
    retryCommand.current = null;
    if (savedDraft) {
      setQuantity(savedDraft.quantityInput === "" ? "" : Number(savedDraft.quantityInput.replace(",", ".")) || "");
      setMealType(savedDraft.mealType);
      setSelectedProduct(savedDraft.product);
      setSearchQuery(savedDraft.searchQuery);
    }
    setDraftConfirmation(null);
    setSaveError(null);
    setOpen(true);
  }, [entry, owner, resetDraft, savedDraft]);

  const closeEditor = useCallback(() => {
    viewRevision.current += 1;
    setOpen(false);
  }, []);

  const updateQuantityInput = useCallback((value: string) => {
    const parsedValue = Number(value);
    setQuantity(
      value === "" || !Number.isFinite(parsedValue)
        ? ""
        : Math.max(1, parsedValue)
    );
  }, []);

  const candidateProducts = useMemo(() => {
    const searchableResults = normalizedSearchQuery ? searchResults : [];

    return uniqueProductsByIdentity([
      entry.product,
      ...recentProducts,
      ...savedProducts,
      ...searchableResults,
    ])
      .filter((product) => productMatchesPreferences(product, preferences))
      .slice(0, 8);
  }, [
    entry.product,
    normalizedSearchQuery,
    preferences,
    recentProducts,
    savedProducts,
    searchResults,
  ]);

  const runMutation = useCallback(async (action: () => Promise<unknown>, close = true, confirmed?: () => void) => {
    if (inFlight.current || !owner.ownerUserId || !owner.isCurrent()) return;
    const revision = viewRevision.current;
    const inputAtStart = workingInputRef.current;
    inFlight.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await action();
      if (mounted.current && owner.isCurrent() && viewRevision.current === revision && workingInputRef.current === inputAtStart) {
        confirmed?.();
        if (close) setOpen(false);
      }
    } catch (error) {
      if (mounted.current && owner.isCurrent() && viewRevision.current === revision) {
        if (error instanceof MealEntryChangedError) setSaveError(copy.entryChanged);
        else setSaveError(copy.saveFailed);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [copy.entryChanged, copy.saveFailed, owner]);

  const runDraftCommand = useCallback(async (operation: "save" | "discard" | "apply") => {
    const product = normalizeMealDraftProduct(selectedProduct);
    const originalProduct = normalizeMealDraftProduct(originalEntry.current.product);
    if (!product || !originalProduct) throw new Error(copy.saveFailed);
    const expectedRevision = open ? draftRevision.current : savedDraft?.revision ?? null;
    const payload = { expectedRevision, ...(operation === "discard" ? {} : {
      ...(draftFingerprint.current ? { originalFingerprint: draftFingerprint.current } : { originalEntry: { ...originalEntry.current, product: originalProduct } }),
      input: { product, quantityInput: String(quantity), mealType, searchQuery },
    }) };
    const key = JSON.stringify({ operation, payload });
    if (retryCommand.current?.key !== key) retryCommand.current = {
      key, body: { ...payload, requestId: globalThis.crypto.randomUUID() },
      baseVersion: readCachedRemoteMeta({ allowStale: true })?.updatedAt ?? readCachedRemoteSnapshot()?.updatedAt ?? "",
    };
    const command = retryCommand.current;
    return mutateMealEntryDraftInCloud(dispatch, operation, entry.id, command.body, command.baseVersion);
  }, [copy.saveFailed, dispatch, entry.id, mealType, open, quantity, savedDraft?.revision, searchQuery, selectedProduct]);

  const saveDraft = useCallback(async () => {
    let revision: string | null = null, fingerprint: string | undefined;
    await runMutation(async () => {
      const result = await runDraftCommand("save");
      const draft = result.meal.entryDrafts?.find((item) => item.entryId === entry.id);
      revision = draft?.revision ?? null; fingerprint = draft?.originalFingerprint;
    }, false, () => { draftRevision.current = revision; draftFingerprint.current = fingerprint; retryCommand.current = null; setDraftConfirmation(workingInputRef.current); });
  }, [entry.id, runDraftCommand, runMutation]);

  const discardDraft = useCallback(async () => {
    await runMutation(() => runDraftCommand("discard"), false, () => {
      draftRevision.current = null; draftFingerprint.current = undefined; retryCommand.current = null;
      originalEntry.current = entry; resetDraft(); setDraftConfirmation(null);
    });
  }, [entry, resetDraft, runDraftCommand, runMutation]);

  const saveEditor = useCallback(async () => {
    if (typeof quantity !== "number" || quantity <= 0) {
      return;
    }

    if (draftRevision.current) {
      await runMutation(() => runDraftCommand("apply"));
      return;
    }
    await runMutation(() => updateMealEntryInCloud(dispatch, meal, {
        id: entry.id,
        product: selectedProduct,
        quantity,
        mealType,
      }, originalEntry.current));
  }, [dispatch, entry.id, meal, mealType, quantity, runDraftCommand, runMutation, selectedProduct]);

  const removeEntry = useCallback(async () => {
    await runMutation(() => removeMealEntryFromCloud(dispatch, meal, entry.id));
  }, [dispatch, entry.id, meal, runMutation]);

  return {
    candidateProducts,
    closeEditor,
    entryCalories: (entry.product.nutrients.calories * entry.quantity) / 100,
    mealType,
    open,
    openEditor,
    portionPresets: getProductPortionPresets(selectedProduct.unit),
    quantity,
    removeEntry,
    saveEditor,
    searchQuery,
    selectedProduct,
    saveError,
    savedDraft,
    saveDraft,
    discardDraft,
    draftConfirmed: draftConfirmation === workingInput,
    saving,
    setMealType,
    setQuantity,
    setSearchQuery,
    setSelectedProduct,
    updateQuantityInput,
  };
};
