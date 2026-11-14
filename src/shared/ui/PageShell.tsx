import type { ReactNode } from "react";
import { Box, Stack, Typography } from "@mui/material";

interface PageShellProps {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  assistantHint?: ReactNode;
  children: ReactNode;
  maxWidth?: number | string;
  compact?: boolean;
  workspace?: boolean;
}

const PAGE_SHELL_GRID_BACKGROUND =
  "linear-gradient(rgba(45,212,191,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(45,212,191,0.035) 1px, transparent 1px)";
const PAGE_SHELL_SIGNAL_DOT =
  "radial-gradient(circle, rgba(94,234,212,0.92), rgba(94,234,212,0.24) 48%, transparent 70%)";
const PAGE_SHELL_ROUTE_LINE =
  "var(--sn-nano-scanline)";

export const PageShell = ({
  title,
  subtitle,
  action,
  assistantHint,
  children,
  maxWidth = 1120,
  compact = false,
  workspace = false,
}: PageShellProps) => {
  if (workspace) {
    return (
      <Box data-workspace-page="true" sx={{ width: "100%", maxWidth, mx: "auto", minWidth: 0 }}>
        <Stack spacing={2}>
          <Stack data-workspace-header="true" direction={{ xs: "column", sm: "row" }} spacing={1.5}
            alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between"
            sx={{ minWidth: 0, py: 0.5, borderBottom: "1px solid var(--sn-border-soft)", pb: 1.5 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography component="h1" sx={{ fontSize: 24, fontWeight: 800, lineHeight: 1.2, overflowWrap: "anywhere" }}>{title}</Typography>
              {subtitle ? <Typography color="text.secondary" variant="body2" sx={{ mt: 0.5, overflowWrap: "anywhere" }}>{subtitle}</Typography> : null}
            </Box>
            {action ? <Box sx={{ flexShrink: 0 }}>{action}</Box> : null}
          </Stack>
          {children}
        </Stack>
      </Box>
    );
  }
  return (
  <Box
    data-ai-space-shell="true"
    data-nano-page-shell="true"
    data-ai-master-page-grid="true"
    data-ai-page-route-space="true"
    sx={{
      width: "100%",
      maxWidth,
      mx: "auto",
      px: { xs: compact ? 0 : 0.5, sm: compact ? 0 : 1, md: 0 },
      // `clip` contains decorative overflow without creating a scrollport, so
      // sticky in-page navigation (SectionTabs stickyOnMobile) keeps working.
      overflowX: "clip",
      position: "relative",
      "&::before": {
        content: '""',
        position: "absolute",
        inset: { xs: "-18px -10px auto -10px", md: "-28px -42px auto -42px" },
        height: { xs: 260, md: 360 },
        pointerEvents: "none",
        backgroundImage: PAGE_SHELL_GRID_BACKGROUND,
        backgroundSize: "32px 32px",
        opacity: 0.46,
        maskImage:
          "radial-gradient(circle at 50% 0%, rgba(0,0,0,0.82), transparent 72%)",
      },
      "&::after": {
        content: '""',
        position: "absolute",
        left: { xs: 18, md: 44 },
        right: { xs: 18, md: 44 },
        top: { xs: 90, md: 112 },
        height: 1,
        pointerEvents: "none",
        background: PAGE_SHELL_ROUTE_LINE,
        opacity: 0.58,
      },
    }}
  >
    <Stack
      spacing={compact ? { xs: 1.25, md: 2 } : { xs: 1.25, md: 2.75 }}
      sx={{ position: "relative", zIndex: 1 }}
    >
      <Box
        className="sn-premium-panel sn-page-hero"
        data-ai-space-page-hero="true"
        data-ai-shared-element-transition="page-hero"
        sx={{
          position: "relative",
          overflow: "hidden",
          p: compact ? { xs: 1.15, md: 2 } : { xs: 1.25, sm: 1.7, md: 2.6 },
          borderRadius: 1,
          border: "1px solid var(--sn-border-soft)",
          boxShadow: "var(--sn-shadow-soft)",
          "&::after": {
            content: '""',
            position: "absolute",
            width: { xs: 150, md: 360 },
            height: { xs: 150, md: 360 },
            right: { xs: -72, md: -84 },
            top: { xs: -86, md: -164 },
            borderRadius: "50%",
            pointerEvents: "none",
            background: "var(--sn-portal-ring)",
            opacity: 0.66,
          },
          "&::before": {
            content: '""',
            position: "absolute",
            left: { xs: "18%", md: "48%" },
            right: { xs: "-18%", md: "-4%" },
            bottom: -1,
            height: { xs: 44, md: 118 },
            pointerEvents: "none",
            background: "var(--sn-scene-landscape)",
            opacity: 0.7,
          },
          "& > [data-nano-hero-scanline='true']": {
            position: "absolute",
            left: { xs: 12, md: 18 },
            right: { xs: 12, md: 18 },
            top: 0,
            height: 2,
            borderRadius: 999,
            background: PAGE_SHELL_ROUTE_LINE,
            opacity: 0.82,
          },
          "[data-ai-page-signal-dot='true']": {
            position: "absolute",
            width: 9,
            height: 9,
            borderRadius: "50%",
            background: PAGE_SHELL_SIGNAL_DOT,
            boxShadow: "0 0 24px rgba(94,234,212,0.42)",
            pointerEvents: "none",
          },
        }}
      >
        <Box aria-hidden data-nano-hero-scanline="true" />
        <Box
          aria-hidden
          data-ai-page-signal-dot="true"
          sx={{ right: { xs: 42, md: 116 }, top: { xs: 30, md: 42 } }}
        />
        <Box
          aria-hidden
          data-ai-page-signal-dot="true"
          sx={{ right: { xs: 88, md: 252 }, bottom: { xs: 24, md: 34 }, opacity: 0.62 }}
        />
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={{ xs: 0.85, md: 2 }}
          alignItems={{ xs: "stretch", md: "flex-start" }}
          justifyContent="space-between"
          sx={{ position: "relative", zIndex: 1 }}
        >
          <Stack spacing={0.65} sx={{ minWidth: 0 }}>
            <Typography
              component="h1"
              variant="h4"
              sx={{
                fontWeight: 900,
                fontSize: { xs: compact ? 24 : 26, sm: 30, md: compact ? 34 : 40 },
                lineHeight: { xs: 1.08, md: 1.05 },
                overflowWrap: "anywhere",
              }}
            >
              {title}
            </Typography>
            {subtitle ? (
              <Typography
                color="text.secondary"
                sx={{
                  maxWidth: 760,
                  lineHeight: { xs: 1.42, md: 1.65 },
                  overflowWrap: "anywhere",
                  display: { xs: "-webkit-box", sm: "block" },
                  WebkitLineClamp: { xs: 2, sm: "unset" },
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {subtitle}
              </Typography>
            ) : null}
            {assistantHint ? <Box sx={{ pt: 0.25 }}>{assistantHint}</Box> : null}
          </Stack>
          {action ? (
            <Box sx={{ flexShrink: 0, alignSelf: { xs: "stretch", md: "center" } }}>
              {action}
            </Box>
          ) : null}
        </Stack>
      </Box>

      {children}
    </Stack>
  </Box>
  );
};
