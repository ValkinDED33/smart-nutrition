import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import type { AppDispatch, RootState } from "../../app/store";
import { pullLatestCloudSnapshot, retryCloudSync } from "../auth/authSlice";
import {
  formatRemoteDeviceSuffix,
  getRemoteDeviceId,
  resolveRemoteWriterOwnership,
} from "../../shared/lib/remoteDevice";
import {
  formatQueuedSyncMessage,
  translateSyncErrorMessage,
} from "../../shared/lib/syncMessaging";
import { useLanguage } from "../../shared/language";
import type { AppLanguage } from "../../shared/types/i18n";
import { canAccessAdminCenter } from "@domain/user/roles";

const syncStatusCopy = {
  uk: {
    userTitle: "Збереження змін",
    userSaved: "Збережено",
    title: "Статус хмарної синхронізації",
    subtitle:
      "Перевіряйте, чи останні зміни вже збережені в хмарі, і повторюйте синхронізацію одним натисканням.",
    remoteMode: "Хмарний профіль",
    remoteInfo:
      "Зміни профілю та прийомів їжі синхронізуються у фоні, а новіші хмарні дані підтягуються автоматично.",
    statusLabel: "Статус",
    lastSyncLabel: "Остання підтверджена синхронізація",
    syncingStatus: "Синхронізація триває",
    syncedStatus: "Хмара в нормі",
    errorStatus: "Потрібен повтор",
    retryAction: "Повторити синхронізацію",
    syncingAction: "Синхронізуємо...",
    syncNowAction: "Синхронізувати зараз",
    pullLatestAction: "Використати версію з хмари",
    pullShadowAction: "Підтягнути останні хмарні дані",
    writerLabel: "Останній запис у хмару",
    writerCurrent: "Цей пристрій",
    writerOther: "Інший пристрій",
    writerUnknown: "Невідомо",
    pendingChangesLabel: "Зміни очікують підтвердження",
    queuedSinceLabel: "У черзі з",
    unknownTime: "Ще не синхронізовано",
  },
  pl: {
    userTitle: "Zapisywanie zmian",
    userSaved: "Zapisano",
    title: "Status synchronizacji",
    subtitle:
      "Sprawdź, czy ostatnie zmiany są już zapisane w chmurze, i ponów synchronizację jednym kliknięciem.",
    remoteMode: "Profil w chmurze",
    remoteInfo:
      "Zmiany profilu i posiłków synchronizują się w tle, a nowsze dane z chmury są pobierane automatycznie.",
    statusLabel: "Status",
    lastSyncLabel: "Ostatnia potwierdzona synchronizacja",
    syncingStatus: "Trwa synchronizacja",
    syncedStatus: "Chmura OK",
    errorStatus: "Wymaga ponowienia",
    retryAction: "Powtórz synchronizację",
    syncingAction: "Synchronizuję...",
    syncNowAction: "Synchronizuj teraz",
    pullLatestAction: "Użyj wersji z chmury",
    pullShadowAction: "Pobierz najnowsze dane",
    writerLabel: "Ostatni zapis do chmury",
    writerCurrent: "To urządzenie",
    writerOther: "Inne urządzenie",
    writerUnknown: "Nieznane",
    pendingChangesLabel: "Zmiany oczekują na potwierdzenie",
    queuedSinceLabel: "W kolejce od",
    unknownTime: "Jeszcze nie zsynchronizowano",
  },
  en: {
    userTitle: "Saving changes",
    userSaved: "Saved",
    title: "Cloud sync status",
    subtitle:
      "Check whether the latest changes are already saved in the cloud and retry sync with one tap.",
    remoteMode: "Cloud profile",
    remoteInfo:
      "Profile and meal changes sync in the background, and newer cloud data is pulled automatically.",
    statusLabel: "Status",
    lastSyncLabel: "Last confirmed sync",
    syncingStatus: "Syncing",
    syncedStatus: "Cloud OK",
    errorStatus: "Retry needed",
    retryAction: "Retry sync",
    syncingAction: "Syncing...",
    syncNowAction: "Sync now",
    pullLatestAction: "Use cloud version",
    pullShadowAction: "Pull latest cloud data",
    writerLabel: "Last cloud write",
    writerCurrent: "This device",
    writerOther: "Other device",
    writerUnknown: "Unknown",
    pendingChangesLabel: "Changes waiting for confirmation",
    queuedSinceLabel: "Queued since",
    unknownTime: "Not synced yet",
  },
} as const;

type SyncStatusCopy = (typeof syncStatusCopy)[keyof typeof syncStatusCopy];

const getSyncStatusCopy = (language: AppLanguage): SyncStatusCopy => {
  switch (language) {
    case "uk":
      return syncStatusCopy.uk;
    case "pl":
      return syncStatusCopy.pl;
    case "en":
    default:
      return syncStatusCopy.en;
  }
};

const getSyncStatusLocale = (language: AppLanguage): string => {
  switch (language) {
    case "uk":
      return "uk-UA";
    case "pl":
      return "pl-PL";
    case "en":
    default:
      return "en-US";
  }
};

const formatSyncTime = (
  value: string | null,
  language: AppLanguage,
  copy: SyncStatusCopy,
) => {
  if (!value) {
    return copy.unknownTime;
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return copy.unknownTime;
  }

  return new Intl.DateTimeFormat(getSyncStatusLocale(language), {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  }).format(parsed);
};

