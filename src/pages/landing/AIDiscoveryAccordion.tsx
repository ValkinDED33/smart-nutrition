import type { NutritionInsight, LandingCopy } from "./landingCopy";
import { Droplets, HeartPulse, ShieldCheck, Sparkles, Utensils, ChevronDown } from "lucide-react";
import { getFeatureRailIcon, getLandingScene, STRONG_SHADOW, GLASS_BLUR_18, START_ALIGN, landingSectionTitleSx, TWO_COLUMN_GRID, GLASS_WHITE_70, LANDING_HOVER_LIFT } from "./landingScene";
import { useState } from "react";
import { createLandingRotationStart, getRotatedItems } from "./landingRotation";
import { Box, Paper, Stack, Chip, Typography } from "@mui/material";
import { playGentleClickSound } from "../../shared/lib/sound";

const getNutritionInsightIcon = (item: NutritionInsight, index: number) => {
  const searchable = `${item.product} ${item.title} ${item.tags.join(" ")}`.toLowerCase();

  if (searchable.includes("jod") || searchable.includes("iodine")) {
    return Droplets;
  }

  if (searchable.includes("omega") || searchable.includes("heart")) {
    return HeartPulse;
  }

  if (searchable.includes("цинк") || searchable.includes("cynk") || searchable.includes("zinc")) {
    return ShieldCheck;
  }

  if (searchable.includes("фол") || searchable.includes("fol") || searchable.includes("women")) {
    return Sparkles;
  }

  if (searchable.includes("біл") || searchable.includes("biał") || searchable.includes("protein")) {
    return Utensils;
  }

  return getFeatureRailIcon(index);
};

