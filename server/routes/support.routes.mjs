import { readJsonBody, sendJson } from "../lib/http.mjs";
import { assertSupportActor } from "../lib/support.mjs";

export const createSupportRoutes = ({ supportController: controller } = {}) => {
  if (!controller) return [];
  return [false, true].flatMap((admin) => {
    const prefix = admin ? "/api/admin/support/tickets" : "/api/support/tickets";
    const match = (suffix = "") => (pathname) => pathname.match(new RegExp(`^${prefix}/(?<ticketId>[^/]+)${suffix}$`))?.groups ?? null;
    return [
      { method: "GET", pathname: prefix, handler: controller.list(admin) },
      ...(!admin ? [{ method: "POST", pathname: prefix, handler: controller.create }] : []),
      { method: "GET", match: match(), handler: controller.get(admin) },
      { method: "POST", match: match("/messages"), handler: controller.reply(admin) },
      { method: "POST", match: match("/read"), handler: controller.markRead(admin) },
      ...(admin ? [{ method: "PATCH", match: match("/status"), handler: controller.updateStatus }] : []),
    ];
  });
};

export const createSupportController = ({ supportService, bodyLimitBytes }) => {
  const user = (auth, admin = false) => { assertSupportActor(auth?.user, admin); return auth.user; };
  const query = (url) => Object.fromEntries(url.searchParams);
  return {
    create: async ({ request, response, auth }) => {
      const actor = user(auth);
      sendJson(response, 201, await supportService.create(actor, await readJsonBody(request, bodyLimitBytes)));
    },
    list: (admin) => async ({ response, auth, url }) => sendJson(response, 200, await supportService.list(user(auth, admin), query(url), admin)),
    get: (admin) => async ({ response, auth, params, url }) => sendJson(response, 200, await supportService.get(user(auth, admin), params.ticketId, query(url), admin)),
    reply: (admin) => async ({ request, response, auth, params }) => {
      const actor = user(auth, admin);
      sendJson(response, 200, await supportService.reply(actor, params.ticketId, await readJsonBody(request, bodyLimitBytes), admin));
    },
    updateStatus: async ({ request, response, auth, params }) => {
      const actor = user(auth, true);
      sendJson(response, 200, await supportService.updateStatus(actor, params.ticketId, await readJsonBody(request, bodyLimitBytes)));
    },
    markRead: (admin) => async ({ request, response, auth, params }) => {
      const actor = user(auth, admin);
      sendJson(response, 200, await supportService.markRead(actor, params.ticketId, await readJsonBody(request, bodyLimitBytes), admin));
    },
  };
};
