import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  CssBaseline,
  GlobalStyles,
  ThemeProvider,
  createTheme,
} from "@mui/material";
import {
  getClientStorageItem,
  setClientStorageItem,
} from "../lib/clientPersistence";
import {
  AppColorModeContext,
  type AppColorMode,
  type AppColorModeContextValue,
} from "./colorMode";

const STORAGE_KEY = "smart-nutrition.color-mode";
const NANO_PANEL_BACKGROUND =
  "linear-gradient(135deg, var(--sn-surface-elevated), var(--sn-surface-glass)), var(--sn-nano-grid)";
const BORDER_SOFT_VAR = "var(--sn-border-soft)";
const SHADOW_SOFT_VAR = "var(--sn-shadow-soft)";
const TEXT_PRIMARY_VAR = "var(--sn-text-primary)";
const DARK_MODE_BODY_SELECTOR = "body[data-sn-color-mode='dark']";

const visualTokens = {
  light: {
    pageGradient:
      "radial-gradient(circle at 8% 0%, rgba(34,197,94,0.18), transparent 30%), radial-gradient(circle at 92% 8%, rgba(20,184,166,0.16), transparent 34%), linear-gradient(180deg, #f8fbff 0%, #edfdf7 58%, #f7fbff 100%)",
    backgroundDefault: "#f8fbff",
    backgroundPaper: "rgba(255,255,255,0.84)",
    surfaceGlass: "rgba(255,255,255,0.78)",
    surfaceElevated: "rgba(255,255,255,0.92)",
    surfaceSoft: "rgba(240,253,250,0.74)",
    surfaceMuted: "rgba(226,232,240,0.64)",
    navSurface: "rgba(248, 250, 252, 0.78)",
    border: "rgba(15, 23, 42, 0.08)",
    borderStrong: "rgba(15,118,110,0.22)",
    shadow: "0 22px 80px rgba(15, 23, 42, 0.09)",
    shadowStrong: "0 28px 110px rgba(15, 118, 110, 0.18)",
    textPrimary: "#14213d",
    textSecondary: "#52627a",
    textSecondaryStrong: "#475569",
    accent: "#0f766e",
    accentSoft: "rgba(20,184,166,0.14)",
    primary: "#0f766e",
    primaryStrong: "#115e59",
    onPrimary: "#ffffff",
    brandGradient:
      "linear-gradient(135deg, #0f766e 0%, #14b8a6 48%, #65a30d 100%)",
    actionGradient:
      "linear-gradient(135deg, #0f766e 0%, #0d8072 48%, #4d7c0f 100%)",
    nanoGrid:
      "linear-gradient(rgba(20,184,166,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(20,184,166,0.045) 1px, transparent 1px)",
    nanoScanline:
      "linear-gradient(90deg, transparent, rgba(20,184,166,0.36), rgba(132,204,22,0.32), transparent)",
    glow: "0 0 42px rgba(132,204,22,0.22)",
    heroGradient:
      "radial-gradient(circle at 70% 34%, rgba(132,204,22,0.28), transparent 24%), radial-gradient(circle at 86% 4%, rgba(45,212,191,0.22), transparent 24%), linear-gradient(135deg, #07111f 0%, #0f172a 46%, #0f766e 100%)",
    companionHero:
      "radial-gradient(circle at 78% 26%, rgba(255,255,255,0.86), transparent 18%), radial-gradient(circle at 84% 66%, rgba(14,165,233,0.24), transparent 34%), radial-gradient(circle at 58% 56%, rgba(187,247,208,0.5), transparent 32%), linear-gradient(135deg, #fbfffe 0%, #effdfa 40%, #e9f7ff 100%)",
    companionOverlay:
      "linear-gradient(90deg, rgba(255,255,255,0.88) 0%, rgba(240,253,250,0.66) 46%, rgba(240,249,255,0.18) 100%)",
    portalRing:
      "radial-gradient(circle, transparent 42%, rgba(255,255,255,0.74) 43%, rgba(14,165,233,0.22) 50%, transparent 58%)",
    sceneLandscape:
      "linear-gradient(180deg, transparent 0%, rgba(224,242,254,0.44) 38%, rgba(240,253,250,0.78) 100%)",
  },
  dark: {
    pageGradient:
      "radial-gradient(circle at 8% 0%, rgba(20,184,166,0.16), transparent 28%), radial-gradient(circle at 94% 10%, rgba(132,204,22,0.12), transparent 34%), linear-gradient(180deg, #020617 0%, #08111f 58%, #0a1220 100%)",
    backgroundDefault: "#020617",
    backgroundPaper: "rgba(10, 18, 35, 0.8)",
    surfaceGlass: "rgba(10, 18, 35, 0.72)",
    surfaceElevated: "rgba(15, 23, 42, 0.9)",
    surfaceSoft: "rgba(20,184,166,0.1)",
    surfaceMuted: "rgba(15,23,42,0.62)",
    navSurface: "rgba(2, 6, 23, 0.78)",
    border: "rgba(148, 163, 184, 0.18)",
    borderStrong: "rgba(94,234,212,0.28)",
    shadow: "0 24px 90px rgba(0, 0, 0, 0.28)",
    shadowStrong: "0 28px 120px rgba(20, 184, 166, 0.16)",
    textPrimary: "#e5eef7",
    textSecondary: "#a7b5c8",
    textSecondaryStrong: "#cbd5e1",
    accent: "#5eead4",
    accentSoft: "rgba(94,234,212,0.12)",
    primary: "#5eead4",
    primaryStrong: "#14b8a6",
    onPrimary: "#022c22",
    brandGradient:
      "linear-gradient(135deg, #14b8a6 0%, #22d3ee 50%, #84cc16 100%)",
    actionGradient:
      "linear-gradient(135deg, #14b8a6 0%, #22d3ee 50%, #84cc16 100%)",
    nanoGrid:
      "linear-gradient(rgba(94,234,212,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(94,234,212,0.055) 1px, transparent 1px)",
    nanoScanline:
      "linear-gradient(90deg, transparent, rgba(94,234,212,0.46), rgba(132,204,22,0.34), transparent)",
    glow: "0 0 48px rgba(132,204,22,0.18)",
    heroGradient:
      "radial-gradient(circle at 72% 32%, rgba(132,204,22,0.24), transparent 24%), radial-gradient(circle at 88% 4%, rgba(45,212,191,0.18), transparent 24%), linear-gradient(135deg, #020617 0%, #07111f 48%, #0f2f2c 100%)",
    companionHero:
      "radial-gradient(circle at 74% 28%, rgba(163,230,53,0.24), transparent 26%), radial-gradient(circle at 88% 68%, rgba(20,184,166,0.18), transparent 32%), radial-gradient(circle at 62% 58%, rgba(15,118,110,0.2), transparent 34%), linear-gradient(135deg, #010409 0%, #03111f 42%, #061a16 100%)",
    companionOverlay:
      "linear-gradient(90deg, rgba(1,4,9,0.94) 0%, rgba(3,12,24,0.78) 42%, rgba(2,6,23,0.18) 100%)",
    portalRing:
      "radial-gradient(circle, transparent 46%, rgba(163,230,53,0.22) 47%, rgba(94,234,212,0.1) 52%, transparent 58%)",
    sceneLandscape:
      "linear-gradient(180deg, transparent 0%, rgba(5,46,22,0.3) 40%, rgba(2,6,23,0.88) 100%)",
  },
} as const;

