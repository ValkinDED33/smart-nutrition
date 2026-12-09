import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import { ArrowRight, BellRing, CalendarCheck } from "lucide-react";
import { useLanguage } from "@shared/language";
import type { AppLanguage } from "@shared/types/i18n";

const REMINDERS_ROUTE = "/reminders";

const copyByLanguage: Record<
  AppLanguage,
  {
    eyebrow: string;
    title: string;
    body: string;
    open: string;
  }
> = {
  uk: {
    eyebrow: "Нагадування та задачі",
    title: "Ваш розклад",
    body: "Нагадування про ліки, воду та справи за вашим планом.",
    open: "Відкрити органайзер",
  },
  pl: {
    eyebrow: "Przypomnienia i zadania",
    title: "Twój harmonogram",
    body: "Przypomnienia o lekach, wodzie i zadaniach według Twojego planu.",
    open: "Otwórz organizer",
  },
  en: {
    eyebrow: "Reminders and tasks",
    title: "Your schedule",
    body: "Reminders for medication, water, and tasks according to your own plan.",
    open: "Open organizer",
  },
};

const getCopy = (language: AppLanguage) => {
  switch (language) {
    case "uk":
      return copyByLanguage.uk;
    case "pl":
      return copyByLanguage.pl;
    case "en":
    default:
      return copyByLanguage.en;
  }
};

export const ReminderCenterEntryCard = ({ children }: { children?: ReactNode }) => {
  const { appLanguage } = useLanguage();
  const copy = getCopy(appLanguage);

  return (
    <Paper
      className="sn-premium-panel"
      data-reminder-center-entry="true"
      variant="outlined"
      sx={{
        position: "relative",
        overflow: "hidden",
        p: { xs: 1.6, md: 2.25 },
        borderRadius: 1,
        border: "1px solid var(--sn-border-soft)",
      }}
    >
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={2}
        alignItems={{ xs: "stretch", md: "center" }}
        justifyContent="space-between"
        sx={{ position: "relative", zIndex: 1 }}
      >
        <Stack spacing={1.25} sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Box
              sx={{
                width: 42,
                height: 42,
                borderRadius: 1,
                display: "grid",
                placeItems: "center",
                color: "var(--sn-accent)",
                backgroundColor: "var(--sn-accent-soft)",
              }}
            >
              <BellRing size={22} />
            </Box>
            <Typography
              sx={{
                color: "var(--sn-accent)",
                fontSize: 12,
                fontWeight: 950,
                textTransform: "uppercase",
                letterSpacing: 0,
              }}
            >
              {copy.eyebrow}
            </Typography>
          </Stack>
          <Stack spacing={0.75}>
            <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>
              {copy.title}
            </Typography>
            <Typography color="text.secondary" sx={{ maxWidth: 780, lineHeight: 1.55 }}>
              {copy.body}
            </Typography>
          </Stack>
          {children}
        </Stack>
        <Stack spacing={1} sx={{ minWidth: { xs: "100%", md: 270 } }}>
          <Button
            component={RouterLink}
            to={REMINDERS_ROUTE}
            variant="contained"
            size="large"
            startIcon={<CalendarCheck size={18} />}
            endIcon={<ArrowRight size={18} />}
            sx={{ justifyContent: "center", minHeight: 44, minWidth: 0, maxWidth: "100%", whiteSpace: "normal", overflowWrap: "anywhere" }}
          >
            {copy.open}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
};

export default ReminderCenterEntryCard;
