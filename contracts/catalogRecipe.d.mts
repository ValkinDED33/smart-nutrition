import type { MealTemplateItem, MealType } from "../src/domain/meal/types";

export interface CatalogRecipeContent { title: string; description: string; mealType: MealType; steps: string[]; items: MealTemplateItem[] }
export type CatalogRecipeStatus = "pending" | "approved" | "rejected" | "withdrawn";
export interface CatalogRecipeItem {
  id: string; ownerUserId: string; version: number; updatedAt: string; status: CatalogRecipeStatus; content: CatalogRecipeContent;
  publishedAt?: string; sourceTemplateId?: string; reason?: string | null; hasPublishedVersion?: boolean;
}
export interface CatalogRecipeCommand {
  requestId: string; expectedVersion: number | null; sourceTemplateId?: string; content?: CatalogRecipeContent;
  operation: "submit" | "withdraw" | "approve" | "reject"; reason?: string;
}
export interface CatalogRecipePage { viewerUserId: string; items: CatalogRecipeItem[]; nextCursor: string | null }
export interface CatalogRecipeReceipt { viewerUserId: string; acknowledgedRequestId: string; item: CatalogRecipeItem }
export function isCatalogRecipeId(value: unknown): boolean;
export function isCatalogRecipeRecord(value: unknown): boolean;
export function normalizeCatalogRecipeContent(value: unknown): CatalogRecipeContent | null;
export function catalogRecipeTotals(content: CatalogRecipeContent): { calories: number; protein: number; fat: number; carbs: number };
export function normalizeCatalogRecipeItem(value: unknown, mode?: "public" | "own" | "moderation"): CatalogRecipeItem | null;
