import { readJsonBody, sendJson } from "../lib/http.mjs";

const matchPath = (pattern) => (pathname) => pathname.match(pattern)?.groups ?? null;
const queryInput = (url) => Object.fromEntries(url.searchParams);

export const createCommunityRoutes = ({ communityController: controller } = {}) => controller ? [
  { method: "GET", pathname: "/api/community/capabilities", handler: controller.capabilities },
  { method: "GET", pathname: "/api/community/profile", handler: controller.profile },
  { method: "PATCH", pathname: "/api/community/profile", handler: controller.saveProfile },
  { method: "GET", pathname: "/api/community/people", handler: controller.people },
  { method: "GET", pathname: "/api/community/connections", handler: controller.connections },
  { method: "GET", pathname: "/api/community/conversations", handler: controller.conversations },
  { method: "POST", pathname: "/api/community/requests", handler: controller.requestFriend },
  { method: "POST", match: matchPath(/^\/api\/community\/requests\/(?<id>[a-zA-Z0-9_-]+)\/(?<action>accept|decline|cancel)$/), handler: controller.respond },
  { method: "DELETE", match: matchPath(/^\/api\/community\/connections\/(?<id>[a-zA-Z0-9_-]+)$/), handler: controller.disconnect },
  { method: "GET", match: matchPath(/^\/api\/community\/conversations\/(?<id>[a-zA-Z0-9_-]+)\/messages$/), handler: controller.messages },
  { method: "POST", match: matchPath(/^\/api\/community\/conversations\/(?<id>[a-zA-Z0-9_-]+)\/messages$/), handler: controller.sendMessage },
  { method: "POST", match: matchPath(/^\/api\/community\/conversations\/(?<id>[a-zA-Z0-9_-]+)\/read$/), handler: controller.read },
  { method: "POST", match: matchPath(/^\/api\/community\/blocks\/(?<id>[a-zA-Z0-9_-]+)$/), handler: controller.block },
  { method: "DELETE", match: matchPath(/^\/api\/community\/blocks\/(?<id>[a-zA-Z0-9_-]+)$/), handler: controller.unblock },
  { method: "POST", pathname: "/api/community/reports", handler: controller.report },
  { method: "GET", pathname: "/api/community/archive", handler: controller.archive },
] : [];

export const createCommunityController = ({ communityService: service, bodyLimitBytes }) => {
  const body = (request) => readJsonBody(request, Math.min(Number(bodyLimitBytes) || 16_384, 16_384));
  return {
    capabilities: async ({ response }) => sendJson(response, 200, service.capabilities()),
    profile: async ({ response, auth }) => sendJson(response, 200, await service.getProfile(auth.user)),
    saveProfile: async ({ request, response, auth }) => sendJson(response, 200, await service.saveProfile(auth.user, await body(request))),
    people: async ({ response, auth, url }) => sendJson(response, 200, await service.searchPeople(auth.user, queryInput(url))),
    connections: async ({ response, auth, url }) => sendJson(response, 200, await service.listConnections(auth.user, queryInput(url))),
    conversations: async ({ response, auth, url }) => {
      const result = await service.listConnections(auth.user, queryInput(url));
      sendJson(response, 200, { ...result, items: result.items.filter((item) => item.conversationId) });
    },
    requestFriend: async ({ request, response, auth }) => sendJson(response, 201, await service.requestFriend(auth.user, await body(request))),
    respond: async ({ response, auth, params }) => sendJson(response, 200, await service.respondRequest(auth.user, params.id, params.action)),
    disconnect: async ({ response, auth, params }) => sendJson(response, 200, await service.disconnect(auth.user, params.id)),
    messages: async ({ response, auth, params, url }) => sendJson(response, 200, await service.listMessages(auth.user, params.id, queryInput(url))),
    sendMessage: async ({ request, response, auth, params }) => sendJson(response, 201, await service.sendMessage(auth.user, params.id, await body(request))),
    read: async ({ request, response, auth, params }) => sendJson(response, 200, await service.markRead(auth.user, params.id, await body(request))),
    block: async ({ response, auth, params }) => sendJson(response, 200, await service.setBlocked(auth.user, params.id, true)),
    unblock: async ({ response, auth, params }) => sendJson(response, 200, await service.setBlocked(auth.user, params.id, false)),
    report: async ({ request, response, auth }) => sendJson(response, 201, await service.reportContent(auth.user, await body(request))),
    archive: async ({ response, auth, url }) => {
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, await service.getArchive(auth.user, url.searchParams.get("expectedUserId") ?? undefined));
    },
  };
};
