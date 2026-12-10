import { useId, useState, type ReactNode } from "react";
import {
  Box,
  ButtonBase,
  Collapse,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { ChevronDown, type LucideIcon } from "lucide-react";
import type { AssistantCompanionKind } from "@domain/profile/types";
import { AssistantAvatar } from "../components/AssistantAvatar";
import { useAppColorMode } from "../theme/colorMode";
import { useLanguage } from "../language";

const FOCUS_OUTLINE = "2px solid var(--sn-accent)";

export type AIMasterBlueprintPattern = {
  key: string;
  label: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  onClick: () => void;
};

type AIMasterBlueprintPanelProps = {
  eyebrow: ReactNode;
  title: ReactNode;
  description: ReactNode;
  patterns: AIMasterBlueprintPattern[];
  assistantName?: string;
  assistantVariant?: AssistantCompanionKind;
};

const actionHubToggleCopy = {
  uk: { expand: "Показати більше дій", collapse: "Згорнути дії" },
  pl: { expand: "Pokaż więcej działań", collapse: "Zwiń działania" },
  en: { expand: "Show more actions", collapse: "Collapse actions" },
} as const;

const getActionHubToggleCopy = (language: string) => {
  switch (language) {
    case "pl":
      return actionHubToggleCopy.pl;
    case "en":
      return actionHubToggleCopy.en;
    case "uk":
    default:
      return actionHubToggleCopy.uk;
  }
};

const VISIBLE_ACTION_COUNT = 4;

export const AIMasterBlueprintPanel = ({
  eyebrow,
  title,
  description,
  patterns,
  assistantName = "SN",
  assistantVariant = "robot",
}: AIMasterBlueprintPanelProps) => {
  const { isDarkMode } = useAppColorMode();
  const { appLanguage } = useLanguage();
  const [isExpanded, setIsExpanded] = useState(false);
  const actionRegionId = useId();
  const toggleCopy = getActionHubToggleCopy(appLanguage);
  const visiblePatterns = patterns.slice(0, VISIBLE_ACTION_COUNT);
  const hiddenPatterns = patterns.slice(VISIBLE_ACTION_COUNT);
  const hasHiddenActions = hiddenPatterns.length > 0;
  const textColor = isDarkMode ? "#e5e7eb" : "#0f172a";
  const mutedColor = "var(--sn-text-secondary-strong)";
  const panelBackground = isDarkMode
    ? "linear-gradient(135deg, rgba(2,6,23,0.82), rgba(6,26,23,0.76))"
    : "linear-gradient(135deg, rgba(255,255,255,0.9), rgba(236,253,245,0.72))";
  const actionBackground = isDarkMode ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.72)";

  const renderAction = (pattern: AIMasterBlueprintPattern, index: number) => {
    const Icon = pattern.icon;

    return (
      <ButtonBase
        key={pattern.key}
        type="button"
        onClick={pattern.onClick}
        data-ai-action-hub-action={pattern.key}
        sx={{
          flex: { xs: "0 0 128px", sm: "initial" },
          scrollSnapAlign: { xs: "start", md: "unset" },
          minWidth: 0,
          minHeight: { xs: 46, sm: 74 },
          p: { xs: 0.7, sm: 1.2 },
          borderRadius: 1,
          border: `1px solid ${pattern.accent}38`,
          color: textColor,
          background: actionBackground,
          textAlign: "left",
          alignItems: "stretch",
          justifyContent: "flex-start",
          overflow: "hidden",
          transition: "border-color 160ms ease, transform 160ms ease, box-shadow 160ms ease",
          "&:hover": {
            borderColor: pattern.accent,
            transform: "translateY(-1px)",
            boxShadow: `0 14px 34px ${pattern.accent}20`,
          },
          "&:focus-visible": {
            outline: FOCUS_OUTLINE,
            outlineOffset: -3,
          },
        }}
      >
        <Stack spacing={{ xs: 0, sm: 0.65 }} sx={{ width: "100%", minWidth: 0 }}>
          <Stack direction="row" spacing={{ xs: 0.55, sm: 0.75 }} alignItems="center">
            <Box
              sx={{
                width: { xs: 24, sm: 30 },
                height: { xs: 24, sm: 30 },
                borderRadius: 1,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                color: "#020617",
                background: `linear-gradient(135deg, ${pattern.accent}, rgba(255,255,255,0.9))`,
                boxShadow: `0 0 22px ${pattern.accent}35`,
              }}
            >
              <Icon size={16} aria-hidden="true" />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="span"
                sx={{
                  display: "block",
                  fontSize: { xs: 12, sm: 14 },
                  fontWeight: 950,
                  lineHeight: 1.15,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {pattern.label}
              </Typography>
              <Typography
                component="span"
                sx={{
                  display: { xs: "none", sm: "block" },
                  color: mutedColor,
                  fontSize: 11,
                  fontWeight: 800,
                  lineHeight: 1.1,
                }}
              >
                {String(index + 1).padStart(2, "0")}
              </Typography>
            </Box>
          </Stack>
          <Typography
            component="span"
            sx={{
              color: mutedColor,
              fontSize: 12,
              lineHeight: 1.3,
              display: { xs: "none", sm: "-webkit-box" },
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {pattern.description}
          </Typography>
        </Stack>
      </ButtonBase>
    );
  };

  return (
    <Paper
      elevation={0}
      data-ai-action-hub-panel="true"
      className="sn-companion-panel"
      sx={{
        position: "relative",
        isolation: "isolate",
        p: { xs: 0.85, sm: 1.4, md: 1.8 },
        borderRadius: 1,
        border: "1px solid rgba(45,212,191,0.22)",
        color: textColor,
        background: panelBackground,
        boxShadow: isDarkMode
          ? "0 22px 70px rgba(2,6,23,0.34)"
          : "0 20px 58px rgba(15,118,110,0.12)",
        overflow: "hidden",
      }}
    >
      <Stack data-ai-action-hub-content="true" spacing={{ xs: 1, sm: 1.25 }} sx={{ position: "relative", zIndex: 1 }}>
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          justifyContent="space-between"
        >
          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            <Box
              sx={{
                width: { xs: 38, sm: 58 },
                height: { xs: 38, sm: 58 },
                flexShrink: 0,
                display: "grid",
                placeItems: "center",
                borderRadius: "50%",
                background:
                  "radial-gradient(circle, rgba(34,211,238,0.2), rgba(34,197,94,0.1) 56%, transparent 72%)",
              }}
            >
              <AssistantAvatar
                name={assistantName}
                size={34}
                variant={assistantVariant}
                mood="coach"
                active
              />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{
                  color: "var(--sn-accent)",
                  fontWeight: 900,
                  textTransform: "uppercase",
                  display: "block",
                }}
              >
                {eyebrow}
              </Typography>
              <Typography
                component="h2"
                sx={{
                  fontSize: { xs: 16, sm: 22 },
                  fontWeight: 950,
                  lineHeight: 1.05,
                  overflowWrap: "anywhere",
                }}
              >
                {title}
              </Typography>
            </Box>
          </Stack>
          {hasHiddenActions ? (
            <Tooltip title={isExpanded ? toggleCopy.collapse : toggleCopy.expand}>
            <ButtonBase
              type="button"
              aria-label={isExpanded ? toggleCopy.collapse : toggleCopy.expand}
              aria-expanded={isExpanded}
              aria-controls={actionRegionId}
              onClick={() => setIsExpanded((previous) => !previous)}
              data-ai-action-hub-toggle="true"
              sx={{
                display: { xs: "none", sm: "inline-flex" },
                width: 44,
                height: 44,
                borderRadius: 1,
                border: "1px solid rgba(34,211,238,0.28)",
                color: textColor,
                flexShrink: 0,
                background: isDarkMode ? "rgba(34,211,238,0.12)" : "rgba(34,211,238,0.16)",
                "&:focus-visible": {
                  outline: FOCUS_OUTLINE,
                  outlineOffset: 2,
                },
              }}
            >
              <ChevronDown
                size={18}
                aria-hidden="true"
                style={{
                  transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                  transition: "transform 160ms ease",
                }}
              />
            </ButtonBase>
            </Tooltip>
          ) : null}
        </Stack>

        <Typography
          sx={{
            color: mutedColor,
            fontWeight: 650,
            lineHeight: { xs: 1.25, sm: 1.45 },
            fontSize: { xs: 12.5, sm: 14 },
            display: { xs: "-webkit-box", sm: "block" },
            WebkitLineClamp: { xs: 1, sm: "unset" },
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {description}
        </Typography>

        <Box
          data-ai-action-hub-actions="true"
          data-ai-action-hub-mobile-rail="true"
          sx={{
            display: { xs: "flex", md: "grid" },
            gridTemplateColumns: {
              md: "repeat(4, minmax(0, 1fr))",
            },
            overflowX: { xs: "auto", md: "visible" },
            scrollSnapType: { xs: "x proximity", md: "none" },
            WebkitOverflowScrolling: "touch",
            pb: { xs: 0.15, md: 0 },
            gap: 0.85,
          }}
        >
          {visiblePatterns.map(renderAction)}
        </Box>

        {hasHiddenActions ? (
          <Collapse in={isExpanded} timeout={180}>
            <Box
              id={actionRegionId}
              data-ai-action-hub-extra-actions="true"
              sx={{
                display: { xs: "flex", md: "grid" },
                gridTemplateColumns: {
                  md: "repeat(3, minmax(0, 1fr))",
                },
                overflowX: { xs: "auto", md: "visible" },
                scrollSnapType: { xs: "x proximity", md: "none" },
                WebkitOverflowScrolling: "touch",
                gap: 0.85,
                pt: 0.85,
              }}
            >
              {hiddenPatterns.map((pattern, index) =>
                renderAction(pattern, index + VISIBLE_ACTION_COUNT)
              )}
            </Box>
          </Collapse>
        ) : null}

        {hasHiddenActions ? (
          <ButtonBase
            type="button"
            aria-expanded={isExpanded}
            aria-controls={actionRegionId}
            onClick={() => setIsExpanded((previous) => !previous)}
            data-ai-action-hub-mobile-toggle="true"
            sx={{
              display: { xs: "flex", sm: "none" },
              justifyContent: "center",
              gap: 0.5,
              py: 0.65,
              minHeight: 44,
              borderRadius: 1,
              border: "1px solid rgba(34,211,238,0.22)",
              color: textColor,
              fontSize: 13,
              fontWeight: 900,
              "&:focus-visible": { outline: FOCUS_OUTLINE, outlineOffset: 2 },
            }}
          >
            {isExpanded ? toggleCopy.collapse : toggleCopy.expand}
            <ChevronDown
              size={16}
              aria-hidden="true"
              style={{
                transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 160ms ease",
              }}
            />
          </ButtonBase>
        ) : null}
      </Stack>
    </Paper>
  );
};
