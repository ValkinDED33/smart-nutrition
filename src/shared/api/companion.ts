import { isAssistantCompanionKind } from "../../../contracts/assistantCompanionKinds.mjs";
import type { CompanionState } from "../../companion/types";
import type { AssistantCompanionKind } from "@domain/profile/types";
import type { AppSnapshotMeta } from "../types/appSnapshot";
import { requestRemote } from "./authRemote";

export interface CompanionProgressReceipt {
  userId: string;
  companion: CompanionState;
  companionKind: AssistantCompanionKind | null;
  revision: number;
  awardedEvents: string[];
  changed: boolean;
  meta: AppSnapshotMeta | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isCount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isIds = (value: unknown) => Array.isArray(value) && value.every((id) => typeof id === "string");

export const isCanonicalCompanionState = (value: unknown): value is CompanionState => isRecord(value) &&
  typeof value.serverUserId === "string" && Boolean(value.serverUserId) && isCount(value.serverRevision) && Number(value.serverRevision) > 0 &&
  isCount(value.xp) && isCount(value.coins) && isCount(value.level) && Number(value.level) >= 1 && Number(value.level) <= 10 &&
  isCount(value.relationshipLevel) && isIds(value.ownedItemIds) && isIds(value.equippedItemIds) &&
  Array.isArray(value.achievements) && value.achievements.every((item) => isRecord(item) && typeof item.id === "string" && typeof item.title === "string") &&
  typeof value.createdAt === "string" && Number.isFinite(Date.parse(value.createdAt)) &&
  typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt));

const request = async (userId: string, itemId?: string, signal?: AbortSignal): Promise<CompanionProgressReceipt> => {
  if (!userId) throw new Error("COMPANION_ACCOUNT_REQUIRED");
  const path = `/companion-progress/${encodeURIComponent(userId)}${itemId === undefined ? "" : "/appearance"}`;
  const { data } = await requestRemote<CompanionProgressReceipt>(path, {
    method: "POST", body: JSON.stringify(itemId === undefined ? {} : { itemId }), signal, cache: "no-store",
  }, { requireAuth: true });
  if (signal?.aborted) throw new Error("COMPANION_REQUEST_ABORTED");
  if (!data || data.userId !== userId || !isCanonicalCompanionState(data.companion) ||
      data.companion.serverUserId !== userId || data.companion.serverRevision !== data.revision ||
      !Array.isArray(data.awardedEvents) || !data.awardedEvents.every((event) => typeof event === "string") ||
      typeof data.changed !== "boolean" || (data.companionKind !== null && !isAssistantCompanionKind(data.companionKind))) {
    throw new Error("COMPANION_RESPONSE_INVALID");
  }
  return data;
};

export const companionApi = {
  progress: (userId: string, signal?: AbortSignal) => request(userId, undefined, signal),
  select: (userId: string, itemId: string, signal?: AbortSignal) => request(userId, itemId, signal),
};
