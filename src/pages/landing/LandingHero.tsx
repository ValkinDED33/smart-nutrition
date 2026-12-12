import type { LandingCopy, LandingLanguage } from "./landingCopy";
import { getLandingScene, STRONG_SHADOW, START_ALIGN, GLASS_BLUR_14, WEBKIT_LINE_CLAMP_DISPLAY, GLASS_BLUR_18 } from "./landingScene";
import { useState } from "react";
import { createLandingRotationStart, getIndexedValue } from "./landingRotation";
import { Box, Stack, Chip, Typography, Button, Tooltip } from "@mui/material";
import { LandingAssistantWorkerAvatar } from "./LandingAssistantWorkerAvatar";
import { Link } from "react-router-dom";
import { playAIDiscoverySound, playGentleClickSound } from "../../shared/lib/sound";
import { MessageSquareText, Bot, Utensils, BarChart3, Bell, Users, Sparkles } from "lucide-react";
import { appEntryDestinations, createAppEntryHref } from "../../features/auth/authDestination";

const navigationIcons = [Bot, Utensils, BarChart3, Bell, Users, Sparkles] as const;
import { CompanionExperienceScene } from "./CompanionExperienceScene";

export const Hero = ({
  copy,
  language,
  isDarkMode,
}: {
  copy: LandingCopy;
  language: LandingLanguage;
  isDarkMode: boolean;
}) => {
  const scene = getLandingScene(isDarkMode);
  const [heroLineIndex] = useState(() =>
    createLandingRotationStart(copy.heroTyping.length),
  );
  const heroLine = getIndexedValue(copy.heroTyping, heroLineIndex) ?? copy.heroTyping[0];

  return (
    <Box
      id="ai-overview"
      component="section"
      data-landing-hero-blueprint="true"
      sx={{
        position: "relative",
        minHeight: { xs: "auto", md: "auto", lg: "min(720px, calc(100svh - 24px))" },
        overflow: "hidden",
        borderRadius: { xs: 0, md: 1 },
        px: { xs: 2, sm: 3, md: 4, lg: 4.5 },
        pt: { xs: 6.5, sm: 9, md: 9, lg: 8 },
        pb: { xs: 2, md: 3, lg: 2 },
        display: { xs: "flex", md: "grid", lg: "grid" },
        gridTemplateColumns: {
          md: "minmax(0, 0.86fr) minmax(340px, 0.74fr)",
          lg: "minmax(0, 0.78fr) minmax(520px, 1fr)",
        },
        gridTemplateRows: { md: "auto auto", lg: "1fr" },
        columnGap: { md: 2.5, lg: 4 },
        rowGap: { md: 2, lg: 0 },
        flexDirection: "column",
        justifyContent: "space-between",
        color: scene.heroText,
        background: scene.heroBackground,
        border: `1px solid ${scene.featureRailBorder}`,
        boxShadow: STRONG_SHADOW,
      }}
    >
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          background: scene.heroOverlay,
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          opacity: scene.gridOpacity,
          backgroundImage: scene.gridLines,
          backgroundSize: "42px 42px",
          maskImage:
            "linear-gradient(180deg, rgba(0,0,0,0.86), rgba(0,0,0,0.1))",
        }}
      />
      <Stack
        spacing={{ xs: 1.2, md: 2 }}
        sx={{
          position: "relative",
          zIndex: 3,
          gridColumn: { md: "1", lg: "1" },
          gridRow: { md: "1", lg: "1" },
          maxWidth: { xs: 980, md: 560, lg: 620 },
          minWidth: 0,
          pt: { xs: 0.3, md: 2, lg: 4 },
          pb: { md: 3 },
          alignSelf: { lg: "center" },
        }}
      >
        <Chip
          label={copy.eyebrow}
          sx={{
            alignSelf: START_ALIGN,
            bgcolor: scene.eyebrowBg,
            color: scene.eyebrowColor,
            border: `1px solid ${scene.eyebrowBorder}`,
            fontWeight: 900,
            backdropFilter: GLASS_BLUR_14,
          }}
        />
        <Typography
          component="h1"
          sx={{
            fontSize: { xs: 28, sm: 48, md: 44, lg: 56, xl: 64 },
            lineHeight: { xs: 1.04, md: 1 },
            fontWeight: 900,
            letterSpacing: 0,
            maxWidth: { xs: "100%", sm: 760, md: 520, lg: 600 },
            overflowWrap: "anywhere",
            textWrap: "balance",
            textShadow: scene.titleShadow,
            "@media (min-width: 900px) and (max-height: 760px)": {
              fontSize: 50,
            },
          }}
        >
          {copy.headline.prefix}{" "}
          <Box
            component="span"
            sx={{
              color: scene.accentColor,
              textShadow: scene.accentShadow,
            }}
          >
            {copy.headline.accent}
          </Box>{" "}
          {copy.headline.suffix}
        </Typography>
        <Typography
          component="p"
          sx={{
            display: { xs: "none", sm: "block" },
            minHeight: { xs: "auto", sm: 34 },
            fontSize: { xs: 16.5, sm: 22, md: 23, lg: 28 },
            lineHeight: 1.15,
            fontWeight: 900,
            color: scene.typingColor,
            maxWidth: { xs: "100%", md: 560 },
            textWrap: "balance",
          }}
        >
          {heroLine}
        </Typography>
        <Typography
          sx={{
            maxWidth: 760,
            color: scene.mutedText,
            fontSize: { xs: 14.5, md: 20 },
            lineHeight: { xs: 1.45, md: 1.65 },
            fontWeight: 600,
            display: WEBKIT_LINE_CLAMP_DISPLAY,
            WebkitLineClamp: { xs: 3, sm: "unset" },
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {copy.subtitle}
        </Typography>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          flexWrap="wrap"
          sx={{
            display: { xs: "none", sm: "flex" },
            "@media (min-width: 900px) and (max-height: 760px)": {
              display: "none",
            },
          }}
        >
          {copy.proof.map((item) => (
            <Chip
              key={item}
              label={item}
              variant="outlined"
              sx={{
                borderColor: scene.proofBorder,
                color: scene.proofColor,
                bgcolor: scene.proofBg,
                backdropFilter: "blur(10px)",
              }}
            />
          ))}
        </Stack>
        <Stack
          direction="row"
          spacing={1.2}
          alignItems="center"
          sx={{
            display: { xs: "flex", md: "none" },
            p: 0.9,
            borderRadius: 1,
            border: `1px solid ${scene.mobilePanelBorder}`,
            backgroundColor: scene.mobilePanelBg,
            backdropFilter: GLASS_BLUR_14,
          }}
        >
          <LandingAssistantWorkerAvatar name={copy.mascot.name} size={44} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900 }}>{copy.mascot.title}</Typography>
            <Typography
              sx={{
                color: scene.mutedText,
                fontSize: 12.5,
                lineHeight: 1.35,
                display: { xs: "none", sm: WEBKIT_LINE_CLAMP_DISPLAY },
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {copy.mascot.body}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={{ xs: 0.8, sm: 1.4 }}>
          <Button
            component={Link}
            to="/register"
            variant="contained"
            size="large"
            onClick={playAIDiscoverySound}
            sx={{
              flex: { xs: "1 1 160px", sm: "0 1 auto" },
              px: { xs: 1.6, sm: 3.2 },
              py: { xs: 1.05, sm: 1.4 },
              color: "#ffffff",
            }}
          >
            {copy.primary}
          </Button>
          <Tooltip title={copy.telegramCta}>
            <Button
              component={Link}
              to={createAppEntryHref(appEntryDestinations.telegram)}
              variant="outlined"
              size="large"
              aria-label={copy.telegramCta}
              onClick={playGentleClickSound}
              startIcon={<MessageSquareText size={18} aria-hidden="true" />}
              sx={{
                flex: { xs: "0 0 44px", sm: "0 1 auto" },
                minWidth: { xs: 44, sm: "auto" },
                minHeight: 44,
                px: { xs: 0, sm: 3.2 },
                py: { xs: 1.05, sm: 1.4 },
                color: scene.secondaryButtonColor,
                borderColor: scene.secondaryButtonBorder,
                bgcolor: scene.secondaryButtonBg,
                "& .MuiButton-startIcon": { mr: { xs: 0, sm: 1 }, ml: { xs: 0, sm: -0.5 } },
              }}
            >
              <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>{copy.telegramCta}</Box>
            </Button>
          </Tooltip>
        </Stack>
      </Stack>

      <CompanionExperienceScene copy={copy} language={language} isDarkMode={isDarkMode} />

      <Box component="nav" aria-label={copy.journey.navigationAria} data-landing-section-navigation="true"
        sx={{
          position: "relative", zIndex: 3, gridColumn: { md: "1 / -1" }, gridRow: { md: 2 },
          display: "flex", gap: 1, overflowX: "auto", maxWidth: "100%", mt: 2, py: 0.5,
          borderTop: `1px solid ${scene.featureRailBorder}`, backdropFilter: GLASS_BLUR_18
        }}>
        {copy.featureRail.map((feature, index) => {
          const Icon = navigationIcons.at(index)!;
          return <Box key={feature.anchor} component="a" href={`#${feature.anchor}`}
            onClick={() => {
              const details = document.getElementById(feature.anchor)?.querySelector("details");
              if (details) details.open = true;
            }}
            sx={{
              display: "inline-flex", alignItems: "center", gap: 0.8, minHeight: 44, flexShrink: 0,
              px: 1.2, color: scene.heroText, textDecoration: "none", fontSize: 13, fontWeight: 800, borderRadius: 1,
              "&:hover": { bgcolor: scene.featureIconBg }, "&:focus-visible": { outline: `2px solid ${scene.accentColor}`, outlineOffset: -2 }
            }}>
            <Icon size={17} aria-hidden="true" />{feature.title}
          </Box>;
        })}
      </Box>
    </Box>
  );
};
