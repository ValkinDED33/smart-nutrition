import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import { MessageCircle } from "lucide-react";
import { useLocation } from "react-router-dom";
import {
  createTelegramConnectLink,
  disconnectTelegram,
  getRemoteTelegramStatus,
  type TelegramConnectLink,
  type TelegramConnectionStatus,
} from "@shared/api/auth";
import { useLanguage } from "@shared/language";
import type { AppLanguage } from "@shared/types/i18n";
import { accountCopy } from "./accountDataCardCopy";
import {
  TELEGRAM_CONNECT_STATUS_POLL_INTERVAL_MS,
  shouldPollTelegramConnectStatus,
} from "./telegramConnectStatusModel";

type AccountCopy = (typeof accountCopy)[keyof typeof accountCopy];

const getCopy = (language: AppLanguage): AccountCopy => {
  if (language === "pl") return accountCopy.pl;
  if (language === "en") return accountCopy.en;

  return accountCopy.uk;
};

const getLocale = (language: AppLanguage) => {
  if (language === "pl") return "pl-PL";
  if (language === "en") return "en-US";

  return "uk-UA";
};

const formatConnectedAt = (value: string, language: AppLanguage) =>
  new Date(value).toLocaleString(getLocale(language));

export const TelegramConnectionCard = () => {
  const { hash } = useLocation();
  const connectionCardRef = useRef<HTMLDivElement>(null);
  const { appLanguage } = useLanguage();
  const copy = getCopy(appLanguage);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [telegramStatus, setTelegramStatus] =
    useState<TelegramConnectionStatus | null>(null);
  const [telegramConnectLink, setTelegramConnectLink] =
    useState<TelegramConnectLink | null>(null);
  const [telegramLoading, setTelegramLoading] = useState(true);
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [statusRefreshId, setStatusRefreshId] = useState(0);
  const statusGenerationRef = useRef(0);
  const telegramBusyRef = useRef(false);
  const pendingWindowRef = useRef<Window | null>(null);
  const [telegramConnectStartedAtMs, setTelegramConnectStartedAtMs] = useState<
    number | null
  >(null);

  const telegramConfigured = Boolean(telegramStatus?.configured);
  const telegramConnected = Boolean(telegramStatus?.connected);
  const telegramBotUsername = telegramStatus?.botUsername
    ? `@${telegramStatus.botUsername.replace(/^@+/, "")}`
    : null;

  useEffect(() => {
    if (hash !== "#telegram-connect") {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      connectionCardRef.current?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hash]);

  const refreshTelegramStatus = useCallback(() => {
    if (telegramBusyRef.current) return;
    statusGenerationRef.current += 1;
    setTelegramLoading(true);
    setStatusError(false);
    setStatusRefreshId((value) => value + 1);
  }, []);

  useEffect(() => () => {
    statusGenerationRef.current += 1;
    pendingWindowRef.current?.close();
    pendingWindowRef.current = null;
  }, []);

  useEffect(() => {
    if (telegramBusyRef.current) return;
    let cancelled = false;
    const generation = ++statusGenerationRef.current;

    void getRemoteTelegramStatus()
      .then((status) => {
        if (!cancelled && generation === statusGenerationRef.current) {
          setTelegramStatus(status);
          if (status.connected) {
            setTelegramConnectLink(null);
            setTelegramConnectStartedAtMs(null);
            setNotice((current) => current?.type === "info" ? null : current);
          }
        }
      })
      .catch(() => {
        if (!cancelled && generation === statusGenerationRef.current) {
          setStatusError(true);
        }
      })
      .finally(() => {
        if (!cancelled && generation === statusGenerationRef.current) {
          setTelegramLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [statusRefreshId]);

  useEffect(() => {
    const refreshOnReturn = () => {
      if (!telegramBusy && document.visibilityState === "visible") {
        refreshTelegramStatus();
      }
    };
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [refreshTelegramStatus, telegramBusy]);

  useEffect(() => {
    const hasConnectLink = Boolean(telegramConnectLink?.url);
    const shouldPoll = () =>
      shouldPollTelegramConnectStatus({
        connected: telegramConnected,
        hasConnectLink,
        nowMs: Date.now(),
        startedAtMs: telegramConnectStartedAtMs,
      });

    if (telegramBusy || !shouldPoll()) {
      return undefined;
    }

    let cancelled = false;
    let inFlight = false;
    const generation = statusGenerationRef.current;
    const intervalId = window.setInterval(() => {
      if (!shouldPoll()) {
        window.clearInterval(intervalId);
        return;
      }

      if (inFlight) {
        return;
      }
      inFlight = true;

      void getRemoteTelegramStatus()
        .then((status) => {
          if (cancelled || generation !== statusGenerationRef.current) {
            return;
          }
          setStatusError(false);
          setTelegramStatus(status);
          if (status.connected) {
            setTelegramConnectLink(null);
            setTelegramConnectStartedAtMs(null);
            setNotice({ type: "success", message: copy.telegramConnected });
          }
        })
        .catch(() => {
          if (!cancelled && generation === statusGenerationRef.current) {
            setStatusError(true);
          }
        })
        .finally(() => { inFlight = false; });
    }, TELEGRAM_CONNECT_STATUS_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [
    copy.telegramConnected,
    telegramConnectLink?.url,
    telegramConnectStartedAtMs,
    telegramConnected,
    telegramBusy,
    statusRefreshId,
  ]);

  const handleTelegramConnect = async () => {
    if (telegramBusyRef.current) return;
    telegramBusyRef.current = true;
    const generation = ++statusGenerationRef.current;
    setTelegramBusy(true);
    setTelegramLoading(false);
    setNotice(null);
    let pendingWindow: Window | null = null;

    try {
      pendingWindow = window.open("about:blank", "_blank");
      pendingWindowRef.current = pendingWindow;
      if (pendingWindow) pendingWindow.opener = null;
      const status = await createTelegramConnectLink();
      if (generation !== statusGenerationRef.current) {
        pendingWindow?.close();
        return;
      }
      setTelegramStatus(status);
      setTelegramConnectLink(status);
      setTelegramConnectStartedAtMs(Date.now());

      if (pendingWindow) {
        pendingWindow.location.href = status.url;
      } else {
        window.location.assign(status.url);
      }

      setNotice({ type: "info", message: copy.telegramConnectPending });
    } catch {
      pendingWindow?.close();
      if (generation === statusGenerationRef.current) {
        setNotice({ type: "error", message: copy.telegramConnectError });
      }
    } finally {
      if (pendingWindowRef.current === pendingWindow) pendingWindowRef.current = null;
      if (generation === statusGenerationRef.current) {
        telegramBusyRef.current = false;
        setTelegramBusy(false);
      }
    }
  };

  const handleTelegramCopyLink = async () => {
    if (!telegramConnectLink?.url) {
      return;
    }

    const generation = statusGenerationRef.current;
    try {
      await navigator.clipboard.writeText(telegramConnectLink.url);
      if (generation === statusGenerationRef.current) {
        setNotice({ type: "success", message: copy.telegramCopySuccess });
      }
    } catch {
      if (generation === statusGenerationRef.current) {
        setNotice({ type: "error", message: copy.telegramConnectError });
      }
    }
  };

  const handleTelegramDisconnect = async () => {
    if (telegramBusyRef.current) return;
    telegramBusyRef.current = true;
    const generation = ++statusGenerationRef.current;
    setTelegramBusy(true);
    setTelegramLoading(false);
    setNotice(null);

    try {
      const status = await disconnectTelegram();
      if (generation !== statusGenerationRef.current) return;
      if (status.connected) {
        throw new Error("Telegram is still connected");
      }
      setTelegramStatus(status);
      setTelegramConnectLink(null);
      setTelegramConnectStartedAtMs(null);
      setNotice({ type: "success", message: copy.telegramDisconnectSuccess });
    } catch {
      if (generation === statusGenerationRef.current) {
        setNotice({ type: "error", message: copy.telegramDisconnectError });
      }
    } finally {
      if (generation === statusGenerationRef.current) {
        telegramBusyRef.current = false;
        setTelegramBusy(false);
      }
    }
  };

  return (
    <Paper
      ref={connectionCardRef}
      id="telegram-connect"
      variant="outlined"
      sx={{
        p: { xs: 2, md: 2.5 },
        borderRadius: 1,
        scrollMarginTop: 80,
        background:
          "linear-gradient(135deg, rgba(20, 184, 166, 0.14), rgba(132, 204, 22, 0.08))",
      }}
    >
      <Stack spacing={1.5}>
        {statusError && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" size="small" disabled={telegramBusy || telegramLoading}
                onClick={refreshTelegramStatus}>
                {copy.telegramRetry}
              </Button>
            }
          >
            {copy.telegramStatusError}
          </Alert>
        )}
        {notice && (
          <Alert severity={notice.type} sx={{ borderRadius: 3 }}>
            {notice.message}
          </Alert>
        )}

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "center" }}
        >
          <Stack spacing={0.8}>
            <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
              <MessageCircle size={20} aria-hidden="true" />
              <Typography sx={{ fontWeight: 900 }}>{copy.telegramTitle}</Typography>
              <Chip
                size="small"
                color={telegramConnected ? "success" : "default"}
                label={
                  telegramLoading
                    ? copy.telegramLoading
                    : statusError
                      ? copy.telegramStatusUnknown
                    : telegramConnected
                      ? copy.telegramConnected
                      : copy.telegramDisconnected
                }
              />
              {telegramBotUsername && (
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${copy.telegramBot}: ${telegramBotUsername}`}
                />
              )}
            </Stack>
            <Typography color="text.secondary" sx={{ lineHeight: 1.55 }}>
              {copy.telegramSubtitle}
            </Typography>
            {!telegramLoading && !statusError && !telegramConfigured && (
              <Typography variant="body2" color="warning.main">
                {copy.telegramUnavailable}
              </Typography>
            )}
            {telegramConnected && telegramStatus?.connectedAt && (
              <Typography variant="body2" color="text.secondary">
                {formatConnectedAt(telegramStatus.connectedAt, appLanguage)}
              </Typography>
            )}
          </Stack>

          <Button
            variant={telegramConnected ? "outlined" : "contained"}
            disabled={telegramLoading || telegramBusy || statusError || !telegramConfigured}
            onClick={() => {
              void (telegramConnected
                ? handleTelegramDisconnect()
                : handleTelegramConnect());
            }}
            sx={{
              borderRadius: 999,
              textTransform: "none",
              fontWeight: 900,
              whiteSpace: "nowrap",
              ...(telegramConnected
                ? {}
                : {
                    background:
                      "linear-gradient(135deg, #0f766e 0%, #65a30d 100%)",
                  }),
            }}
          >
            {telegramBusy
              ? telegramConnected
                ? copy.telegramDisconnecting
                : copy.telegramConnecting
              : telegramConnected
                ? copy.telegramDisconnect
                : copy.telegramConnect}
          </Button>
        </Stack>

        {!telegramConnected && telegramConnectLink?.url && (
          <Alert severity="info" sx={{ borderRadius: 3 }}>
            <Stack spacing={1.2}>
              <Typography variant="body2">{copy.telegramConnectInstruction}</Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap>
                <Button
                  component="a"
                  href={telegramConnectLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="contained"
                  sx={{ borderRadius: 999, textTransform: "none", fontWeight: 800 }}
                >
                  {copy.telegramOpenPersonalLink}
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => {
                    void handleTelegramCopyLink();
                  }}
                  sx={{ borderRadius: 999, textTransform: "none", fontWeight: 800 }}
                >
                  {copy.telegramCopyLink}
                </Button>
              </Stack>
            </Stack>
          </Alert>
        )}
      </Stack>
    </Paper>
  );
};

export default TelegramConnectionCard;
