import { useState, type ReactNode } from "react";
import { ArrowRight, Bell, BookOpen, Bot, Camera, ChevronDown, MessageSquareText, Repeat2, ScanBarcode, Smartphone, Users, Utensils } from "lucide-react";
import { Box, Button, LinearProgress, Stack, Typography, useMediaQuery } from "@mui/material";
import { Link } from "react-router-dom";
import { appEntryDestinations, createAppEntryHref, type AppEntryDestination } from "../../features/auth/authDestination";
import type { LandingCopy } from "./landingCopy";
import { getLandingScene, TWO_COLUMN_GRID } from "./landingScene";
import { LandingAssistantWorkerAvatar } from "./LandingAssistantWorkerAvatar";

const sectionSx = { borderTop: "1px solid var(--sn-border-soft)", pt: { xs: 2, md: 3 }, scrollMarginTop: 88 } as const;
const actionSx = { minHeight: 44, whiteSpace: "normal", textAlign: "left", justifyContent: "flex-start", overflowWrap: "anywhere" } as const;
const destinations = [appEntryDestinations.assistant, appEntryDestinations.food, appEntryDestinations.progress, appEntryDestinations.community] as const;
const ecosystemIcons = [Bot, Utensils, ArrowRight, Users] as const;
const foodDestinations = [appEntryDestinations.photo, appEntryDestinations.barcode, appEntryDestinations.repeat, appEntryDestinations.manual] as const;
const foodIcons = [Camera, ScanBarcode, Repeat2, Utensils] as const;

const EntryAction = ({ destination, children, Icon = ArrowRight }: {
  destination: AppEntryDestination; children: ReactNode; Icon?: typeof ArrowRight;
}) => <Button component={Link} to={createAppEntryHref(destination)} data-landing-destination={destination}
  variant="outlined" startIcon={<Icon size={18} aria-hidden="true" />} sx={actionSx}>{children}</Button>;

const DetailSection = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => {
  const desktop = useMediaQuery("(min-width:900px)", { noSsr: true });
  const [disclosure, setDisclosure] = useState({ desktop, open: desktop });
  if (disclosure.desktop !== desktop) setDisclosure({ desktop, open: desktop });
  return <Box id={id} component="section" sx={sectionSx}>
    <Box component="details" open={disclosure.open} onToggle={event => {
      const open = (event.currentTarget as HTMLDetailsElement).open;
      setDisclosure(current => current.open === open ? current : { ...current, open });
    }} sx={{
      "& > summary": { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5, cursor: "pointer", minHeight: 52, listStyle: "none", py: 0.5 },
      "& > summary::-webkit-details-marker": { display: "none" },
      "& > summary:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: 4, borderRadius: 1 },
      "&[open] > summary svg": { transform: "rotate(180deg)" },
    }}>
      <Box component="summary" onClick={event => {
        event.preventDefault();
        setDisclosure(current => ({ ...current, open: !current.open }));
      }}><Typography component="h2" sx={{ fontWeight: 900, fontSize: { xs: 21, md: 28 }, lineHeight: 1.25, overflowWrap: "anywhere" }}>{title}</Typography><ChevronDown size={22} aria-hidden="true" style={{ flexShrink: 0 }} /></Box>
      <Box sx={{ pt: 1.5 }}>{children}</Box>
    </Box>
  </Box>;
};

