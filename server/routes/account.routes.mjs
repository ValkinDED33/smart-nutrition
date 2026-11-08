import { sendJson, sendNoContent } from "../lib/http.mjs";
import { AuthApiError } from "../lib/domain.mjs";

const requireExpectedAccount = (auth, url, required = false, params = undefined) => {
  const expected = params?.expectedUserId ?? url?.searchParams.get("expectedUserId");
  if ((required && !expected) || (expected && expected !== auth.user.id)) {
    throw new AuthApiError("FORBIDDEN", "Account changed. Reopen this action.");
  }
};

const matchPath = (pattern) => (pathname) => {
  const match = pathname.match(pattern);

  if (!match) {
    return null;
  }

  return match.groups ?? {};
};

const toAttachmentFilename = (value, fallback = "smart-nutrition-backup.json") => {
  const filename = String(value ?? "")
    .replace(/[\r\n\\/:"*?<>|]+/g, "_")
    .replace(/[^\w. -]+/g, "_")
    .trim()
    .slice(0, 120);

  return filename || fallback;
};

export const createAccountRoutes = ({ accountController } = {}) =>
  accountController
    ? [
        {
          method: "DELETE",
          pathname: "/api/account",
          handler: accountController.deleteAccount,
        },
        {
          method: "DELETE",
          match: matchPath(/^\/api\/account\/(?<expectedUserId>[^/]+)$/),
          handler: accountController.deleteAccount,
        },
        {
          method: "GET",
          pathname: "/api/account/export",
          handler: accountController.exportAccount,
        },
        {
          method: "GET",
          pathname: "/api/account/backups",
          handler: accountController.listBackups,
        },
        {
          method: "GET",
          match: matchPath(/^\/api\/account\/backups\/(?<backupId>[^/]+)$/),
          handler: accountController.downloadBackup,
        },
      ]
    : [];

export const createAccountController = ({ authService }) => ({
  deleteAccount: async ({ response, auth, url, params }) => {
    requireExpectedAccount(auth, url, true, params);
    await authService.deleteAccount(auth.user);
    sendNoContent(response);
  },

  exportAccount: async ({ response, auth, url }) => {
    requireExpectedAccount(auth, url);
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, await authService.exportAccountData(auth.user));
  },

  listBackups: async ({ response, auth, url }) => {
    requireExpectedAccount(auth, url);
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, {
      userId: auth.user.id,
      items: await authService.listAccountBackups(auth.user),
    });
  },

  downloadBackup: async ({ response, auth, params, url }) => {
    requireExpectedAccount(auth, url);
    response.setHeader("Cache-Control", "no-store");
    const backupId = decodeURIComponent(params.backupId);
    const backupPayload = await authService.readAccountBackup(auth.user, backupId);

    response.setHeader(
      "Content-Disposition",
      `attachment; filename="${toAttachmentFilename(backupId)}"`
    );
    sendJson(response, 200, { ...backupPayload, userId: auth.user.id });
  },
});