export const AIDiscoveryAccordion = ({
  copy,
  isDarkMode,
}: {
  copy: LandingCopy;
  isDarkMode: boolean;
}) => {
  const [openItem, setOpenItem] = useState(0);
  const nutritionInsights: readonly NutritionInsight[] = copy.nutritionInsights;
  const [insightStart] = useState(() =>
    createLandingRotationStart(nutritionInsights.length),
  );
  const scene = getLandingScene(isDarkMode);
  const discoveryItems = getRotatedItems(
    nutritionInsights,
    insightStart,
    6,
  ).map((item, index) => ({
    title: item.title,
    product: item.product,
    benefit: item.benefit,
    note: item.note,
    detail: item.contains,
    tags: item.tags,
    tone: item.tone,
    Icon: getNutritionInsightIcon(item, index),
  }));

  return (
    <Box
      id="ai-discovery"
      component="section"
      data-landing-ai-accordion="true"
      sx={{
        width: "100%",
        maxWidth: 1440,
        mx: "auto",
        px: { xs: 2, sm: 3, md: 5 },
        pb: { xs: 4, md: 5 },
      }}
    >
      <Paper
        elevation={0}
        sx={{
          borderRadius: 1,
          overflow: "hidden",
          border: `1px solid ${scene.featureRailBorder}`,
          background: isDarkMode
            ? "linear-gradient(135deg, rgba(2,6,23,0.94), rgba(8,13,26,0.96))"
            : "linear-gradient(135deg, rgba(255,255,255,0.94), rgba(248,250,252,0.88))",
          boxShadow: STRONG_SHADOW,
          backdropFilter: GLASS_BLUR_18,
        }}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", lg: "0.42fr 0.58fr" },
            minHeight: { md: 460 },
          }}
        >
          <Stack
            spacing={1.5}
            sx={{
              p: { xs: 2.2, md: 3.2 },
              borderRight: {
                lg: `1px solid ${scene.featureRailBorder}`,
              },
            }}
          >
            <Chip
              label={copy.nutritionInsightEyebrow}
              sx={{
                alignSelf: START_ALIGN,
                bgcolor: scene.eyebrowBg,
                color: scene.eyebrowColor,
                border: `1px solid ${scene.eyebrowBorder}`,
                fontWeight: 900,
              }}
            />
            <Typography component="h2" variant="h3" sx={landingSectionTitleSx}>
              {copy.nutritionInsightTitle}
            </Typography>
            <Typography color="text.secondary" sx={{ lineHeight: 1.75 }}>
              {copy.nutritionInsightBody}
            </Typography>
            <Stack direction="row" spacing={0.8} useFlexGap flexWrap="wrap">
              {nutritionInsights.slice(0, 4).map((pill) => (
                <Chip
                  key={pill.product}
                  label={pill.product}
                  variant="outlined"
                  size="small"
                  sx={{ fontWeight: 800 }}
                />
              ))}
            </Stack>
          </Stack>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: TWO_COLUMN_GRID },
              alignContent: "start",
              borderTop: {
                xs: `1px solid ${scene.featureRailBorder}`,
                lg: "none",
              },
            }}
          >
            {discoveryItems.map((item, index) => {
              const isOpen = openItem === index;
              const buttonId = `ai-discovery-button-${index}`;
              const panelId = `ai-discovery-panel-${index}`;
              const Icon = item.Icon;

              return (
                <Box
                  key={`${item.title}-${index}`}
                  data-landing-discovery-window="true"
                  data-landing-nutrition-ingredient-window="true"
                  sx={{
                    minHeight: { xs: "auto", md: isOpen ? 214 : 118 },
                    borderRight: {
                      md:
                        index % 2 === 0
                          ? `1px solid ${scene.featureRailBorder}`
                          : "none",
                    },
                    borderBottom: `1px solid ${scene.featureRailBorder}`,
                    backgroundColor: isOpen
                      ? isDarkMode
                        ? "rgba(255,255,255,0.07)"
                        : GLASS_WHITE_70
                      : "transparent",
                    transition:
                      "background-color 180ms ease, box-shadow 180ms ease, transform 180ms ease, min-height 220ms ease",
                    "&:hover": {
                      backgroundColor: isDarkMode
                        ? "rgba(255,255,255,0.09)"
                        : "rgba(255,255,255,0.82)",
                      boxShadow: isDarkMode
                        ? "inset 0 0 0 1px rgba(163,230,53,0.2)"
                        : "inset 0 0 0 1px rgba(20,184,166,0.2)",
                      transform: LANDING_HOVER_LIFT,
                    },
                  }}
                >
                  <Box
                    component="button"
                    id={buttonId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => {
                      playGentleClickSound();
                      setOpenItem(isOpen ? -1 : index);
                    }}
                    sx={{
                      width: "100%",
                      minHeight: { xs: 82, md: 118 },
                      p: { xs: 1.45, md: 1.7 },
                      border: 0,
                      borderRadius: 0,
                      display: "grid",
                      gridTemplateColumns: "auto 1fr auto",
                      gap: 1.4,
                      alignItems: "start",
                      color: "inherit",
                      textAlign: "left",
                      background: "transparent",
                      cursor: "pointer",
                      transition: "min-height 220ms ease",
                      "&:focus-visible": {
                        outline: `3px solid ${scene.accentColor}`,
                        outlineOffset: -5,
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: 38,
                        height: 38,
                        borderRadius: 1,
                        display: "grid",
                        placeItems: "center",
                        color: scene.featureIconColor,
                        backgroundColor: scene.featureIconBg,
                        boxShadow: scene.featureIconShadow,
                      }}
                    >
                      <Icon size={20} aria-hidden="true" />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        sx={{
                          color: item.tone,
                          fontSize: 11,
                          fontWeight: 900,
                          textTransform: "uppercase",
                        }}
                      >
                        {item.product}
                      </Typography>
                      <Typography
                        component="h3"
                        sx={{
                          color: scene.heroText,
                          fontWeight: 900,
                          fontSize: { xs: 16, md: 17 },
                          lineHeight: 1.2,
                        }}
                      >
                        {item.title}
                      </Typography>
                      <Typography
                        sx={{
                          mt: 0.5,
                          color: scene.mutedText,
                          fontSize: 12,
                          lineHeight: 1.45,
                          fontWeight: 700,
                          display: isOpen ? "block" : "-webkit-box",
                          WebkitLineClamp: isOpen ? "unset" : 1,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {item.detail}
                      </Typography>
                    </Box>
                    <Box
                      aria-hidden="true"
                      sx={{
                        width: 34,
                        height: 34,
                        borderRadius: "50%",
                        display: "grid",
                        placeItems: "center",
                        border: `1px solid ${scene.featureRailBorder}`,
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        transition: "transform 220ms ease, background-color 180ms ease",
                        backgroundColor: isOpen
                          ? scene.featureIconBg
                          : "rgba(255,255,255,0.04)",
                      }}
                    >
                      <ChevronDown size={20} aria-hidden="true" />
                    </Box>
                  </Box>

                  <Box
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    hidden={!isOpen}
                    sx={{
                      px: { xs: 1.8, md: 2.2 },
                      pb: { xs: 1.8, md: 2.2 },
                    }}
                  >
                    <Stack
                      data-landing-nutrition-mini-table="true"
                      spacing={1}
                      sx={{
                        p: 1.2,
                        borderRadius: 1,
                        border: `1px solid ${scene.featureRailBorder}`,
                        background: isDarkMode
                          ? "linear-gradient(135deg, rgba(15,23,42,0.9), rgba(6,78,59,0.34))"
                          : "linear-gradient(135deg, rgba(255,255,255,0.9), rgba(236,253,245,0.76))",
                      }}
                    >
                      {[
                        {
                          label: copy.nutritionContainsLabel,
                          value: item.detail,
                        },
                        {
                          label: copy.nutritionBenefitLabel,
                          value: item.benefit,
                        },
                        {
                          label: copy.nutritionNoteLabel,
                          value: item.note,
                        },
                      ].map((row) => (
                        <Box
                          key={row.label}
                          sx={{
                            display: "grid",
                            gridTemplateColumns: { xs: "1fr", sm: "104px 1fr" },
                            gap: { xs: 0.35, sm: 1 },
                            alignItems: "start",
                          }}
                        >
                          <Typography
                            sx={{
                              color: item.tone,
                              fontSize: 11,
                              fontWeight: 900,
                              letterSpacing: 0,
                              textTransform: "uppercase",
                            }}
                          >
                            {row.label}
                          </Typography>
                          <Typography
                            sx={{
                              color: scene.heroText,
                              fontSize: 13,
                              fontWeight: 750,
                              lineHeight: 1.45,
                            }}
                          >
                            {row.value}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                    <Stack direction="row" spacing={0.8} useFlexGap flexWrap="wrap" sx={{ mt: 1.2 }}>
                      {item.tags.map((tag) => (
                        <Chip
                          key={tag}
                          size="small"
                          label={tag}
                          sx={{
                            bgcolor: `${item.tone}22`,
                            color: scene.heroText,
                            border: `1px solid ${item.tone}55`,
                            fontWeight: 800,
                          }}
                        />
                      ))}
                    </Stack>
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      </Paper>
    </Box>
  );
};
