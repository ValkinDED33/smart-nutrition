import { createId, isOwnerRole, PlatformApiError, toPublicUser } from "../lib/domain.mjs";
import { readJsonBody, sendJson, sendNoContent } from "../lib/http.mjs";
import { assertRole } from "../lib/requireRole.mjs";

const getRouteParam = (context, name) => context.params?.[name] ?? null;

const readTargetUserId = (context, body = {}) =>
  getRouteParam(context, "userId") ?? body.userId ?? body.id ?? null;

const assertMutableUser = ({ currentUser, targetUser }) => {
  if (!targetUser) {
    throw new PlatformApiError("USER_NOT_FOUND", "Target user was not found.");
  }

  if (targetUser.id === currentUser.id || isOwnerRole(targetUser.role)) {
    throw new PlatformApiError(
      "ROLE_CHANGE_NOT_ALLOWED",
      "This account cannot be changed from the admin center."
    );
  }
};

export const createAdminController = ({
  platformService,
  adminRepository,
  bodyLimitBytes,
  clientErrorStore = null,
}) => ({
  getUsers: async ({ response, auth }) => {
    assertRole(auth.user, "admin");
    sendJson(response, 200, { items: await platformService.listUsers(auth.user) });
  },

  updateRole: async (context) => {
    assertRole(context.auth.user, "admin");
    const body = await readJsonBody(context.request, bodyLimitBytes);
    const userId = readTargetUserId(context, body);

    sendJson(
      context.response,
      200,
      await platformService.updateUserRole(context.auth.user, userId, body)
    );
  },

  banUser: async (context) => {
    assertRole(context.auth.user, "admin");
    const body = await readJsonBody(context.request, bodyLimitBytes);
    const userId = readTargetUserId(context, body);

    sendJson(
      context.response,
      200,
      await platformService.updateUserBan(context.auth.user, userId, {
        banned: body.banned ?? true,
        reason: body.reason,
      })
    );
  },

  deleteUser: async (context) => {
    assertRole(context.auth.user, "owner");
    const body =
      context.request.method === "DELETE"
        ? {}
        : await readJsonBody(context.request, bodyLimitBytes);
    const userId = readTargetUserId(context, body);
    const targetUser = (await adminRepository.getAllUsers()).find((user) => user.id === userId);

    assertMutableUser({ currentUser: context.auth.user, targetUser });
    await adminRepository.deleteUser(userId);
    await adminRepository.createAuditLog?.({
      id: createId("audit"),
      actorUserId: context.auth.user.id,
      actorRole: context.auth.user.role,
      action: "access.user_deleted",
      targetType: "user",
      targetId: userId,
      details: {
        email: targetUser.email,
        role: targetUser.role,
      },
      createdAt: new Date().toISOString(),
    });
    sendNoContent(context.response);
  },

  getStats: async ({ response, auth }) => {
    assertRole(auth.user, "admin");
    sendJson(response, 200, await adminRepository.getStats());
  },

  listModerationQueue: async ({ response, auth, url }) => {
    sendJson(response, 200, {
      items: await platformService.listModerationQueue(auth.user, {
        status: url.searchParams.get("status"),
        search: url.searchParams.get("search") ?? "",
        limit: url.searchParams.get("limit") ?? undefined,
      }),
    });
  },

  listRecipeModeration: async ({ response, auth, url }) => {
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, await platformService.listRecipePublications(auth.user, "moderation", {
      expectedUserId: url.searchParams.get("expectedUserId"), afterId: url.searchParams.get("after") ?? "",
    }));
  },
  reviewRecipePublication: async ({ request, response, auth, url, params }) => {
    if (url.searchParams.get("expectedUserId") !== auth.user.id) throw new PlatformApiError("FORBIDDEN", "Account changed.");
    const body = await readJsonBody(request, bodyLimitBytes); response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, await platformService.reviewRecipePublication(auth.user, params.publicationId, body));
  },

  reviewCatalogProduct: async (context) => {
    const body = await readJsonBody(context.request, bodyLimitBytes);

    sendJson(
      context.response,
      200,
      await platformService.reviewCatalogProduct(
        context.auth.user,
        getRouteParam(context, "submissionId"),
        body
      )
    );
  },

  listAuditLogs: async ({ response, auth, url }) => {
    sendJson(response, 200, {
      items: await platformService.listAuditLogs(auth.user, {
        limit: url.searchParams.get("limit") ?? undefined,
      }),
    });
  },

  listClientErrors: async ({ response, auth, url }) => {
    assertRole(auth.user, "admin");
    sendJson(response, 200, {
      items: clientErrorStore?.list?.({
        id: url.searchParams.get("id") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
      }) ?? [],
    });
  },

  createContentReport: async (context) => {
    const body = await readJsonBody(context.request, bodyLimitBytes);
    sendJson(
      context.response,
      201,
      await platformService.createContentReport(context.auth.user, body)
    );
  },

  listContentReports: async ({ response, auth, url }) => {
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, {
      ...await platformService.listContentReportsPage(auth.user, {
        limit: url.searchParams.get("limit") ?? undefined,
        afterCommunity: url.searchParams.get("afterCommunity") ?? "",
        status: url.searchParams.get("status") ?? "open",
        expectedUserId: url.searchParams.get("expectedUserId") ?? undefined,
      }),
    });
  },

  getCommunityReport: async ({ response, auth, params, url }) => {
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, await platformService.getCommunityReport(auth.user, params.reportId, url.searchParams.get("expectedUserId") ?? undefined));
  },
  reviewCommunityReport: async ({ request, response, auth, params }) => {
    const body = await readJsonBody(request, bodyLimitBytes);
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, await platformService.reviewCommunityReport(auth.user, params.reportId, body));
  },

  getAllUsersRaw: async ({ response, auth }) => {
    assertRole(auth.user, "admin");
    sendJson(response, 200, (await adminRepository.getAllUsers()).map(toPublicUser));
  },
});
