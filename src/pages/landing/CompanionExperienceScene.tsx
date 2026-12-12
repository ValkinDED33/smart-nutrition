import type { AssistantWorkerToolId } from "../../features/assistant/assistantManifest";
import { CalendarDays, Utensils, Droplets, Camera, MessageSquareText, HeartPulse, Activity, Users, Bell, BarChart3, ShieldCheck, Sparkles } from "lucide-react";
import type { LandingCopy, LandingLanguage, NutritionInsight } from "./landingCopy";
import { getLandingScene, getAssistantToolIcon, GLASS_WHITE_72, GLASS_BLUR_18, LANDING_THREE_COLUMN_GRID, LANDING_TEAL_TINT_10, LANDING_HOVER_LIFT, GLASS_WHITE_70, WEBKIT_LINE_CLAMP_DISPLAY } from "./landingScene";
import { useState } from "react";
import { createLandingRotationStart, getRotatedItems } from "./landingRotation";
import { assistantWorkerTools, getAssistantWorkerToolText } from "../../features/assistant/assistantManifest";
import { Box, Paper, Stack, Typography, LinearProgress } from "@mui/material";
import { motion } from "framer-motion";

const LANDING_WORKER_TOOL_IDS: readonly AssistantWorkerToolId[] = [
  "nutrition",
  "water",
  "photo",
  "telegram",
  "health",
  "reminders",
];

const getLandingWorkerToolIcon = (toolId: AssistantWorkerToolId) => {
  switch (toolId) {
    case "planning":
      return CalendarDays;
    case "nutrition":
      return Utensils;
    case "water":
      return Droplets;
    case "photo":
      return Camera;
    case "telegram":
    case "chat":
      return MessageSquareText;
    case "health":
      return HeartPulse;
    case "activity":
      return Activity;
    case "family":
      return Users;
    case "reminders":
      return Bell;
    case "analytics":
      return BarChart3;
    case "safety":
      return ShieldCheck;
    default:
      return Sparkles;
  }
};

const landingCompanionOrbitRings = [
  { size: { sm: 245, md: 322 }, rotate: 0, duration: 15 },
  { size: { sm: 295, md: 392 }, rotate: 16, duration: 19 },
  { size: { sm: 345, md: 462 }, rotate: -14, duration: 24 },
] as const;

const landingCompanionSignalNodes = [
  { id: "water", angle: 28, distance: { sm: 126, md: 168 }, color: "#22d3ee" },
  { id: "food", angle: 118, distance: { sm: 116, md: 156 }, color: "#a3e635" },
  { id: "care", angle: 216, distance: { sm: 122, md: 164 }, color: "#34d399" },
  { id: "memory", angle: 308, distance: { sm: 134, md: 178 }, color: "#60a5fa" },
] as const;

