import { useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import type { AppDispatch } from "../app/store";
import { setCredentials } from "../features/auth/authSlice";
import {
  applyRemoteSnapshotWithSyncPolicy,
  hasCompletedOnboardingSnapshot,
} from "@features/auth/sessionSnapshot";
import {
  buildSessionProfileState,
  shouldSaveSessionProfileBootstrap,
} from "@features/auth/authSessionProfile";
import { createCompanionRewardAnalyticsPayload } from "../features/companion";
import { applyCompanionRewardInCloud } from "../features/companion/companionCloudSync";
import { getProfileCloudActionCopy } from "../features/profile/profileCloudActionCopy";
import { useProfileCloudAction } from "../features/profile/useProfileCloudAction";
import {
  AuthApiError,
  getAuthRuntimeInfo,
  resendRegistrationVerification,
  verifyRegistration,
} from "../shared/api/auth";
import { writeAuthIdentityHint } from "@features/auth/authIdentity";
import { useLanguage } from "../shared/language";
import { clearSensitiveSearchParamsFromCurrentUrl } from "../shared/lib/sensitiveUrl";
import { getPendingPartnerInvitePath } from "@shared/lib/clientPersistence";
import { trackRuntimeEvent } from "@integration/runtime/analyticsEvent";
import { AuthSurface } from "@shared/ui";

const VerifyEmailPage = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t, appLanguage } = useLanguage();
  const [token] = useState(() => searchParams.get("token")?.trim() ?? "");
  const [status, setStatus] = useState<"pending" | "success" | "error">(token ? "pending" : "error");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recoveryEmail, setRecoveryEmail] = useState(() => {
    const email = (location.state as { email?: unknown } | null)?.email;
    return typeof email === "string" ? email.trim() : "";
  });
  const [resending, setResending] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [sentTarget, setSentTarget] = useState<string | null>(null);
  const verificationRequestRef = useRef<ReturnType<typeof verifyRegistration> | null>(null);
  const verificationContextRef = useRef({ appLanguage, t });
  const profileActionCopy = getProfileCloudActionCopy(appLanguage);
  const profileAction = useProfileCloudAction(profileActionCopy);
  const profileActionRef = useRef(profileAction);

  useEffect(() => {
    clearSensitiveSearchParamsFromCurrentUrl(["token"]);
  }, []);

  useEffect(() => {
    profileActionRef.current = profileAction;
  }, [profileAction]);

  useEffect(() => {
    verificationContextRef.current = { appLanguage, t };
  }, [appLanguage, t]);

  useEffect(() => {
    let cancelled = false;
    let redirectTimer: number | undefined;

    const run = async () => {
      const { appLanguage, t } = verificationContextRef.current;
      if (!token) {
        setStatus("error");
        return;
      }

      try {
        // Strict Mode reuses the in-flight one-time verification request.
        verificationRequestRef.current ??= verifyRegistration({ token });
        const { user, snapshot } = await verificationRequestRef.current;

        if (cancelled) {
          return;
        }

        writeAuthIdentityHint({
          name: user.name,
          email: user.email,
        });
        const hydrationResult = applyRemoteSnapshotWithSyncPolicy(dispatch, snapshot);

        dispatch(
          setCredentials({
            user,
            syncMode: getAuthRuntimeInfo().mode,
            syncOutbox: hydrationResult.syncOutbox,
            cloudMeta: hydrationResult.cloudMeta,
          })
        );

        if (
          shouldSaveSessionProfileBootstrap({
            snapshot,
            useSnapshotForSessionBootstrap:
              hydrationResult.useSnapshotForSessionBootstrap,
          })
        ) {
          const sessionProfile = buildSessionProfileState({
            user,
            snapshot: hydrationResult.useSnapshotForSessionBootstrap
              ? snapshot
              : null,
            language: appLanguage,
          });

          try {
            await profileActionRef.current.runProfileStateSave(sessionProfile);
          } catch {
            // Email verification/session succeeded. The sync slice records the
            // profile bootstrap failure without showing unsaved profile data.
          }
        }

        let companionRewardPayload = {};
        try {
          const receipt = await applyCompanionRewardInCloud(
            dispatch,
            { userId: user.id },
            "registration_completed"
          );
          if (receipt.awardedEvents.includes("registration_completed")) companionRewardPayload =
            createCompanionRewardAnalyticsPayload("registration_completed");
        } catch {
          // Verification/session succeeded. The sync slice records companion
          // reward failures without blocking the user from entering the app.
        }

        if (cancelled) {
          return;
        }
        setStatus("success");
        const nextPath = getPendingPartnerInvitePath() ?? (
          hasCompletedOnboardingSnapshot(snapshot) ? "/dashboard" : "/onboarding/choice"
        );
        trackRuntimeEvent("signup_completed", {
          authMode: getAuthRuntimeInfo().mode,
          requiresVerification: true,
          verified: true,
          hasCloudSnapshot: Boolean(snapshot),
          language: appLanguage,
          ...companionRewardPayload,
        });
        redirectTimer = window.setTimeout(() => {
          navigate(nextPath, { replace: true });
        }, 700);
      } catch (error) {
        if (cancelled) {
          return;
        }

        verificationRequestRef.current = null;

        setStatus("error");
        setErrorMessage(
          error instanceof AuthApiError && error.code === "INVALID_VERIFICATION_LINK"
            ? t("auth.invalidConfirmationLink")
            : t("auth.verifyGeneric")
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
      window.clearTimeout(redirectTimer);
    };
  }, [dispatch, navigate, token]);

  const handleResend = async () => {
    if (resending) return;
    setResending(true);
    setRecoveryError(null);
    setSentTarget(null);

    try {
      const result = await resendRegistrationVerification({
        email: recoveryEmail.trim().toLowerCase(),
      });
      setSentTarget(result.maskedTarget);
    } catch (error) {
      setRecoveryError(
        error instanceof AuthApiError && error.code === "INVALID_VERIFICATION_LINK"
          ? t("auth.confirmationNotPending")
          : error instanceof AuthApiError && error.code === "TOO_MANY_ATTEMPTS"
            ? t("error.tooManyAttempts")
            : error instanceof AuthApiError && error.code === "ACCOUNT_BANNED"
              ? t("auth.accountBanned")
              : error instanceof AuthApiError && error.code === "REMOTE_API_UNAVAILABLE"
                ? t("error.backendUnavailable")
                : t("auth.deliveryUnavailable")
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthSurface maxWidth={520} minHeight="70vh">
        <Stack spacing={2.5} alignItems="flex-start">
          <Typography variant="overline" sx={{ color: "#0f766e", fontWeight: 800 }}>
            {t("brand.name")}
          </Typography>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 900 }}>
            {t(status === "error" ? "auth.confirmationRecoveryTitle" : "auth.verifyTitle")}
          </Typography>
          <Typography color="text.secondary" sx={{ lineHeight: 1.7 }}>
            {t(status === "error" ? "auth.confirmationRecoveryBody" : "auth.verifyBody")}
          </Typography>

          {status === "pending" && <CircularProgress size={28} />}
          {status === "success" && (
            <Alert severity="success" sx={{ width: "100%", borderRadius: 3 }}>
              {t("auth.verifySuccess")}
            </Alert>
          )}
          {status === "error" && (
            <>
              {errorMessage && (
                <Alert severity="error" sx={{ width: "100%", borderRadius: 1 }}>
                  {errorMessage}
                </Alert>
              )}
              {recoveryError && <Alert severity="error">{recoveryError}</Alert>}
              {sentTarget && (
                <Alert severity="success" role="status">
                  {t("auth.confirmationSent", { target: sentTarget })}
                </Alert>
              )}
              <Stack
                component="form"
                spacing={2}
                sx={{ width: "100%" }}
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleResend();
                }}
              >
                <TextField
                  label={t("form.email")}
                  type="email"
                  autoComplete="email"
                  required
                  fullWidth
                  value={recoveryEmail}
                  disabled={resending}
                  onChange={(event) => {
                    setRecoveryEmail(event.target.value);
                    setRecoveryError(null);
                    setSentTarget(null);
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  disabled={resending || !recoveryEmail.trim()}
                  startIcon={resending ? <CircularProgress size={18} color="inherit" /> : undefined}
                >
                  {t("auth.resend")}
                </Button>
              </Stack>
              <Button component={Link} to="/login">
                {t("auth.backToLogin")}
              </Button>
            </>
          )}
        </Stack>
    </AuthSurface>
  );
};

export default VerifyEmailPage;
