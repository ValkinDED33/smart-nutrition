import type { Product } from "../src/domain/products/types";
import type { MealEntry, MealType } from "../src/domain/meal/types";
export interface MealEntryDraftInput {
  product: Product;
  quantityInput: string;
  mealType: MealType;
  searchQuery: string;
}
export interface MealEntryDraft extends MealEntryDraftInput {
  entryId: string;
  ownerUserId: string;
  requestId: string;
  revision: string;
  updatedAt: string;
  originalFingerprint: string;
}
export interface MealEntryDraftReceipt { requestId: string; ownerUserId: string; commandHash: string; updatedAt: string }
export interface MealIntakeDraftInput {
  product: Product;
  quantityInput: string;
  mealType: MealType;
  origin: MealEntry["origin"];
}
export interface MealIntakeDraft extends MealIntakeDraftInput {
  draftId: string;
  ownerUserId: string;
  requestId: string;
  revision: string;
  updatedAt: string;
}
export interface MealIntakeDraftCommandBody {
  requestId: string;
  expectedRevision: string | null;
  input?: MealIntakeDraftInput;
}
export interface MealEntryDraftCommandBody {
  requestId: string;
  expectedRevision: string | null;
  originalEntry?: MealEntry;
  originalFingerprint?: string;
  input?: MealEntryDraftInput;
}
export const MAX_MEAL_ENTRY_DRAFTS: number;
export const MAX_MEAL_INTAKE_DRAFTS: number;
export const MAX_MEAL_ENTRY_COMMAND_RECEIPTS: number;
export function normalizeMealDraftProduct(value: unknown): Product | null;
export function normalizeMealEntryDraftInput(value: unknown): MealEntryDraftInput | null;
export function normalizeMealEntryDraft(value: unknown, ownerUserId?: string): MealEntryDraft | null;
export function normalizeMealIntakeDraftInput(value: unknown): MealIntakeDraftInput | null;
export function normalizeMealIntakeDraft(value: unknown, ownerUserId?: string): MealIntakeDraft | null;
export function normalizeMealDraftState(value: unknown, ownerUserId?: string): {
  entryDrafts: MealEntryDraft[];
  entryDraftReceipts: MealEntryDraftReceipt[];
  intakeDrafts: MealIntakeDraft[];
  intakeDraftReceipts: MealEntryDraftReceipt[];
};