export const CompanionExperienceScene = ({
  copy,
  language,
  isDarkMode,
}: {
  copy: LandingCopy;
  language: LandingLanguage;
  isDarkMode: boolean;
}) => {
  const scene = getLandingScene(isDarkMode);
  const nutritionInsights: readonly NutritionInsight[] = copy.nutritionInsights;
  const cardPositions = [
    { left: { sm: 10, md: 72 }, top: { sm: 24, md: 58 } },
    { right: { sm: 4, md: 42 }, top: { sm: 90, md: 130 } },
    { left: { sm: 18, md: 22 }, top: { sm: 214, md: 258 } },
    { left: { sm: 94, md: 128 }, bottom: { sm: 68, md: 92 } },
    { right: { sm: 32, md: 70 }, bottom: { sm: 46, md: 74 } },
  ] as const;
  const [heroInsightStart] = useState(() =>
    createLandingRotationStart(nutritionInsights.length),
  );
  const referenceCards = getRotatedItems(
    nutritionInsights,
    heroInsightStart,
    5,
  ).map((item, index) => ({
    ...item,
    id: `${item.product}-${index}`,
    label: item.product,
    value: item.contains,
    badge: index < 2 ? item.tags[0] : null,
    sx: cardPositions.at(index) ?? cardPositions[0],
  }));
  const companionToolBadges = LANDING_WORKER_TOOL_IDS.map((toolId) => {
    const tool =
      assistantWorkerTools.find((candidate) => candidate.id === toolId) ??
      assistantWorkerTools[0]!;

    return {
      id: tool.id,
      title: getAssistantWorkerToolText(tool.id, language, "title"),
      body: getAssistantWorkerToolText(tool.id, language, "description"),
      Icon: getLandingWorkerToolIcon(tool.id),
      accent: tool.accent,
    };
  });
  const workerSignals = copy.sceneCards.map((signal, index) => ({
    ...signal,
    Icon: getAssistantToolIcon(index),
  }));

  return (
    <Box
      sx={{
        position: "relative",
        zIndex: 2,
        gridColumn: { md: "2", lg: "2" },
        gridRow: { md: "1", lg: "1" },
        alignSelf: "center",
        justifySelf: "stretch",
        minHeight: { xs: 320, sm: 430, md: 500, lg: 530, xl: 560 },
        width: "100%",
        minWidth: 0,
        mt: { xs: 1, md: 0 },
        display: { xs: "none", md: "grid" },
        placeItems: "center",
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      <Typography sx={{ position: "absolute", top: 0, left: 16, zIndex: 6, color: scene.mutedText, fontSize: 11, fontWeight: 800 }}>
        {copy.journey.exampleLabel}
      </Typography>
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          inset: { xs: "10% 0 4%", md: "2% 2% 0%" },
          borderRadius: 1,
          background: isDarkMode
            ? "radial-gradient(circle at 58% 46%, rgba(163,230,53,0.22), transparent 18%), radial-gradient(circle at 76% 28%, rgba(148,163,184,0.36), transparent 14%), radial-gradient(circle at 50% 82%, rgba(20,184,166,0.2), transparent 28%), linear-gradient(145deg, rgba(2,6,23,0.1), rgba(5,46,22,0.22))"
            : "radial-gradient(circle at 58% 42%, rgba(255,255,255,0.94), transparent 18%), radial-gradient(circle at 76% 28%, rgba(186,230,253,0.56), transparent 16%), radial-gradient(circle at 54% 82%, rgba(20,184,166,0.26), transparent 28%), linear-gradient(145deg, rgba(224,242,254,0.24), rgba(220,252,231,0.34))",
          border: `1px solid ${scene.sceneBorder}`,
          boxShadow: isDarkMode
            ? "inset 0 1px 0 rgba(255,255,255,0.18), 0 60px 160px rgba(0,0,0,0.28)"
            : "inset 0 1px 0 rgba(255,255,255,0.82), 0 60px 150px rgba(14,165,233,0.16)",
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          zIndex: 1,
          width: { sm: 430, md: 520, lg: 590, xl: 660 },
          height: { sm: 430, md: 520, lg: 590, xl: 660 },
          borderRadius: "50%",
          right: { sm: 8, md: -8, lg: 10, xl: 28 },
          top: { sm: -16, md: -6, lg: -18, xl: -34 },
          background: isDarkMode
            ? "radial-gradient(circle, transparent 42%, rgba(255,255,255,0.2) 43%, rgba(163,230,53,0.26) 47%, rgba(20,184,166,0.12) 54%, transparent 61%)"
            : "radial-gradient(circle, transparent 40%, rgba(255,255,255,0.92) 41%, rgba(14,165,233,0.32) 47%, rgba(20,184,166,0.2) 55%, transparent 63%)",
          filter: isDarkMode
            ? "drop-shadow(0 0 58px rgba(163,230,53,0.22))"
            : "drop-shadow(0 0 72px rgba(14,165,233,0.26))",
          opacity: isDarkMode ? 0.96 : 0.88,
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          zIndex: 1,
          left: { sm: "2%", md: "8%" },
          right: { sm: "0%", md: "2%" },
          bottom: { sm: 0, md: 0 },
          height: { sm: 210, md: 265 },
          borderRadius: "50% 50% 0 0",
          background: isDarkMode
            ? "linear-gradient(180deg, transparent 0%, rgba(22,101,52,0.28) 26%, rgba(2,6,23,0.9) 100%)"
            : "linear-gradient(180deg, transparent 0%, rgba(186,230,253,0.46) 26%, rgba(236,253,245,0.92) 100%)",
          filter: "blur(0.5px)",
        }}
      />
      <Box
        aria-hidden
        data-landing-living-companion-field="true"
        sx={{
          position: "absolute",
          zIndex: 2,
          width: { sm: 360, md: 410, lg: 440, xl: 500 },
          height: { sm: 360, md: 410, lg: 440, xl: 500 },
          right: { sm: 42, md: 56, lg: 72, xl: 112 },
          top: { sm: 44, md: 44, lg: 26, xl: 38 },
          pointerEvents: "none",
          "@media (prefers-reduced-motion: reduce)": {
            "& [data-landing-orbit-ring], & [data-landing-signal-node]": {
              animation: "none",
            },
          },
        }}
      >
        {landingCompanionOrbitRings.map((ring, index) => (
          <Box
            key={ring.duration}
            data-landing-orbit-ring
            sx={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: ring.size,
              height: ring.size,
              borderRadius: "50%",
              transform: `translate(-50%, -50%) rotate(${ring.rotate}deg)`,
              border: isDarkMode
                ? "1px solid rgba(163,230,53,0.18)"
                : "1px solid rgba(14,165,233,0.2)",
              borderTopColor: index === 0 ? "#a3e635" : "rgba(34,211,238,0.46)",
              borderRightColor: index === 2 ? "#22d3ee" : "rgba(255,255,255,0.28)",
              boxShadow: isDarkMode
                ? "0 0 42px rgba(34,211,238,0.1)"
                : "0 0 50px rgba(14,165,233,0.13)",
              animation: `landingCompanionOrbit ${ring.duration}s linear infinite`,
            }}
          />
        ))}
        {landingCompanionSignalNodes.map((node, index) => (
          <Box
            key={node.id}
            data-landing-signal-node={node.id}
            sx={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: { sm: 12, md: 15 },
              height: { sm: 12, md: 15 },
              borderRadius: "50%",
              bgcolor: node.color,
              boxShadow: `0 0 22px ${node.color}`,
              transform: {
                sm: `rotate(${node.angle}deg) translateX(${node.distance.sm}px) rotate(-${node.angle}deg)`,
                md: `rotate(${node.angle}deg) translateX(${node.distance.md}px) rotate(-${node.angle}deg)`,
              },
              animation: `landingCompanionSignal ${3.8 + index * 0.4}s ease-in-out infinite`,
              animationDelay: `${index * 0.36}s`,
            }}
          />
        ))}
      </Box>

      <Box
        component={motion.div}
        data-landing-living-companion-stage="true"
        initial={{ opacity: 0, y: 22, scale: 0.96 }}
        animate={{ opacity: 1, y: [0, -8, 0], scale: [1, 1.015, 1] }}
        whileHover={{
          scale: 1.035,
          rotate: -1.4,
          transition: { type: "spring", stiffness: 170, damping: 16 },
        }}
        transition={{
          opacity: { duration: 0.72, ease: "easeOut" },
          y: { duration: 5.8, repeat: Infinity, ease: "easeInOut" },
          scale: { duration: 5.8, repeat: Infinity, ease: "easeInOut" },
        }}
        sx={{
          position: "relative",
          zIndex: 2,
          display: "grid",
          placeItems: "center",
          width: { sm: 300, md: 360, lg: 360, xl: 390 },
          height: { sm: 390, md: 430, lg: 430, xl: 470 },
          mt: { sm: 1, md: 2 },
          pointerEvents: "auto",
          cursor: "default",
          "&:hover [data-landing-companion-head]::after": {
            transform: "translate(-46%, -50%)",
          },
          "&:hover [data-landing-companion-body]::before": {
            transform: "translate(-50%, -50%) scale(1.08) rotate(8deg)",
          },
          "@media (prefers-reduced-motion: reduce)": {
            transform: "none !important",
          },
        }}
      >
        <Box
          aria-hidden
          component={motion.div}
          animate={{ opacity: [0.72, 1, 0.72], scale: [0.96, 1.04, 0.96] }}
          transition={{ duration: 4.6, repeat: Infinity, ease: "easeInOut" }}
          sx={{
            position: "absolute",
            width: { sm: 250, md: 330 },
            height: { sm: 250, md: 330 },
            top: { sm: 30, md: 50 },
            borderRadius: "50%",
            background: isDarkMode
              ? "radial-gradient(circle, rgba(163,230,53,0.24), rgba(20,184,166,0.08) 52%, rgba(2,6,23,0.08) 70%)"
              : "radial-gradient(circle, rgba(255,255,255,0.9), rgba(34,211,238,0.22) 50%, rgba(187,247,208,0.14) 70%)",
            filter: "blur(2px)",
            boxShadow: isDarkMode
              ? "0 0 110px rgba(163,230,53,0.22)"
              : "0 0 120px rgba(14,165,233,0.22)",
          }}
        />
        <Box
          aria-hidden
          component={motion.div}
          data-landing-companion-head
          animate={{ y: [0, -5, 0], rotate: [0, 1.2, 0] }}
          transition={{ duration: 5.4, repeat: Infinity, ease: "easeInOut" }}
          sx={{
            position: "absolute",
            top: { sm: 80, md: 108 },
            width: { sm: 168, md: 214 },
            height: { sm: 132, md: 168 },
            borderRadius: "46% 46% 34% 34%",
            background: isDarkMode
              ? "linear-gradient(145deg, #f8fafc 0%, #dbeafe 48%, #94a3b8 100%)"
              : "linear-gradient(145deg, #ffffff 0%, #ecfeff 48%, #cbd5e1 100%)",
            boxShadow: isDarkMode
              ? "0 34px 90px rgba(0,0,0,0.42), inset -18px -20px 38px rgba(15,23,42,0.18), inset 16px 18px 36px rgba(255,255,255,0.68)"
              : "0 34px 90px rgba(14,165,233,0.2), inset -18px -20px 38px rgba(15,23,42,0.1), inset 16px 18px 36px rgba(255,255,255,0.92)",
            "&::before": {
              content: '""',
              position: "absolute",
              inset: { sm: 26, md: 34 },
              borderRadius: 999,
              background: "#07111f",
              boxShadow: "inset 0 0 28px rgba(20,184,166,0.46)",
            },
            "&::after": {
              content: '""',
              position: "absolute",
              left: "50%",
              top: "52%",
              width: { sm: 90, md: 116 },
              height: { sm: 36, md: 46 },
              transform: "translate(-50%, -50%)",
              background:
                "radial-gradient(circle at 28% 44%, #86efac 0 14%, transparent 15%), radial-gradient(circle at 72% 44%, #86efac 0 14%, transparent 15%), radial-gradient(ellipse at 50% 78%, transparent 0 56%, #86efac 57% 61%, transparent 62%)",
              filter: "drop-shadow(0 0 12px rgba(134,239,172,0.9))",
              transition: "transform 180ms ease",
            },
          }}
        />
        <Box
          aria-hidden
          data-landing-companion-body
          sx={{
            position: "absolute",
            top: { sm: 226, md: 292 },
            width: { sm: 138, md: 178 },
            height: { sm: 148, md: 190 },
            borderRadius: "44% 44% 36% 36%",
            background: isDarkMode
              ? "linear-gradient(145deg, #e2e8f0, #94a3b8)"
              : "linear-gradient(145deg, #ffffff, #cbd5e1)",
            boxShadow: isDarkMode
              ? "0 28px 80px rgba(0,0,0,0.38), inset -16px -20px 34px rgba(15,23,42,0.16)"
              : "0 28px 80px rgba(14,165,233,0.16), inset -14px -18px 32px rgba(15,23,42,0.08)",
            "&::before": {
              content: '""',
              position: "absolute",
              left: "50%",
              top: "48%",
              width: { sm: 58, md: 76 },
              height: { sm: 58, md: 76 },
              transform: "translate(-50%, -50%)",
              borderRadius: "36% 64% 34% 66%",
              background: "linear-gradient(135deg, #22c55e, #bef264)",
              boxShadow: "0 0 32px rgba(134,239,172,0.74)",
              transition: "transform 220ms ease",
            },
          }}
        />
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            top: { sm: 252, md: 320 },
            left: { sm: 48, md: 62 },
            width: { sm: 54, md: 70 },
            height: { sm: 16, md: 20 },
            borderRadius: 999,
            transform: "rotate(32deg)",
            background: "linear-gradient(90deg, #e2e8f0, #94a3b8)",
          }}
        />
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            top: { sm: 252, md: 320 },
            right: { sm: 48, md: 62 },
            width: { sm: 54, md: 70 },
            height: { sm: 16, md: 20 },
            borderRadius: 999,
            transform: "rotate(-32deg)",
            background: "linear-gradient(90deg, #94a3b8, #e2e8f0)",
          }}
        />
      </Box>

      {referenceCards.map((card, index) => (
        <Paper
          key={card.id}
          component={motion.div}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: [0, -6, 0] }}
          transition={{
            opacity: { delay: 0.12 + index * 0.08, duration: 0.3 },
            y: {
              delay: index * 0.16,
              duration: 4 + index * 0.28,
              repeat: Infinity,
              ease: "easeInOut",
            },
          }}
          elevation={0}
          sx={{
            position: "absolute",
            zIndex: 4,
            width: index >= 3 ? { sm: 220, md: 244 } : { sm: 176, md: 218 },
            display:
              index >= 3
                ? { sm: "none", xl: "block" }
                : "block",
            p: { sm: 1.25, md: 1.45 },
            borderRadius: 1,
            border: isDarkMode
              ? "1px solid rgba(255,255,255,0.16)"
              : `1px solid ${GLASS_WHITE_72}`,
            bgcolor: isDarkMode ? "rgba(2,6,23,0.58)" : "rgba(255,255,255,0.42)",
            color: isDarkMode ? "#ffffff" : "#102a43",
            backdropFilter: GLASS_BLUR_18,
            boxShadow: isDarkMode
              ? "0 20px 60px rgba(0,0,0,0.34)"
              : "0 20px 54px rgba(14,165,233,0.18)",
            ...card.sx,
          }}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography sx={{ fontSize: 12, color: scene.sceneCardMuted, fontWeight: 800 }}>
                {card.label}
              </Typography>
              <Typography sx={{ fontWeight: 900, lineHeight: 1.2 }}>
                {index >= 3 ? card.benefit : card.title}
              </Typography>
              {index === 2 ? (
                <LinearProgress
                  variant="determinate"
                  value={72}
                  sx={{
                    mt: 0.9,
                    height: 5,
                    borderRadius: 999,
                    bgcolor: isDarkMode ? "rgba(255,255,255,0.1)" : "rgba(15,23,42,0.1)",
                    "& .MuiLinearProgress-bar": { bgcolor: card.tone },
                  }}
                />
              ) : null}
              {index < 3 ? (
                <Typography sx={{ mt: 0.45, color: scene.sceneCardMuted, fontSize: 11, fontWeight: 700 }}>
                  {card.value}
                </Typography>
              ) : null}
            </Box>
            {card.badge ? (
              <Box
                sx={{
                  minWidth: 52,
                  height: 32,
                  px: 1,
                  borderRadius: 999,
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 900,
                  color: isDarkMode ? "#ecfeff" : "#042f2e",
                  background: `linear-gradient(135deg, ${card.tone}, rgba(255,255,255,0.18))`,
                  boxShadow: `0 0 24px ${card.tone}44`,
                  fontSize: 11,
                }}
              >
                {card.badge}
              </Box>
            ) : null}
          </Stack>
        </Paper>
      ))}

      <Paper
        elevation={0}
        data-landing-companion-toolbelt="true"
        sx={{
          position: "absolute",
          zIndex: 5,
          left: { sm: 18, md: 36, lg: 58 },
          right: { sm: 18, md: 36, lg: 58 },
          bottom: { sm: 12, md: 20, lg: 28 },
          p: 1,
          borderRadius: 1,
          border: `1px solid ${scene.featureRailBorder}`,
          bgcolor: isDarkMode ? "rgba(2,6,23,0.66)" : "rgba(255,255,255,0.52)",
          color: scene.heroText,
          backdropFilter: GLASS_BLUR_18,
          boxShadow: isDarkMode
            ? "0 18px 60px rgba(0,0,0,0.34)"
            : "0 18px 54px rgba(14,165,233,0.16)",
          display: { sm: "none", lg: "grid" },
          gridTemplateColumns: LANDING_THREE_COLUMN_GRID,
          gap: 0.8,
          pointerEvents: "auto",
        }}
      >
        <Box
          sx={{
            gridColumn: "1 / -1",
            display: "grid",
            gridTemplateColumns: LANDING_THREE_COLUMN_GRID,
            gap: 0.8,
            mb: 0.2,
          }}
        >
          {workerSignals.map((signal) => {
            const Icon = signal.Icon;

            return (
              <Box
                key={signal.title}
                data-landing-ai-worker-signal="true"
                sx={{
                  minWidth: 0,
                  p: 1,
                  borderRadius: 1,
                  border: `1px solid ${scene.featureCardBorder}`,
                  bgcolor: isDarkMode ? LANDING_TEAL_TINT_10 : "rgba(236,253,245,0.72)",
                  transition: "transform 180ms ease, border-color 180ms ease, background-color 180ms ease",
                  "&:hover": {
                    transform: LANDING_HOVER_LIFT,
                    borderColor: scene.accentColor,
                    backgroundColor: isDarkMode ? "rgba(20,184,166,0.16)" : GLASS_WHITE_70,
                  },
                }}
              >
                <Stack direction="row" spacing={0.8} alignItems="flex-start" minWidth={0}>
                  <Box
                    sx={{
                      width: 28,
                      height: 28,
                      flex: "0 0 auto",
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      color: scene.featureIconColor,
                      backgroundColor: scene.featureIconBg,
                      boxShadow: scene.featureIconShadow,
                    }}
                  >
                    <Icon size={15} aria-hidden="true" />
                  </Box>
                  <Box minWidth={0}>
                    <Typography
                      sx={{
                        color: scene.featureText,
                        fontSize: 11,
                        fontWeight: 900,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {signal.title}
                    </Typography>
                    <Typography
                      sx={{
                        color: scene.featureMuted,
                        fontSize: 10,
                        lineHeight: 1.25,
                        display: WEBKIT_LINE_CLAMP_DISPLAY,
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {signal.body}
                    </Typography>
                  </Box>
                </Stack>
              </Box>
            );
          })}
        </Box>
        {companionToolBadges.map((tool, index) => {
          const Icon = tool.Icon;

          return (
            <Box
              key={tool.id}
              component={motion.div}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.22 + index * 0.04, duration: 0.24 }}
              sx={{
                minWidth: 0,
                p: 1,
                borderRadius: 1,
                border: `1px solid ${scene.featureCardBorder}`,
                bgcolor: isDarkMode ? "rgba(15,23,42,0.6)" : "rgba(255,255,255,0.56)",
                transition: "transform 180ms ease, border-color 180ms ease, background-color 180ms ease",
                "&:hover": {
                  transform: LANDING_HOVER_LIFT,
                  borderColor: tool.accent,
                  backgroundColor: isDarkMode ? "rgba(15,23,42,0.78)" : GLASS_WHITE_70,
                  boxShadow: `0 18px 44px ${tool.accent}24`,
                },
              }}
            >
              <Stack direction="row" spacing={0.8} alignItems="center" minWidth={0}>
                <Box
                  sx={{
                    width: 30,
                    height: 30,
                    flex: "0 0 auto",
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    color: tool.accent,
                    backgroundColor: scene.featureIconBg,
                    boxShadow: `0 0 24px ${tool.accent}33`,
                  }}
                >
                  <Icon size={16} aria-hidden="true" />
                </Box>
                <Box minWidth={0}>
                  <Typography
                    sx={{
                      fontSize: 12,
                      lineHeight: 1.2,
                      fontWeight: 900,
                      color: scene.featureText,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tool.title}
                  </Typography>
                  <Typography
                    sx={{
                      mt: 0.15,
                      fontSize: 10,
                      lineHeight: 1.25,
                      color: scene.featureMuted,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {tool.body}
                  </Typography>
                </Box>
              </Stack>
            </Box>
          );
        })}
      </Paper>
    </Box>
  );
};