export const QuickFoodPanel = ({ copy }: { copy: LandingCopy }) =>
  <DetailSection id="nutrition" title={copy.foodTitle}>
    <Stack spacing={1.5}>
      <Typography color="text.secondary">{copy.foodBody}</Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: TWO_COLUMN_GRID, lg: "repeat(4, minmax(0, 1fr))" }, gap: 1 }}>
        {copy.quickActions.map((action, index) => <EntryAction key={action} destination={foodDestinations.at(index)!} Icon={foodIcons.at(index)!}>{action}</EntryAction>)}
      </Box>
      <Typography sx={{ fontSize: 13, color: "var(--sn-text-secondary-strong)" }}>{copy.journey.loginNote}</Typography>
      <Box component="figure" sx={{ m: 0, borderLeft: "3px solid var(--sn-accent)", pl: 1.5 }}>
        <Typography component="figcaption" sx={{ fontWeight: 800, fontSize: 13, mb: 0.7 }}>{copy.journey.exampleLabel}</Typography>
        {copy.foods.map(food => <Stack key={food.title} direction="row" spacing={1} justifyContent="space-between" sx={{ py: 0.5, gap: 1, flexWrap: "wrap" }}>
          <Typography sx={{ fontSize: 14 }}>{food.title}</Typography><Typography sx={{ fontSize: 14, color: "var(--sn-text-secondary-strong)" }}>{food.kcal} · {food.meta}</Typography>
        </Stack>)}
      </Box>
    </Stack>
  </DetailSection>;

