import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Alert, Box, Chip, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import { RefreshCw } from "lucide-react";
import type { RootState } from "@app/store";
import { canAccessAdminCenter } from "@domain/user/roles";
import type { AssistantRuntimeStatus } from "@domain/assistant/types";
import { getAssistantRuntimeStatus } from "@shared/api/assistant";
import { useLanguage } from "@shared/language";
import { LoadingSkeleton } from "@shared/ui/LoadingSkeleton";

const operationsCopy = {
  uk: {
    title: "Операційний стан AI", providerChain: "Провайдери AI", configured: "Хмарний AI готовий",
    fallbackOn: "Резерв увімкнено", fallbackOff: "Без резерву", primary: "Основний", backup: "Резерв",
    refresh: "Оновити стан AI", loading: "Перевіряємо стан AI", unavailable: "Не вдалося отримати стан AI. Повторіть перевірку.",
    notConfigured: "AI не налаштовано.",
  },
  pl: {
    title: "Operacyjny status AI", providerChain: "Dostawcy AI", configured: "Chmurowy AI gotowy",
    fallbackOn: "Rezerwa aktywna", fallbackOff: "Bez rezerwy", primary: "Główny", backup: "Zapasowy",
    refresh: "Odśwież status AI", loading: "Sprawdzamy status AI", unavailable: "Nie udało się odczytać statusu AI. Ponów sprawdzenie.",
    notConfigured: "AI nie jest skonfigurowany.",
  },
  en: {
    title: "AI operations status", providerChain: "AI providers", configured: "Cloud AI ready",
    fallbackOn: "Fallback enabled", fallbackOff: "No fallback", primary: "Primary", backup: "Backup",
    refresh: "Refresh AI status", loading: "Checking AI status", unavailable: "Could not read AI status. Try again.",
    notConfigured: "AI is not configured.",
  },
} as const;

const AssistantOperationsContent = () => {
  const { appLanguage } = useLanguage();
  // eslint-disable-next-line security/detect-object-injection -- LanguageProvider validates appLanguage to uk/pl/en.
  const copy = operationsCopy[appLanguage];
  const [status, setStatus] = useState<AssistantRuntimeStatus | null>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void getAssistantRuntimeStatus().then((value) => { if (active) setStatus(value); })
      .catch(() => { if (active) setStatus(null); });
    return () => { active = false; };
  }, [revision]);

  return <Stack component="section" data-admin-assistant-operations="true" spacing={1.5} sx={{ minWidth: 0 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
      <Typography component="h2" variant="h6">{copy.title}</Typography>
      <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={status === undefined}
        onClick={() => { setStatus(undefined); setRevision((value) => value + 1); }}><RefreshCw size={18} /></IconButton></span></Tooltip>
    </Stack>
    {status === undefined ? <LoadingSkeleton compact ariaLabel={copy.loading} /> : status === null ? (
      <Alert severity="warning">{copy.unavailable}</Alert>
    ) : <>
      {status.configured ? <Chip label={copy.configured} color="success" variant="outlined" sx={{ alignSelf: "flex-start" }} />
        : <Alert severity="warning">{copy.notConfigured}</Alert>}
      <Chip label={status.fallbackEnabled ? copy.fallbackOn : copy.fallbackOff} variant="outlined" sx={{ alignSelf: "flex-start" }} />
      {status.providers.length > 0 && <>
        <Typography component="h3" sx={{ fontSize: 16, fontWeight: 700 }}>{copy.providerChain}</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" }, gap: 1.5 }}>
          {status.providers.map((provider) => <Paper key={provider.id} variant="outlined" sx={{ p: 1.5, minWidth: 0, borderRadius: 1 }}>
            <Stack spacing={0.8}>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Chip size="small" color={provider.primary ? "success" : "default"} label={provider.primary ? copy.primary : copy.backup} />
                <Chip size="small" variant="outlined" label={`#${provider.priority}`} />
              </Stack>
              <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{provider.label}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{provider.model ?? provider.id}</Typography>
            </Stack>
          </Paper>)}
        </Box>
      </>}
    </>}
  </Stack>;
};

export const AssistantOperationsPanel = () => {
  const user = useSelector((state: RootState) => state.auth.user);
  return user && canAccessAdminCenter(user.role) ? <AssistantOperationsContent key={`${user.id}:${user.role}`} /> : null;
};
