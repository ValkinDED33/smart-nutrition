import { Camera, Droplets, Utensils, Bot, HeartPulse, Bell, Sparkles, MessageSquareText, ScanBarcode, ShieldCheck } from "lucide-react";

const GLASS_WHITE_08 = "rgba(255,255,255,0.08)";

const GLASS_WHITE_14 = "rgba(255,255,255,0.14)";

export const GLASS_WHITE_70 = "rgba(255,255,255,0.7)";

export const GLASS_WHITE_72 = "rgba(255,255,255,0.72)";

export const GLASS_BLUR_14 = "blur(14px)";

export const GLASS_BLUR_18 = "blur(18px)";

export const STRONG_SHADOW = "var(--sn-shadow-strong)";

export const START_ALIGN = "flex-start";

export const TWO_COLUMN_GRID = "repeat(2, minmax(0, 1fr))";

export const LANDING_HOVER_LIFT = "translateY(-2px)";

export const WEBKIT_LINE_CLAMP_DISPLAY = "-webkit-box";

export const LANDING_THREE_COLUMN_GRID = "repeat(3, minmax(0, 1fr))";

export const LANDING_TEAL_TINT_10 = "rgba(20,184,166,0.1)";

export const getLandingScene = (isDarkMode: boolean) => ({
  pageBackground: isDarkMode
    ? "radial-gradient(circle at 10% 0%, rgba(20,184,166,0.16), transparent 28%), radial-gradient(circle at 90% 8%, rgba(163,230,53,0.1), transparent 32%), linear-gradient(180deg, #020617 0%, #050b18 48%, #07110f 100%)"
    : "radial-gradient(circle at 12% 0%, rgba(34,197,94,0.16), transparent 28%), radial-gradient(circle at 88% 12%, rgba(14,165,233,0.16), transparent 30%), linear-gradient(180deg, #f8fffb 0%, #effdfa 44%, #f8fbff 100%)",
  heroBackground: isDarkMode
    ? "radial-gradient(circle at 78% 20%, rgba(226,232,240,0.18), transparent 16%), radial-gradient(circle at 78% 44%, rgba(163,230,53,0.34), transparent 25%), radial-gradient(circle at 90% 70%, rgba(20,184,166,0.22), transparent 30%), radial-gradient(circle at 62% 74%, rgba(34,197,94,0.22), transparent 28%), linear-gradient(135deg, #010409 0%, #03101b 42%, #061712 100%)"
    : "radial-gradient(circle at 76% 18%, rgba(255,255,255,0.98), transparent 20%), radial-gradient(circle at 78% 42%, rgba(125,211,252,0.48), transparent 28%), radial-gradient(circle at 88% 74%, rgba(20,184,166,0.26), transparent 32%), radial-gradient(circle at 62% 76%, rgba(187,247,208,0.52), transparent 28%), linear-gradient(135deg, #fbfffe 0%, #effdfa 34%, #e6f7ff 100%)",
  heroOverlay: isDarkMode
    ? "linear-gradient(90deg, rgba(1,4,9,0.98) 0%, rgba(3,12,24,0.82) 39%, rgba(2,6,23,0.12) 100%), linear-gradient(180deg, rgba(2,6,23,0.72) 0%, rgba(3,14,23,0.24) 52%, rgba(20,184,166,0.16) 100%)"
    : "linear-gradient(90deg, rgba(255,255,255,0.88) 0%, rgba(240,253,250,0.58) 38%, rgba(240,249,255,0.04) 100%), linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(236,254,255,0.04) 52%, rgba(20,184,166,0.1) 100%)",
  heroText: isDarkMode ? "#ffffff" : "#102a43",
  mutedText: "var(--sn-text-secondary-strong)",
  titleShadow: isDarkMode
    ? "0 18px 80px rgba(0,0,0,0.28)"
    : "0 22px 80px rgba(15,118,110,0.12)",
  accentColor: isDarkMode ? "#a3e635" : "#0f766e",
  accentShadow: isDarkMode
    ? "0 0 34px rgba(163,230,53,0.36)"
    : "0 0 32px rgba(20,184,166,0.2)",
  typingColor: isDarkMode ? "#d9f99d" : "#0f766e",
  eyebrowBg: isDarkMode ? "rgba(20,184,166,0.18)" : "rgba(15,118,110,0.1)",
  eyebrowColor: isDarkMode ? "#ccfbf1" : "#0f766e",
  eyebrowBorder: isDarkMode
    ? "rgba(94,234,212,0.28)"
    : "rgba(20,184,166,0.22)",
  gridOpacity: isDarkMode ? 0.24 : 0.18,
  gridLines: isDarkMode
    ? "radial-gradient(circle at center, rgba(255,255,255,0.26) 0 1px, transparent 1.8px)"
    : "radial-gradient(circle at center, rgba(14,165,233,0.18) 0 1px, transparent 1.8px)",
  proofBorder: isDarkMode ? "rgba(255,255,255,0.24)" : "rgba(15,118,110,0.18)",
  proofColor: isDarkMode ? "rgba(255,255,255,0.88)" : "rgba(15,23,42,0.76)",
  proofBg: isDarkMode ? GLASS_WHITE_08 : "rgba(255,255,255,0.56)",
  mobilePanelBg: isDarkMode ? GLASS_WHITE_08 : GLASS_WHITE_70,
  mobilePanelBorder: isDarkMode
    ? GLASS_WHITE_14
    : "rgba(20,184,166,0.16)",
  secondaryButtonColor: isDarkMode ? "#ffffff" : "#0f766e",
  secondaryButtonBorder: isDarkMode
    ? "rgba(255,255,255,0.32)"
    : "rgba(15,118,110,0.24)",
  secondaryButtonBg: isDarkMode ? GLASS_WHITE_08 : GLASS_WHITE_72,
  sceneBorder: isDarkMode ? "rgba(94,234,212,0.18)" : "rgba(20,184,166,0.18)",
  sceneCardMuted: isDarkMode ? "rgba(226,232,240,0.74)" : "#475569",
  featureRailBorder: isDarkMode ? GLASS_WHITE_14 : "rgba(15,118,110,0.16)",
  featureCardBorder: isDarkMode ? "rgba(255,255,255,0.12)" : "rgba(15,118,110,0.12)",
  featureIconBg: isDarkMode ? "rgba(163,230,53,0.1)" : LANDING_TEAL_TINT_10,
  featureIconColor: isDarkMode ? "#a3e635" : "#0f766e",
  featureIconShadow: isDarkMode
    ? "0 0 28px rgba(163,230,53,0.14)"
    : "0 0 28px rgba(20,184,166,0.12)",
  featureText: isDarkMode ? "#ffffff" : "#102a43",
  featureMuted: "var(--sn-text-secondary-strong)",
  phoneCardBg: isDarkMode ? "rgba(15,23,42,0.82)" : "#ffffff",
  phoneCardBorder: isDarkMode ? "rgba(148,163,184,0.22)" : "rgba(15,23,42,0.08)",
});

export const iconButtonSx = {
  minWidth: 44,
  width: 44,
  height: 44,
  px: 0,
  borderRadius: "50%",
  borderColor: "rgba(15,23,42,0.12)",
} as const;

export const getFeatureRailIcon = (index: number) => {
  switch (index) {
    case 0:
      return Camera;
    case 1:
      return Droplets;
    case 2:
      return Utensils;
    case 3:
      return Bot;
    case 4:
      return HeartPulse;
    case 5:
      return Bell;
    default:
      return Sparkles;
  }
};

export const getAssistantToolIcon = (index: number) => {
  switch (index) {
    case 0:
      return MessageSquareText;
    case 1:
      return ScanBarcode;
    case 2:
      return Bell;
    case 3:
      return HeartPulse;
    case 4:
      return ShieldCheck;
    case 5:
      return Bot;
    default:
      return Sparkles;
  }
};

export const landingSectionTitleSx = {
  fontWeight: 900,
  fontSize: { xs: 26, md: 34 },
  letterSpacing: 0,
} as const;
