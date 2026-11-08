import { RemoteRequestError, requestRemote } from "./authRemote";
import { AuthApiError } from "./authProvider";
import type {
  CommunityConnection, CommunityMessagesPage, CommunityPublicProfile,
  CommunityResultPage, DirectCommunityMessage, OwnCommunityProfile,
} from "../types/community";

export class CommunityRequestError extends Error {
  constructor(readonly code: string, readonly status = 0) {
    super(code);
    this.name = "CommunityRequestError";
  }
}

const request = async <T>(path: string, options: RequestInit = {}): Promise<T> => {
  try {
    const { data } = await requestRemote<T>(path.replace(/^\/api(?=\/|$)/, ""), { ...options, cache: "no-store" }, { requireAuth: true, timeoutMs: 20_000 });
    if (data === null || data === undefined) throw new CommunityRequestError("COMMUNITY_UNAVAILABLE");
    return data;
  } catch (error) {
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (error instanceof RemoteRequestError || error instanceof AuthApiError) throw new CommunityRequestError(error.code, error.status ?? 0);
    throw error;
  }
};
const path = (id: string) => encodeURIComponent(id);
const query = (values: Record<string, string | undefined>) => new URLSearchParams(
  Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== undefined),
).toString();
const write = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const communityApi = {
  capabilities: async (signal?: AbortSignal): Promise<{ enabled: boolean; version: number }> => {
    try { return await request("/api/community/capabilities", { signal }); }
    catch (error) {
      if (error instanceof CommunityRequestError && error.status === 404) return { enabled: false, version: 1 };
      throw error;
    }
  },
  profile: (signal?: AbortSignal) => request<{ profile: OwnCommunityProfile | null }>("/api/community/profile", { signal }),
  saveProfile: (input: Pick<OwnCommunityProfile, "displayName" | "handle" | "discoverable">) =>
    request<{ profile: OwnCommunityProfile }>("/api/community/profile", write("PATCH", input)),
  connections: (cursor?: string, signal?: AbortSignal) => request<CommunityResultPage<CommunityConnection>>(
    `/api/community/connections?${query({ cursor, limit: "50" })}`, { signal }),
  people: (q: string, cursor?: string, signal?: AbortSignal) => request<CommunityResultPage<CommunityPublicProfile>>(
    `/api/community/people?${query({ q, cursor, limit: "20" })}`, { signal }),
  requestFriend: (userId: string) => request<{ connection: CommunityConnection }>("/api/community/requests", write("POST", { userId })),
  respond: (id: string, action: "accept" | "decline" | "cancel") => request<{ connection: CommunityConnection }>(
    `/api/community/requests/${path(id)}/${action}`, write("POST")),
  disconnect: (id: string) => request<{ connection: CommunityConnection }>(`/api/community/connections/${path(id)}`, write("DELETE")),
  block: (userId: string, blocked: boolean) => request<{ connection: CommunityConnection }>(
    `/api/community/blocks/${path(userId)}`, write(blocked ? "POST" : "DELETE")),
  messages: (id: string, before?: string, signal?: AbortSignal) => request<CommunityMessagesPage>(
    `/api/community/conversations/${path(id)}/messages?${query({ before, limit: "50" })}`, { signal }),
  send: (id: string, input: { clientMessageId: string; text: string }) => request<{ message: DirectCommunityMessage }>(
    `/api/community/conversations/${path(id)}/messages`, write("POST", input)),
  read: (id: string, messageId: string) => request<{ readSequence: number }>(
    `/api/community/conversations/${path(id)}/read`, write("POST", { messageId })),
  report: (input: { clientMessageId: string; reason: string; targetUserId?: string; messageId?: string; conversationId?: string }) =>
    request<{ reportId: string; status: string }>("/api/community/reports", write("POST", input)),
  archive: async (expectedUserId: string, signal?: AbortSignal) => {
    const result = await request<{ userId: string; archive: { data: unknown; readOnly: boolean } | null }>(
      `/api/community/archive?${query({ expectedUserId })}`, { signal });
    if (result.userId !== expectedUserId) throw new CommunityRequestError("COMMUNITY_UNAVAILABLE");
    return result.archive?.data ?? null;
  },
};