export const CloudSyncStatusCard = ({ diagnostics = false }: { diagnostics?: boolean }) => {
  const dispatch = useDispatch<AppDispatch>();
  const { user, syncStatus, syncError, lastSyncedAt, syncOutbox, cloudMeta } =
    useSelector((state: RootState) => state.auth);
  const { appLanguage } = useLanguage();
  const copy = getSyncStatusCopy(appLanguage);

  if (!user) {
    return null;
  }

  const isSyncing = syncStatus === "syncing";
  const showDiagnostics = diagnostics && canAccessAdminCenter(user.role);
  const hasConfirmedSave = Boolean(lastSyncedAt && Number.isFinite(Date.parse(lastSyncedAt)));
  const hasPendingChanges = syncOutbox.pendingChanges > 0;
  const hasConflict = Boolean(syncError?.includes("another device"));
  const translatedSyncError = translateSyncErrorMessage(syncError, appLanguage);
  const currentDeviceId = getRemoteDeviceId();
  const writerOwnership = resolveRemoteWriterOwnership(
    currentDeviceId,
    cloudMeta?.lastWriterDeviceId,
  );
  const writerText =
    writerOwnership === "current-device"
      ? copy.writerCurrent
      : writerOwnership === "other-device"
        ? `${copy.writerOther}${
            showDiagnostics && formatRemoteDeviceSuffix(cloudMeta?.lastWriterDeviceId)
              ? ` #${formatRemoteDeviceSuffix(cloudMeta?.lastWriterDeviceId)}`
              : ""
          }`
        : copy.writerUnknown;
  const statusText =
    syncStatus === "syncing"
      ? copy.syncingStatus
      : syncStatus === "error"
        ? copy.errorStatus
        : hasPendingChanges ? formatQueuedSyncMessage(syncOutbox.pendingChanges, appLanguage)
          : hasConfirmedSave ? showDiagnostics ? copy.syncedStatus : copy.userSaved : copy.unknownTime;

  const handleRetry = () => {
    void dispatch(retryCloudSync());
  };

  const handlePullLatest = () => {
    void dispatch(
      pullLatestCloudSnapshot({
        discardQueuedChanges: hasConflict,
      }),
    );
  };

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 1.35, md: 3 },
        borderRadius: 1,
        border: "1px solid var(--sn-border-soft)",
        backgroundColor: "var(--sn-surface-glass)",
      }}
    >
      <Stack spacing={{ xs: 1.25, md: 2 }}>
        <Box>
          <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>
            {showDiagnostics ? copy.title : copy.userTitle}
          </Typography>
          <Typography
            color="text.secondary"
            sx={{ mt: 0.8, display: { xs: "none", sm: "block" } }}
          >
            {copy.subtitle}
          </Typography>
        </Box>

        <Stack
          data-cloud-sync-mobile-status-rail="true"
          direction="row"
          spacing={1}
          useFlexGap
          flexWrap={{ xs: "nowrap", sm: "wrap" }}
          sx={{
            overflowX: { xs: "auto", sm: "visible" },
            mx: { xs: -1, sm: 0 },
            px: { xs: 1, sm: 0 },
            pb: { xs: 0.5, sm: 0 },
          }}
        >
          {showDiagnostics && <Chip label={copy.remoteMode} />}
          <Chip
            label={`${copy.statusLabel}: ${statusText}`}
            color={syncStatus === "error" || hasPendingChanges ? "warning" : hasConfirmedSave ? "success" : "default"}
            variant={syncStatus === "syncing" ? "filled" : "outlined"}
          />
          <Chip
            label={`${copy.lastSyncLabel}: ${formatSyncTime(
              lastSyncedAt,
              appLanguage,
              copy,
            )}`}
          />
          <Chip
            label={`${copy.writerLabel}: ${writerText}`}
            variant="outlined"
          />
          {syncOutbox.pendingChanges > 0 && (
            <Chip
              label={`${copy.pendingChangesLabel}: ${syncOutbox.pendingChanges}`}
              color="warning"
            />
          )}
        </Stack>

        <Alert
          severity={syncStatus === "error" || hasPendingChanges ? "warning" : hasConfirmedSave ? "success" : "info"}
          sx={{ borderRadius: 3 }}
        >
          {syncOutbox.pendingChanges > 0
            ? `${translatedSyncError ?? formatQueuedSyncMessage(syncOutbox.pendingChanges, appLanguage) ?? copy.remoteInfo} ${copy.queuedSinceLabel}: ${formatSyncTime(
                syncOutbox.firstQueuedAt,
                appLanguage,
                copy,
              )}.`
            : (translatedSyncError ?? copy.remoteInfo)}
        </Alert>

        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <Button
            size="small"
            variant="contained"
            onClick={handleRetry}
            disabled={isSyncing}
            sx={{
              borderRadius: 999,
              textTransform: "none",
              fontWeight: 800,
              background: "linear-gradient(135deg, #0f766e 0%, #65a30d 100%)",
            }}
          >
            {isSyncing
              ? copy.syncingAction
              : syncStatus === "error"
                ? copy.retryAction
                : copy.syncNowAction}
          </Button>

          <Button
            size="small"
            variant={hasConflict ? "outlined" : "text"}
            onClick={handlePullLatest}
            disabled={isSyncing}
            color={hasConflict ? "warning" : "inherit"}
            sx={{
              borderRadius: 999,
              textTransform: "none",
              fontWeight: 800,
            }}
          >
            {hasConflict ? copy.pullLatestAction : copy.pullShadowAction}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
};