type VisualTokens = (typeof visualTokens)[keyof typeof visualTokens];

const getVisualTokens = (mode: AppColorMode): VisualTokens => {
  switch (mode) {
    case "dark":
      return visualTokens.dark;
    case "light":
    default:
      return visualTokens.light;
  }
};

const getInitialMode = (): AppColorMode => {
  const storedMode = getClientStorageItem(STORAGE_KEY);

  if (storedMode === "light" || storedMode === "dark") {
    return storedMode;
  }

  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }

  return "light";
};

const buildTheme = (mode: AppColorMode) => {
  const tokens = getVisualTokens(mode);

  return createTheme({
    palette: {
      mode,
      primary: {
        main: tokens.primary,
        light: "#14b8a6",
        dark: "#115e59",
        contrastText: tokens.onPrimary,
      },
      secondary: {
        main: "#65a30d",
        light: "#84cc16",
        dark: "#4d7c0f",
        contrastText: "#ffffff",
      },
      background: {
        default: tokens.backgroundDefault,
        paper: tokens.backgroundPaper,
      },
      text: {
        primary: tokens.textPrimary,
        secondary: tokens.textSecondary,
      },
      divider: tokens.border,
    },
    shape: {
      borderRadius: 8,
    },
    typography: {
      fontFamily:
        '"Inter", "Segoe UI", Tahoma, Geneva, Verdana, sans-serif',
      h1: { fontWeight: 900, letterSpacing: 0 },
      h2: { fontWeight: 900, letterSpacing: 0 },
      h3: { fontWeight: 900, letterSpacing: 0 },
      h4: { fontWeight: 900, letterSpacing: 0 },
      h5: { fontWeight: 850, letterSpacing: 0 },
      h6: { fontWeight: 800, letterSpacing: 0 },
      button: {
        textTransform: "none",
        fontWeight: 800,
        letterSpacing: 0,
      },
    },
    components: {
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 999,
            minHeight: 44,
            position: "relative",
            overflow: "hidden",
            transition:
              "background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
            "&:hover": {
              transform: "translateY(-1px)",
            },
            "&:focus-visible": {
              outline: "2px solid var(--sn-accent)",
              outlineOffset: 2,
            },
          },
          containedPrimary: {
            background: tokens.actionGradient,
            boxShadow: tokens.glow,
            "&:hover": {
              background: tokens.actionGradient,
              boxShadow: tokens.shadowStrong,
            },
          },
          outlinedPrimary: {
            borderColor: tokens.borderStrong,
            backgroundColor: tokens.surfaceGlass,
            backdropFilter: "blur(16px)",
            "&:hover": {
              borderColor: tokens.accent,
              backgroundColor: tokens.accentSoft,
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            minWidth: 44,
            minHeight: 44,
            "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: 2 },
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: { root: { minHeight: 44 } },
      },
      MuiCard: {
        styleOverrides: {
          root: ({ theme }) => ({
            borderRadius: 8,
            border: `1px solid ${theme.palette.divider}`,
            boxShadow: "none",
          }),
        },
      },
      MuiChip: {
        styleOverrides: {
          clickable: {
            minHeight: 44,
            "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: 2 },
          },
          root: {
            fontWeight: 700,
            borderRadius: 999,
          },
        },
      },
      MuiInputBase: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundColor: tokens.surfaceGlass,
            transition:
              "border-color 160ms ease, box-shadow 160ms ease, background-color 160ms ease",
            "&.Mui-focused": {
              boxShadow: "0 0 0 3px rgba(20,184,166,0.14)",
            },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: ({ theme }) => ({
            backgroundImage: "none",
            borderColor: theme.palette.divider,
            backdropFilter: "blur(18px)",
          }),
        },
      },
      MuiTextField: {
        defaultProps: {
          variant: "outlined",
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            minHeight: 44,
            borderRadius: 8,
            textTransform: "none",
            fontWeight: 800,
            borderColor: tokens.border,
            "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: -3 },
            "&.Mui-selected": {
              color: tokens.primary,
              borderColor: tokens.borderStrong,
              backgroundColor: tokens.accentSoft,
              boxShadow: tokens.glow,
            },
          },
        },
      },
      MuiBottomNavigationAction: {
        styleOverrides: {
          root: {
            borderRadius: 999,
            minWidth: 0,
            "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: -3 },
            "& .MuiBottomNavigationAction-label": {
              letterSpacing: 0,
            },
          },
        },
      },
    },
  });
};

