import { useLanguage } from "../shared/language";
import { useAppColorMode } from "../shared/theme/colorMode";
import { getLandingCopy } from "./landing/landingCopy";
import { getLandingScene } from "./landing/landingScene";
import { Stack, Box } from "@mui/material";
import { Hero } from "./landing/LandingHero";
import { CompanionCapabilitySlider } from "./landing/CompanionCapabilitySlider";
import { AIDiscoveryAccordion } from "./landing/AIDiscoveryAccordion";
import { EcosystemGrid, QuickFoodPanel, AnalyticsPanel, MobileCommunityPanel } from "./landing/LandingExtendedSections";
import { FinalCta } from "./landing/FinalCta";

const LandingPage = () => {
  const { appLanguage } = useLanguage();
  const { isDarkMode } = useAppColorMode();
  const copy = getLandingCopy(appLanguage);
  const scene = getLandingScene(isDarkMode);

  return (
    <Stack
      spacing={{ xs: 2.2, md: 5 }}
      sx={{
        background: scene.pageBackground,
        color: scene.heroText,
        transition: "background 240ms ease, color 240ms ease",
        "@keyframes landingCompanionOrbit": {
          "0%": { rotate: "0deg" },
          "100%": { rotate: "360deg" },
        },
        "@keyframes landingCompanionSignal": {
          "0%, 100%": { opacity: 0.58, scale: 0.82 },
          "45%": { opacity: 1, scale: 1.18 },
        },
      }}
    >
      <Hero copy={copy} language={appLanguage} isDarkMode={isDarkMode} />
      <CompanionCapabilitySlider copy={copy} isDarkMode={isDarkMode} />
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <AIDiscoveryAccordion copy={copy} isDarkMode={isDarkMode} />
      </Box>
      <Stack
        spacing={{ xs: 2, md: 4 }}
        sx={{
          width: "100%",
          maxWidth: 1440,
          mx: "auto",
          px: { xs: 2, sm: 3, md: 5 },
          pb: { xs: 2.5, md: 5 },
        }}
      >
        <EcosystemGrid copy={copy} />
        <QuickFoodPanel copy={copy} />
        <AnalyticsPanel copy={copy} isDarkMode={isDarkMode} />
        <MobileCommunityPanel copy={copy} isDarkMode={isDarkMode} />
        <FinalCta copy={copy} />
      </Stack>
    </Stack>
  );
};

export default LandingPage;