export const EcosystemGrid = ({ copy }: { copy: LandingCopy }) =>
  <Box id="features" component="section" sx={sectionSx}>
    <Typography component="h2" sx={{ fontWeight: 900, fontSize: { xs: 23, md: 32 }, lineHeight: 1.2 }}>{copy.ecosystemTitle}</Typography>
    <Typography color="text.secondary" sx={{ mt: 1, mb: 2, maxWidth: 850 }}>{copy.ecosystemBody}</Typography>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: TWO_COLUMN_GRID, lg: "repeat(4, minmax(0, 1fr))" }, gap: 1 }}>
      {copy.ecosystem.map((feature, index) => {
        const Icon = ecosystemIcons.at(index)!;
        const destination = destinations.at(index)!;
        return <Box key={feature.title} component={Link} to={createAppEntryHref(destination)} data-landing-destination={destination}
          sx={{
            p: 1.5, minWidth: 0, minHeight: 112, borderRadius: 1, border: "1px solid var(--sn-border-soft)", color: "inherit", textDecoration: "none",
            backgroundColor: "var(--sn-surface-glass)", "&:hover": { borderColor: "var(--sn-accent)" },
            "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: 3 }
          }}>
          <Stack direction="row" spacing={1} alignItems="center"><Icon size={20} aria-hidden="true" style={{ flexShrink: 0 }} /><Typography component="h3" sx={{ fontWeight: 850, fontSize: { xs: 14, md: 16 }, lineHeight: 1.3, overflowWrap: "anywhere" }}>{feature.title}</Typography></Stack>
          <Typography color="text.secondary" sx={{ fontSize: { xs: 13, md: 14 }, mt: 0.8, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: { xs: 3, md: "unset" }, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{feature.body}</Typography>
          <Typography component="span" sx={{ display: "flex", alignItems: "center", gap: 0.7, mt: 1, fontSize: 13, fontWeight: 800 }}>{index === 0 ? copy.secondary : copy.journey.open}<ArrowRight size={15} aria-hidden="true" /></Typography>
        </Box>;
      })}
    </Box>
    <Stack id="reminders" spacing={1} sx={{ ...sectionSx, mt: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center"><Bell size={20} aria-hidden="true" /><Typography component="h3" sx={{ fontWeight: 850, fontSize: 19 }}>{copy.journey.remindersTitle}</Typography></Stack>
      <Typography color="text.secondary">{copy.journey.remindersBody}</Typography>
      <Stack sx={{ display: "grid", gridTemplateColumns: TWO_COLUMN_GRID, gap: 1 }}>
        <EntryAction destination={appEntryDestinations.reminders} Icon={Bell}>{copy.journey.remindersAction}</EntryAction>
        <EntryAction destination={appEntryDestinations.telegram} Icon={MessageSquareText}>{copy.journey.telegramAction}</EntryAction>
      </Stack>
    </Stack>
  </Box>;

export const AnalyticsPanel = ({ copy, isDarkMode }: { copy: LandingCopy; isDarkMode: boolean }) => {
  const scene = getLandingScene(isDarkMode);
  return <DetailSection id="progress" title={copy.analyticsTitle}>
    <Stack spacing={1.5}>
      <Box component="figure" sx={{ m: 0, p: { xs: 1.5, md: 2 }, borderRadius: 1, border: `1px solid ${scene.phoneCardBorder}`, bgcolor: scene.phoneCardBg, color: scene.heroText }}>
        <Typography component="figcaption" sx={{ fontWeight: 850, fontSize: 14, mb: 1.5 }}>{copy.journey.exampleLabel}</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" }, gap: 2 }}>
          {copy.heroStats.map(metric => <Box key={metric.label} sx={{ minWidth: 0 }}>
            <Stack direction="row" justifyContent="space-between" spacing={1} sx={{ flexWrap: "wrap", mb: 0.7 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 800 }}>{metric.label}</Typography><Typography sx={{ fontSize: 14 }}>{metric.value}</Typography>
            </Stack>
            <LinearProgress variant="determinate" value={metric.progress} aria-label={metric.label}
              sx={{ height: 6, borderRadius: 1, bgcolor: "var(--sn-border-soft)", "& .MuiLinearProgress-bar": { bgcolor: metric.color } }} />
          </Box>)}
        </Box>
        <Typography sx={{ mt: 1.5, color: scene.mutedText, fontSize: 13 }}>{copy.journey.exampleNote}</Typography>
      </Box>
      <Typography color="text.secondary">{copy.progressAdvice}</Typography>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <EntryAction destination={appEntryDestinations.progress}>{copy.journey.progressAction}</EntryAction>
        <EntryAction destination={appEntryDestinations.water}>{copy.featureRail[2].title}</EntryAction>
        <EntryAction destination={appEntryDestinations.food} Icon={Utensils}>{copy.journey.foodAction}</EntryAction>
      </Stack>
    </Stack>
  </DetailSection>;
};

export const MobileCommunityPanel = ({ copy, isDarkMode }: { copy: LandingCopy; isDarkMode: boolean }) => {
  const scene = getLandingScene(isDarkMode);
  return <DetailSection id="community" title={copy.communityTitle}>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: TWO_COLUMN_GRID }, gap: 2.5 }}>
      <Stack spacing={1.2}>
        <Stack direction="row" spacing={1} alignItems="center"><Smartphone size={22} aria-hidden="true" /><Typography component="h3" sx={{ fontWeight: 850 }}>{copy.mobileTitle}</Typography></Stack>
        <Typography color="text.secondary">{copy.mobileBody}</Typography>
        <EntryAction destination={appEntryDestinations.today}>{copy.journey.todayAction}</EntryAction>
        <Typography color="text.secondary" sx={{ fontSize: 14 }}>{copy.communityItems.join(" · ")}</Typography>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <EntryAction destination={appEntryDestinations.community} Icon={Users}>{copy.journey.communityAction}</EntryAction>
          <EntryAction destination={appEntryDestinations.recipes} Icon={Utensils}>{copy.journey.recipesAction}</EntryAction>
        </Stack>
      </Stack>
      <Stack spacing={1.2}>
        <Stack direction="row" spacing={1} alignItems="center"><BookOpen size={22} aria-hidden="true" /><Typography component="h3" sx={{ fontWeight: 850 }}>{copy.learningTitle}</Typography></Stack>
        <Typography color="text.secondary">{copy.journey.learningBody}</Typography>
        <Typography sx={{ color: scene.mutedText, fontSize: 14 }}>{copy.learningTopics.join(" · ")}</Typography>
        <EntryAction destination={appEntryDestinations.learning} Icon={BookOpen}>{copy.journey.learningAction}</EntryAction>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ pt: 1 }}>
          <LandingAssistantWorkerAvatar name={copy.mascot.name} size={44} />
          <Typography sx={{ color: scene.mutedText, fontSize: 13 }}>{copy.mascot.body}</Typography>
        </Stack>
      </Stack>
    </Box>
  </DetailSection>;
};