const buildGlobalStyles = (mode: AppColorMode) => {
  const tokens = getVisualTokens(mode);

  return (
    <GlobalStyles
      styles={{
        ":root": {
          "--sn-page-gradient": tokens.pageGradient,
          "--sn-hero-gradient": tokens.heroGradient,
          "--sn-bg-app": tokens.backgroundDefault,
          "--sn-surface-glass": tokens.surfaceGlass,
          "--sn-surface-elevated": tokens.surfaceElevated,
          "--sn-surface-soft": tokens.surfaceSoft,
          "--sn-surface-muted": tokens.surfaceMuted,
          "--sn-nav-surface": tokens.navSurface,
          "--sn-border-soft": tokens.border,
          "--sn-border-strong": tokens.borderStrong,
          "--sn-shadow-soft": tokens.shadow,
          "--sn-shadow-strong": tokens.shadowStrong,
          "--sn-text-primary": tokens.textPrimary,
          "--sn-text-secondary": tokens.textSecondary,
          "--sn-text-secondary-strong": tokens.textSecondaryStrong,
          "--sn-primary": tokens.primary,
          "--sn-primary-strong": tokens.primaryStrong,
          "--sn-on-primary": tokens.onPrimary,
          "--sn-brand-gradient": tokens.brandGradient,
          "--sn-action-gradient": tokens.actionGradient,
          "--sn-accent": tokens.accent,
          "--sn-accent-soft": tokens.accentSoft,
          "--sn-nano-grid": tokens.nanoGrid,
          "--sn-nano-scanline": tokens.nanoScanline,
          "--sn-glow": tokens.glow,
          "--sn-companion-hero": tokens.companionHero,
          "--sn-companion-overlay": tokens.companionOverlay,
          "--sn-portal-ring": tokens.portalRing,
          "--sn-scene-landscape": tokens.sceneLandscape,
          "--sn-on-companion": mode === "dark" ? "#ffffff" : "#102a43",
          "--sn-on-companion-muted":
            mode === "dark" ? "rgba(255,255,255,0.78)" : "rgba(15,23,42,0.68)",
        },
        body: {
          background: "var(--sn-page-gradient)",
          color: TEXT_PRIMARY_VAR,
        },
        "html, body, #root": {
          overscrollBehaviorX: "none",
        },
        "*": {
          scrollbarColor:
            mode === "dark"
              ? "rgba(94,234,212,0.36) rgba(15,23,42,0.28)"
              : "rgba(15,118,110,0.3) rgba(226,232,240,0.54)",
        },
        "*::-webkit-scrollbar": {
          width: 10,
          height: 10,
        },
        "*::-webkit-scrollbar-thumb": {
          borderRadius: 999,
          border: "3px solid transparent",
          backgroundClip: "content-box",
          backgroundColor:
            mode === "dark" ? "rgba(94,234,212,0.36)" : "rgba(15,118,110,0.3)",
        },
        "*::-webkit-scrollbar-track": {
          backgroundColor:
            mode === "dark" ? "rgba(15,23,42,0.28)" : "rgba(226,232,240,0.54)",
        },
        "::selection": {
          backgroundColor:
            mode === "dark"
              ? "rgba(94,234,212,0.28)"
              : "rgba(20,184,166,0.24)",
        },
        ".MuiPaper-root, .MuiCard-root": {
          borderColor: BORDER_SOFT_VAR,
          boxShadow: SHADOW_SOFT_VAR,
          backgroundImage: NANO_PANEL_BACKGROUND,
          backdropFilter: "blur(20px)",
        },
        ".MuiDivider-root": {
          borderColor: BORDER_SOFT_VAR,
        },
        ".MuiAlert-root": {
          borderRadius: 8,
          border: `1px solid ${BORDER_SOFT_VAR}`,
          boxShadow: SHADOW_SOFT_VAR,
        },
        ".MuiMenu-paper, .MuiPopover-paper, .MuiDialog-paper": {
          border: `1px solid ${BORDER_SOFT_VAR}`,
          backgroundImage: `${NANO_PANEL_BACKGROUND} !important`,
          boxShadow: "var(--sn-shadow-strong)",
        },
        ".sn-premium-panel": {
          position: "relative",
          overflow: "hidden",
          border: `1px solid ${BORDER_SOFT_VAR}`,
          background: NANO_PANEL_BACKGROUND,
          boxShadow: SHADOW_SOFT_VAR,
          backdropFilter: "blur(22px)",
        },
        ".sn-premium-panel::selection": {
          backgroundColor:
            mode === "dark"
              ? "rgba(94,234,212,0.32)"
              : "rgba(15,118,110,0.22)",
        },
        ".sn-page-transition .sn-premium-panel, .sn-page-transition [data-ai-living-card='true']":
          {
            transform: "translateZ(0)",
          },
        "[data-ai-space-shell='true']": {
          isolation: "isolate",
        },
        ".sn-companion-panel": {
          color: "var(--sn-on-companion)",
          background: "var(--sn-companion-hero)",
          boxShadow: "var(--sn-shadow-strong)",
        },
        ".sn-companion-panel::before": {
          content: '""',
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background: "var(--sn-companion-overlay)",
          opacity: 0.92,
        },
        ".sn-companion-panel::after": {
          content: '""',
          position: "absolute",
          width: "min(46vw, 520px)",
          aspectRatio: "1 / 1",
          right: "-8%",
          top: "-34%",
          borderRadius: "50%",
          pointerEvents: "none",
          background: "var(--sn-portal-ring)",
          filter:
            mode === "dark"
              ? "drop-shadow(0 0 42px rgba(163,230,53,0.18))"
              : "drop-shadow(0 0 58px rgba(14,165,233,0.2))",
          opacity: mode === "dark" ? 0.88 : 0.78,
        },
        "body[data-sn-color-mode='light'] .MuiPaper-root, body[data-sn-color-mode='light'] .MuiCard-root":
          {
            backgroundColor: "var(--sn-surface-glass)",
            backgroundImage: NANO_PANEL_BACKGROUND,
          },
        [DARK_MODE_BODY_SELECTOR]: {
          background: "var(--sn-page-gradient)",
          color: TEXT_PRIMARY_VAR,
          colorScheme: "dark",
        },
        [`${DARK_MODE_BODY_SELECTOR} .MuiPaper-root, ${DARK_MODE_BODY_SELECTOR} .MuiCard-root`]:
          {
            backgroundColor: "var(--sn-surface-glass) !important",
            backgroundImage: `${NANO_PANEL_BACKGROUND} !important`,
            borderColor: `${BORDER_SOFT_VAR} !important`,
            color: TEXT_PRIMARY_VAR,
          },
        [`${DARK_MODE_BODY_SELECTOR} .MuiTypography-colorTextSecondary`]: {
          color: "var(--sn-text-secondary) !important",
        },
        [`${DARK_MODE_BODY_SELECTOR} .MuiOutlinedInput-root`]: {
          backgroundColor: "rgba(2, 6, 23, 0.46)",
        },
        [`${DARK_MODE_BODY_SELECTOR} .MuiOutlinedInput-notchedOutline`]: {
          borderColor: "rgba(148, 163, 184, 0.28)",
        },
        [`${DARK_MODE_BODY_SELECTOR} .MuiBottomNavigation-root`]: {
          color: "#e5eef7",
        },
        [`${DARK_MODE_BODY_SELECTOR} .MuiBottomNavigationAction-root`]: {
          color: "#a7b5c8",
        },
        [`${DARK_MODE_BODY_SELECTOR} .MuiBottomNavigationAction-root.Mui-selected`]:
          {
            color: "#5eead4",
          },
      }}
    />
  );
};

export const AppThemeProvider = ({ children }: { children: ReactNode }) => {
  const [mode, setModeState] = useState<AppColorMode>(getInitialMode);

  const colorMode = useMemo<AppColorModeContextValue>(
    () => ({
      mode,
      isDarkMode: mode === "dark",
      setMode: (nextMode) => {
        setModeState(nextMode);
        setClientStorageItem(STORAGE_KEY, nextMode);
      },
      toggleMode: () => {
        const nextMode = mode === "dark" ? "light" : "dark";
        setModeState(nextMode);
        setClientStorageItem(STORAGE_KEY, nextMode);
      },
    }),
    [mode]
  );
  const theme = useMemo(() => buildTheme(mode), [mode]);
  const globalStyles = useMemo(() => buildGlobalStyles(mode), [mode]);

  useEffect(() => {
    document.body.dataset.snColorMode = mode;
  }, [mode]);

  return (
    <AppColorModeContext.Provider value={colorMode}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {globalStyles}
        {children}
      </ThemeProvider>
    </AppColorModeContext.Provider>
  );
};
