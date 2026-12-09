import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import { Bot, Sparkles, Store } from "lucide-react";
import { useLanguage } from "@shared/language";
import type { AppLanguage } from "@shared/types/i18n";

const SHOP_ROUTE = "/assistant/shop";

const copyByLanguage: Record<
  AppLanguage,
  {
    eyebrow: string;
    title: string;
    body: string;
    open: string;
    helper: string;
    chips: string[];
  }
> = {
  uk: {
    eyebrow: "Магазин помічника",
    title: "Образи, скіни і стиль помічника",
    body:
      "Безкоштовні роботи та колекційні образи за монети.",
    open: "Відкрити магазин",
    helper: "Образ не змінює можливості помічника.",
    chips: ["безкоштовні роботи", "колекційні образи", "живий preview"],
  },
  pl: {
    eyebrow: "Sklep asystenta",
    title: "Wygląd, skórki i styl asystenta",
    body:
      "Darmowe roboty i kolekcjonerskie wyglądy za monety.",
    open: "Otwórz sklep",
    helper: "Wygląd nie zmienia możliwości asystenta.",
    chips: ["darmowe roboty", "kolekcja wyglądów", "żywy podgląd"],
  },
  en: {
    eyebrow: "Assistant shop",
    title: "Assistant looks, skins, and style",
    body:
      "Free robots and collectible looks for coins.",
    open: "Open shop",
    helper: "Appearance does not change assistant capabilities.",
    chips: ["free robots", "collectible looks", "live preview"],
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

export const CompanionShopEntryCard = ({ compact = false }: { compact?: boolean }) => {
  const { appLanguage } = useLanguage();
  const copy = getCopy(appLanguage);

  if (compact) {
    return <Button component={RouterLink} to={SHOP_ROUTE} variant="outlined" startIcon={<Store size={18} aria-hidden="true" />}
      sx={{ alignSelf: "flex-start", minHeight: 44, maxWidth: "100%", whiteSpace: "normal", overflowWrap: "anywhere" }}>{copy.open}</Button>;
  }

  return (
    <Paper
      className="sn-premium-panel"
      data-companion-shop-entry="true"
      variant="outlined"
      sx={{
        position: "relative",
        overflow: "hidden",
        p: { xs: 2, md: 2.6 },
        borderRadius: 1,
        border: "1px solid var(--sn-border-soft)",
        "&::before": {
          content: '""',
          position: "absolute",
          inset: "auto -14% -58% 38%",
          height: 220,
          borderRadius: "50%",
          background: "var(--sn-portal-ring)",
          opacity: 0.52,
          pointerEvents: "none",
        },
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
              <Bot size={22} />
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
            <Typography component="h2" variant="h5" sx={{ fontWeight: 950 }}>
              {copy.title}
            </Typography>
            <Typography color="text.secondary" sx={{ maxWidth: 760, lineHeight: 1.55 }}>
              {copy.body}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {copy.chips.map((chip) => (
              <Chip
                key={chip}
                label={chip}
                size="small"
                sx={{ fontWeight: 850, backgroundColor: "var(--sn-accent-soft)" }}
              />
            ))}
          </Stack>
        </Stack>
        <Stack spacing={1} sx={{ minWidth: { xs: "100%", md: 260 } }}>
          <Button
            component={RouterLink}
            to={SHOP_ROUTE}
            variant="contained"
            size="large"
            startIcon={<Store size={18} />}
            sx={{ justifyContent: "center" }}
          >
            {copy.open}
          </Button>
          <Stack direction="row" spacing={0.8} alignItems="center">
            <Sparkles size={16} color="var(--sn-accent)" />
            <Typography color="text.secondary" sx={{ fontSize: 13, lineHeight: 1.35 }}>
              {copy.helper}
            </Typography>
          </Stack>
        </Stack>
      </Stack>
    </Paper>
  );
};

export default CompanionShopEntryCard;
