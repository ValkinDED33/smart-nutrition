import type { LandingCopy, LandingAssistantTool, CompanionCapabilitySlide } from "./landingCopy";
import { useState } from "react";
import { getLandingScene, getAssistantToolIcon, landingSectionTitleSx, STRONG_SHADOW, GLASS_WHITE_72, GLASS_BLUR_14, WEBKIT_LINE_CLAMP_DISPLAY, iconButtonSx, LANDING_HOVER_LIFT } from "./landingScene";
import { getIndexedValue } from "./landingRotation";
import { lighten, darken, Box, Stack, Typography, Paper, Chip, Button } from "@mui/material";
import { playGentleClickSound } from "../../shared/lib/sound";
import { motion } from "framer-motion";
import { LandingAssistantWorkerAvatar } from "./LandingAssistantWorkerAvatar";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const CompanionCapabilitySlider = ({
  copy,
  isDarkMode,
}: {
  copy: LandingCopy;
  isDarkMode: boolean;
}) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const scene = getLandingScene(isDarkMode);
  const assistantTools: readonly LandingAssistantTool[] = copy.assistantTools;
  const slides: CompanionCapabilitySlide[] = assistantTools.map((tool, index) => ({
    title: tool.title,
    body: tool.body,
    product: tool.product,
    contains: tool.contains,
    benefit: tool.benefit,
    tags: tool.tags,
    Icon: getAssistantToolIcon(index),
    tone: tool.tone,
  }));
  const active = getIndexedValue(slides, activeSlide) ?? slides.at(0);

  if (!active) {
    return null;
  }

  const ActiveIcon = active.Icon;
  const productColor = isDarkMode ? lighten(active.tone, 0.25) : darken(active.tone, 0.5);
  const goToSlide = (direction: -1 | 1) => {
    playGentleClickSound();
    setActiveSlide((current) => (current + direction + slides.length) % slides.length);
  };

  return (
    <Box
      component="section"
      aria-label={copy.sliderAriaLabel}
      data-landing-capability-slider="true"
      sx={{
        width: "100%",
        maxWidth: 1440,
        mx: "auto",
        px: { xs: 2, sm: 3, md: 5 },
        pb: { xs: 2.2, md: 5 },
      }}
    >
      <Stack spacing={{ xs: 0.75, md: 1.2 }} sx={{ mb: { xs: 1, md: 2 } }}>
        <Typography variant="overline" sx={{ color: scene.accentColor, fontWeight: 900 }}>
          {copy.sliderEyebrow}
        </Typography>
        <Typography component="h2" variant="h3" sx={landingSectionTitleSx}>
          {copy.sliderTitle}
        </Typography>
        <Typography
          color="text.secondary"
          sx={{
            maxWidth: 820,
            lineHeight: 1.7,
            display: { xs: "none", sm: "block" },
          }}
        >
          {copy.sliderBody}
        </Typography>
      </Stack>

      <Paper
        elevation={0}
        sx={{
          overflow: "hidden",
          borderRadius: 1,
          border: `1px solid ${scene.featureRailBorder}`,
          background: isDarkMode
            ? "linear-gradient(90deg, rgba(8,13,26,0.98) 0 50%, rgba(3,7,18,0.96) 50% 100%)"
            : "linear-gradient(90deg, rgba(255,255,255,0.98) 0 50%, rgba(241,245,249,0.92) 50% 100%)",
          boxShadow: STRONG_SHADOW,
        }}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", lg: "0.48fr 0.52fr" },
            minHeight: { lg: 420 },
          }}
        >
          <Box
            data-landing-slider-function-preview="true"
            sx={{
              position: "relative",
              minHeight: { xs: 0, lg: 420 },
              display: { xs: "none", lg: "grid" },
              gridTemplateRows: "auto 1fr",
              alignItems: "center",
              p: { xs: 2, md: 4 },
              overflow: "hidden",
              background: isDarkMode
                ? `radial-gradient(circle at 50% 46%, ${active.tone}44, transparent 25%), radial-gradient(circle at 72% 28%, rgba(255,255,255,0.2), transparent 18%), linear-gradient(135deg, rgba(15,23,42,0.88), rgba(3,7,18,0.96))`
                : `radial-gradient(circle at 50% 46%, ${active.tone}33, transparent 28%), radial-gradient(circle at 70% 26%, rgba(255,255,255,0.96), transparent 18%), linear-gradient(135deg, rgba(236,253,245,0.92), rgba(224,242,254,0.9))`,
              borderRight: { lg: `1px solid ${scene.featureRailBorder}` },
            }}
          >
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ zIndex: 2 }}>
              {active.tags.slice(0, 4).map((tag) => (
                <Chip
                  key={tag}
                  label={tag}
                  variant="outlined"
                  size="small"
                  sx={{
                    borderColor: `${active.tone}66`,
                    color: scene.heroText,
                    bgcolor: isDarkMode ? "rgba(2,6,23,0.48)" : GLASS_WHITE_72,
                    fontWeight: 900,
                    backdropFilter: GLASS_BLUR_14,
                  }}
                />
              ))}
            </Stack>
            <Box
              component={motion.div}
                key={active.title}
                initial={{ opacity: 0, scale: 0.92, rotate: -2 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              sx={{
                alignSelf: "center",
                justifySelf: "center",
                width: { xs: "100%", sm: 360, md: 420 },
                maxWidth: "100%",
                minHeight: { xs: 250, md: 320 },
                p: { xs: 2, md: 2.5 },
                borderRadius: 1,
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                gap: 1.6,
                alignItems: "center",
                background: isDarkMode
                  ? "rgba(2,6,23,0.52)"
                  : GLASS_WHITE_72,
                border: `1px solid ${scene.featureRailBorder}`,
                boxShadow: `0 0 90px ${active.tone}55`,
                backdropFilter: "blur(16px)",
              }}
            >
              <LandingAssistantWorkerAvatar
                name={copy.mascot.name}
                mood="coach"
                size={118}
              />
              <Box
                sx={{
                  minWidth: 0,
                }}
              >
                <Box
                  sx={{
                    width: 58,
                    height: 58,
                    borderRadius: 1,
                    display: "grid",
                    placeItems: "center",
                    color: isDarkMode ? "#ecfeff" : "#042f2e",
                    background: `linear-gradient(135deg, ${active.tone}, rgba(255,255,255,0.88))`,
                    boxShadow: `inset 0 0 22px rgba(255,255,255,0.34), 0 18px 42px ${active.tone}55`,
                    mb: 1.2,
                  }}
                >
                  <ActiveIcon size={30} aria-hidden="true" />
                </Box>
                <Typography sx={{ color: scene.heroText, fontSize: 24, fontWeight: 950, lineHeight: 1.04 }}>
                  {active.title}
                </Typography>
                <Typography sx={{ mt: 0.8, color: scene.mutedText, fontWeight: 750, lineHeight: 1.5 }}>
                  {active.product}
                </Typography>
              </Box>
            </Box>

            <Paper
              elevation={0}
              component={motion.div}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: [0, -8, 0] }}
              transition={{
                opacity: { duration: 0.24 },
                y: { duration: 4.8, repeat: Infinity, ease: "easeInOut" },
              }}
              sx={{
                position: "absolute",
                left: { xs: 18, md: 36 },
                bottom: { xs: 18, md: 36 },
                maxWidth: { xs: 245, md: 310 },
                p: 1.5,
                borderRadius: 1,
                border: `1px solid ${scene.featureRailBorder}`,
                bgcolor: isDarkMode ? "rgba(2,6,23,0.68)" : GLASS_WHITE_72,
                color: scene.heroText,
                backdropFilter: "blur(16px)",
              }}
            >
              <Typography sx={{ fontSize: 12, color: scene.featureMuted, fontWeight: 900 }}>
                {copy.mascot.name}
              </Typography>
              <Typography sx={{ mt: 0.4, fontWeight: 900, lineHeight: 1.25 }}>
                {active.product}
              </Typography>
              <Typography sx={{ mt: 0.5, color: scene.mutedText, fontSize: 12, lineHeight: 1.45 }}>
                {active.benefit}
              </Typography>
            </Paper>
          </Box>

          <Stack
            spacing={{ xs: 1.3, md: 3 }}
            sx={{
              p: { xs: 1.35, md: 3, lg: 3.5 },
              minHeight: { xs: "auto", lg: 420 },
              justifyContent: "space-between",
              bgcolor: isDarkMode ? "rgba(255,255,255,0.03)" : "#ffffff",
            }}
          >
            <Stack spacing={{ xs: 1.1, md: 2.4 }}>
              <Stack
                direction="row"
                spacing={0.7}
                useFlexGap
                flexWrap="wrap"
                sx={{ display: { xs: "none", sm: "flex" } }}
              >
                {active.tags.map((tag) => (
                  <Chip
                    key={tag}
                    label={tag}
                    variant="outlined"
                    sx={{
                      borderColor: scene.proofBorder,
                      color: scene.proofColor,
                      bgcolor: scene.proofBg,
                      fontWeight: 900,
                    }}
                  />
                ))}
              </Stack>
              <Typography
                component={motion.h3}
                key={active.title}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22 }}
                sx={{
                  m: 0,
                  color: scene.heroText,
                  fontSize: { xs: 23, md: 32, lg: 40 },
                  lineHeight: 1.02,
                  fontWeight: 900,
                  letterSpacing: 0,
                }}
              >
                {active.title}
              </Typography>
              {active.product ? (
                <Typography
                  data-landing-slide-product="true"
                  sx={{
                    m: 0,
                    color: productColor,
                    fontSize: { xs: 15, md: 24 },
                    lineHeight: 1.25,
                    fontWeight: 900,
                  }}
                >
                  {active.product}
                </Typography>
              ) : null}
              {active.contains ? (
                <Paper
                  elevation={0}
                  sx={{
                    p: { xs: 1, md: 1.6 },
                    borderRadius: 1,
                    border: `1px solid ${scene.featureRailBorder}`,
                    bgcolor: isDarkMode ? "rgba(255,255,255,0.05)" : "rgba(236,253,245,0.72)",
                  }}
                >
                  <Typography sx={{ color: scene.heroText, fontWeight: 900 }}>
                    {active.contains}
                  </Typography>
                  {active.benefit ? (
                    <Typography
                      sx={{
                        mt: 0.6,
                        color: scene.mutedText,
                        lineHeight: 1.45,
                        display: WEBKIT_LINE_CLAMP_DISPLAY,
                        WebkitLineClamp: { xs: 2, sm: "unset" },
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {active.benefit}
                    </Typography>
                  ) : null}
                </Paper>
              ) : null}
              <Typography
                key={active.body}
                component={motion.p}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.04 }}
                sx={{
                  m: 0,
                  maxWidth: 680,
                  color: scene.mutedText,
                  fontSize: { xs: 14, md: 19 },
                  lineHeight: { xs: 1.45, md: 1.65 },
                  fontWeight: 650,
                  display: WEBKIT_LINE_CLAMP_DISPLAY,
                  WebkitLineClamp: { xs: 2, sm: "unset" },
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {active.body}
              </Typography>
            </Stack>

            <Stack direction="row" spacing={{ xs: 1, md: 1.2 }} useFlexGap flexWrap="wrap" alignItems="center">
              <Stack direction="row" spacing={{ xs: 0.75, md: 1.2 }}>
                <Button
                  type="button"
                  variant="outlined"
                  onClick={() => goToSlide(-1)}
                  aria-label={copy.sliderPreviousLabel}
                  sx={{
                    ...iconButtonSx,
                    width: { xs: 44, md: 58 },
                    height: { xs: 44, md: 58 },
                    borderRadius: "50%",
                    minWidth: { xs: 44, md: 58 },
                    "&:hover": {
                      transform: LANDING_HOVER_LIFT,
                      borderColor: active.tone,
                    },
                    "&:focus-visible": {
                      outline: `3px solid ${productColor}`,
                      outlineOffset: 3,
                    },
                  }}
                >
                  <ChevronLeft size={24} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outlined"
                  onClick={() => goToSlide(1)}
                  aria-label={copy.sliderNextLabel}
                  sx={{
                    ...iconButtonSx,
                    width: { xs: 44, md: 58 },
                    height: { xs: 44, md: 58 },
                    borderRadius: "50%",
                    minWidth: { xs: 44, md: 58 },
                    "&:hover": {
                      transform: LANDING_HOVER_LIFT,
                      borderColor: active.tone,
                    },
                    "&:focus-visible": {
                      outline: `3px solid ${productColor}`,
                      outlineOffset: 3,
                    },
                  }}
                >
                  <ChevronRight size={24} aria-hidden="true" />
                </Button>
              </Stack>
              <Box
                data-landing-slide-indicators="true"
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(6, 44px)",
                  gap: 0.5,
                  "@media (max-width:359.95px)": { gridTemplateColumns: "repeat(3, 44px)" },
                }}
              >
                {slides.map((slide, index) => (
                  <Box
                    key={slide.title}
                    component="button"
                    type="button"
                    aria-label={copy.sliderShowLabel(slide.title)}
                    aria-current={index === activeSlide ? "true" : undefined}
                    onClick={() => {
                      playGentleClickSound();
                      setActiveSlide(index);
                    }}
                    sx={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      flexShrink: 0,
                      display: "grid",
                      placeItems: "center",
                      borderRadius: 1,
                      border: 0,
                      p: 0,
                      cursor: "pointer",
                      bgcolor: "transparent",
                      "&::before": {
                        content: '""',
                        width: index === activeSlide ? 30 : 10,
                        height: 10,
                        borderRadius: 999,
                        bgcolor: index === activeSlide ? productColor : "var(--sn-text-secondary)",
                        transition: "width 180ms ease, background-color 180ms ease",
                      },
                      "&:focus-visible": {
                        outline: `2px solid ${productColor}`,
                        outlineOffset: 3,
                      },
                    }}
                  />
                ))}
              </Box>
            </Stack>
          </Stack>
        </Box>
      </Paper>
    </Box>
  );
};
