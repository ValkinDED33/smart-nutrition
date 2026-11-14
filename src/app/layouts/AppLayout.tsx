import { lazy, Suspense, useEffect, useState } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { LogOut, Moon, Sun, X } from "lucide-react";
import {
  AppBar,
  Avatar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  ButtonBase,
  Container,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  IconButton,
  Paper,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  resetAppState,
  type AppDispatch,
  type RootState,
} from "../../app/store";
import { logout as logoutSession } from "@shared/api/auth";
import { useLanguage } from "@shared/language";
import BackendOfflineBanner from "@shared/components/BackendOfflineBanner";
import PwaUpdateBanner from "@shared/components/PwaUpdateBanner";
import SyncStatusChip from "@widgets/SyncStatusChip";
import SyncFeedbackAlert from "@widgets/SyncFeedbackAlert";
import HabitReminderAgent from "@widgets/HabitReminderAgent";
import { LanguageMenuButton } from "@shared/components/LanguageMenuButton";
import { createAssistantScreenContext } from "@features/assistant/assistantScreen";
import {
  resolveAssistantContext,
  serializeAssistantDuties,
} from "@features/assistant/assistantContext";
import { clearSyncOutbox } from "@shared/lib/syncOutbox";
import ProfileLanguageAgent from "@widgets/ProfileLanguageAgent";
import { shouldHideAssistantLayer } from "@widgets/globalAssistantLayerModel";
import { setProfileLanguage } from "@features/profile/model/store";
import { getProfileCloudActionCopy } from "@features/profile/profileCloudActionCopy";
import { useProfileCloudAction } from "@features/profile/useProfileCloudAction";
import { useAppColorMode } from "@shared/theme/colorMode";
import type { AppLanguage } from "@shared/types/i18n";
import { trackRuntimeEvent } from "@integration/runtime/analyticsEvent";
import {
  hasWomenHealthContext,
  isWomenHealthVisibleForGender,
} from "@domain/profile/womenHealth";
import {
  desktopNavigationItems,
  getVisibleNavigationItems,
  mobileNavigationItems,
  mobileMoreNavigationItems,
  getActiveMobileNavigation,
} from "@app/navigation/appNavigation";

const GlobalAssistantLayer = lazy(() => import("@widgets/GlobalAssistantLayer"));

const LANDING_AI_HREF = "/#ai-overview";
const LANDING_NUTRITION_HREF = "/#nutrition";
const LANDING_REMINDERS_HREF = "/#reminders";
const LANDING_COMMUNITY_HREF = "/#community";
const LANDING_FEATURES_HREF = "/#features";
const LANDING_ABOUT_HREF = "/#about";
const NAV_BACKDROP_FILTER = "blur(18px)";
const NAV_SURFACE_BACKGROUND = "var(--sn-nav-surface)";
const NAV_SOFT_BORDER = "1px solid var(--sn-border-soft)";
const BRAND_GRADIENT = "var(--sn-brand-gradient)";
const GUEST_LANDING_NAV_ITEM_SX = {
  px: { lg: 0.95, xl: 1.2 },
  minWidth: "max-content",
  minHeight: 34,
  flexShrink: 0,
  whiteSpace: "nowrap",
  lineHeight: 1,
  fontSize: { lg: 13, xl: 14 },
  fontWeight: 850,
};

const getLandingNavigationItems = (
  language: AppLanguage,
): Array<{ label: string; href: string }> => {
  if (language === "pl") {
    return [
      { label: "AI asystent", href: LANDING_AI_HREF },
      { label: "Odżywianie", href: LANDING_NUTRITION_HREF },
      { label: "Przypomnienia", href: LANDING_REMINDERS_HREF },
      { label: "Społeczność", href: LANDING_COMMUNITY_HREF },
      { label: "Funkcje", href: LANDING_FEATURES_HREF },
      { label: "O produkcie", href: LANDING_ABOUT_HREF },
    ];
  }

  if (language === "en") {
    return [
      { label: "AI Companion", href: LANDING_AI_HREF },
      { label: "Nutrition", href: LANDING_NUTRITION_HREF },
      { label: "Reminders", href: LANDING_REMINDERS_HREF },
      { label: "Community", href: LANDING_COMMUNITY_HREF },
      { label: "Features", href: LANDING_FEATURES_HREF },
      { label: "About", href: LANDING_ABOUT_HREF },
    ];
  }

  return [
    { label: "AI-помічник", href: LANDING_AI_HREF },
    { label: "Харчування", href: LANDING_NUTRITION_HREF },
    { label: "Нагадування", href: LANDING_REMINDERS_HREF },
    { label: "Спільнота", href: LANDING_COMMUNITY_HREF },
    { label: "Можливості", href: LANDING_FEATURES_HREF },
    { label: "Про продукт", href: LANDING_ABOUT_HREF },
  ];
};

const Layout = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useSelector((state: RootState) => state.auth.user);
  const womenHealth = useSelector((state: RootState) => state.profile.womenHealth);
  const { appLanguage, languageLabels, setLanguage, t } = useLanguage();
  const { isDarkMode, mode, toggleMode } = useAppColorMode();
  const logoutLabel = t("nav.logout");
  const profileActionCopy = getProfileCloudActionCopy(appLanguage);
  const languageProfileAction = useProfileCloudAction(profileActionCopy);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const assistantContext = resolveAssistantContext(location.pathname);
    const screenContext = createAssistantScreenContext(location.pathname);
    let cancelled = false;

    void import("@features/assistant/model/store")
      .then(({ useAssistantChatStore }) => {
        if (!cancelled) {
          useAssistantChatStore.getState().setCurrentScreen(screenContext);
        }
      })
      .catch((error: unknown) => {
        console.warn(
          "[assistant] screen context sync failed",
          error instanceof Error ? error.message : "unknown error"
        );
      });

    trackRuntimeEvent("screen_viewed", {
      path: location.pathname,
      authenticated: Boolean(user),
      assistantArea: assistantContext.area,
      assistantDuties: serializeAssistantDuties(assistantContext.duties),
      assistantScreenName: assistantContext.screenName,
      assistantTone: assistantContext.tone,
    });

    return () => {
      cancelled = true;
    };
  }, [location.pathname, user]);

  const handleLogout = async () => {
    await logoutSession();
    clearSyncOutbox();
    dispatch(resetAppState());
    navigate("/");
  };

  const handleLanguageSelect = (nextLanguage: AppLanguage) => {
    if (nextLanguage === appLanguage || languageProfileAction.saving) {
      return;
    }

    if (!user) {
      setLanguage(nextLanguage);
      trackRuntimeEvent("language_changed", {
        language: nextLanguage,
        persisted: false,
      });
      return;
    }

    void languageProfileAction
      .runProfileAction(setProfileLanguage(nextLanguage))
      .then((nextProfile) => {
        if (!nextProfile) {
          return;
        }

        setLanguage(nextProfile.languagePreference);
        trackRuntimeEvent("language_changed", {
          language: nextProfile.languagePreference,
          persisted: true,
        });
      })
      .catch((error: unknown) => {
        console.warn(
          "[profile] language cloud sync failed",
          error instanceof Error ? error.message : "unknown error"
        );
      });
  };

  const handleBrandClick = () => {
    const homePath = user ? "/dashboard" : "/";

    trackRuntimeEvent("brand_home_clicked", {
      targetPath: homePath,
      currentPath: location.pathname,
      authenticated: Boolean(user),
    });

    if (location.pathname === homePath) {
      window.location.reload();
      return;
    }

    navigate(homePath);
  };

  const isLandingRoute = location.pathname === "/";
  const hideGlobalAssistantLayer = shouldHideAssistantLayer(location.pathname) || moreOpen ||
    (location.pathname === "/coach" && new URLSearchParams(location.search).get("section") === "chat");
  const contentMaxWidth = isLandingRoute ? false : user ? "xl" : "sm";
  const landingTabs = getLandingNavigationItems(appLanguage);
  const canSeeWomenHealthNavigation =
    isWomenHealthVisibleForGender(user?.gender) ||
    hasWomenHealthContext(womenHealth);
  const navigationContext = {
    womenHealthVisible: canSeeWomenHealthNavigation,
  };
  const visibleDesktopTabs = getVisibleNavigationItems(
    desktopNavigationItems,
    user?.role,
    navigationContext
  );
  const visibleMobileTabs = getVisibleNavigationItems(
    mobileNavigationItems,
    user?.role,
    navigationContext
  );
  const visibleMoreItems = getVisibleNavigationItems(mobileMoreNavigationItems, user?.role, navigationContext);
  const activeNavigationPath = `${location.pathname}${location.hash}`;
  const activeMobileTab = moreOpen ? "more" : getActiveMobileNavigation(location.pathname);

  return (
    <Box
      sx={{
        minHeight: "100dvh",
        width: "100%",
        maxWidth: "100vw",
        // See PageShell: `clip` avoids a nested scrollport that would disable
        // `position: sticky` on mobile in-page navigation.
        overflowX: "clip",
        background: "var(--sn-page-gradient)",
      }}
    >
      <AppBar
        position={isLandingRoute && !user ? "absolute" : "sticky"}
        elevation={0}
        sx={{
          backdropFilter: NAV_BACKDROP_FILTER,
          backgroundColor:
            isLandingRoute && !user ? "transparent" : NAV_SURFACE_BACKGROUND,
          color:
            isLandingRoute && !user && isDarkMode
              ? "#ffffff"
              : "var(--sn-text-primary)",
          borderBottom:
            isLandingRoute && !user
              ? "1px solid transparent"
              : NAV_SOFT_BORDER,
          boxShadow: isLandingRoute && !user ? "none" : "var(--sn-shadow-soft)",
          left: 0,
          right: 0,
          zIndex: (theme) => theme.zIndex.appBar,
        }}
      >
        <Container maxWidth="xl">
          <Toolbar
            sx={{
              minHeight: { xs: 64, md: 72 },
              px: 0,
              gap: 1.5,
              justifyContent: "space-between",
            }}
          >
            <ButtonBase
              aria-label={t("navigation.brandHome")}
              onClick={handleBrandClick}
              sx={{
                borderRadius: 2,
                minWidth: 0,
                textAlign: "left",
                "&:focus-visible": {
                  outline: "3px solid rgba(20,184,166,0.28)",
                  outlineOffset: 3,
                },
              }}
            >
              <Stack
                direction="row"
                spacing={1.2}
                alignItems="center"
                minWidth={0}
              >
                <Box
                  sx={{
                    width: { xs: 34, sm: 40 },
                    height: { xs: 34, sm: 40 },
                    borderRadius: "14px",
                    background: BRAND_GRADIENT,
                    display: { xs: "none", sm: "grid" },
                    placeItems: "center",
                    color: "#ffffff",
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  SN
                </Box>
                <Box
                  sx={{
                    minWidth: 0,
                    display: "block",
                    maxWidth: { xs: 150, sm: 240 },
                  }}
                >
                  <Typography
                    component="span"
                    sx={{
                      display: "inline-block",
                      color: "inherit",
                      fontWeight: 900,
                      fontSize: { xs: 16, sm: 20 },
                      letterSpacing: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      maxWidth: "100%",
                    }}
                  >
                    {t("brand.name")}
                  </Typography>
                  <Typography
                    component="span"
                    variant="caption"
                    sx={{
                      display: { xs: "none", sm: "block" },
                      color: isDarkMode
                        ? "rgba(226,232,240,0.68)"
                        : "rgba(20,33,61,0.65)",
                    }}
                  >
                    {t("brand.tagline")}
                  </Typography>
                </Box>
              </Stack>
            </ButtonBase>

            {user && (
              <Stack
                component="nav"
                data-desktop-navigation="true"
                aria-label={t("navigation.primaryAria")}
                direction="row"
                spacing={0.5}
                alignItems="center"
                sx={{ display: { xs: "none", xl: "flex" } }}
              >
                {visibleDesktopTabs.map((tab) => {
                  const selected = tab.value.includes("#")
                    ? activeNavigationPath === tab.value
                    : location.pathname.startsWith(tab.value);

                  return (
                    <Button
                      key={tab.value}
                      component={Link}
                      to={tab.value}
                      variant={selected ? "contained" : "text"}
                      size="small"
                      sx={{
                        px: 1.6,
                        color: selected
                          ? "var(--sn-on-primary)"
                          : "var(--sn-text-secondary)",
                        bgcolor: selected
                          ? "var(--sn-primary)"
                          : "transparent",
                        "&:hover": {
                          bgcolor: selected
                            ? "var(--sn-primary-strong)"
                            : "var(--sn-accent-soft)",
                        },
                      }}
                    >
                      {t(tab.labelKey)}
                    </Button>
                  );
                })}
              </Stack>
            )}

            {!user && isLandingRoute ? (
              <Stack
                component="nav"
                aria-label="Product sections"
                direction="row"
                spacing={0.4}
                alignItems="center"
                sx={{
                  display: { xs: "none", lg: "flex" },
                  position: "absolute",
                  left: "50%",
                  transform: "translateX(-50%)",
                  maxWidth: "calc(100vw - 520px)",
                  overflow: "hidden",
                  px: 1,
                  py: 0.6,
                  borderRadius: 999,
                  border: NAV_SOFT_BORDER,
                  backgroundColor: isDarkMode
                    ? "rgba(2, 6, 23, 0.32)"
                    : "rgba(255,255,255,0.36)",
                  backdropFilter: NAV_BACKDROP_FILTER,
                }}
              >
                {landingTabs.map((tab) => (
                  <Button
                    key={tab.href}
                    component={Link}
                    to={tab.href}
                    size="small"
                    sx={{
                      ...GUEST_LANDING_NAV_ITEM_SX,
                      color: isDarkMode ? "#e5eef7" : "#334155",
                      "&:hover": {
                        color: isDarkMode ? "#d9f99d" : "#0f766e",
                        bgcolor: isDarkMode
                          ? "rgba(94, 234, 212, 0.1)"
                          : "rgba(15, 118, 110, 0.08)",
                      },
                    }}
                  >
                    {tab.label}
                  </Button>
                ))}
              </Stack>
            ) : null}

            <Stack
              direction="row"
              spacing={{ xs: 0.5, sm: 1 }}
              alignItems="center"
              sx={{ flexShrink: 0 }}
            >
              <Tooltip
                title={
                  mode === "dark"
                    ? t("navigation.themeLight")
                    : t("navigation.themeDark")
                }
              >
                <IconButton
                  onClick={toggleMode}
                  size="small"
                  aria-label={
                    mode === "dark"
                      ? t("navigation.switchToLight")
                      : t("navigation.switchToDark")
                  }
                  sx={{
                    width: 44,
                    height: 44,
                    color: isDarkMode ? "#e5eef7" : "#0f766e",
                    border: "1px solid",
                    borderColor: isDarkMode
                      ? "rgba(148, 163, 184, 0.32)"
                      : "rgba(15, 118, 110, 0.24)",
                  }}
                >
                  {mode === "dark" ? (
                    <Sun size={18} aria-hidden="true" />
                  ) : (
                    <Moon size={18} aria-hidden="true" />
                  )}
                </IconButton>
              </Tooltip>

              <LanguageMenuButton
                id="language-menu-button"
                value={appLanguage}
                labels={languageLabels}
                ariaLabel={t("navigation.languageAria")}
                onChange={handleLanguageSelect}
                disabled={languageProfileAction.saving}
                sx={{ height: 44 }}
              />

              {user ? (
                <Stack direction="row" spacing={1} alignItems="center" sx={{ display: { xs: "none", sm: "flex" } }}>
                  <Box sx={{ display: { xs: "none", lg: "block" } }}>
                    <SyncStatusChip />
                  </Box>
                  <Tooltip title={t("navigation.accountSettings")}>
                    <IconButton
                      component={Link}
                      to="/profile#security"
                      aria-label={t("navigation.accountSettings")}
                      size="small"
                      sx={{
                        p: 0.25,
                        "&:focus-visible": {
                          outline: "3px solid rgba(20,184,166,0.28)",
                          outlineOffset: 2,
                        },
                      }}
                    >
                      <Avatar src={user.avatar} sx={{ width: 36, height: 36 }}>
                        {user.name[0]}
                      </Avatar>
                    </IconButton>
                  </Tooltip>
                  <Button
                    onClick={handleLogout}
                    size="small"
                    variant="outlined"
                    sx={{
                      display: { xs: "none", xl: "inline-flex" },
                      color: isDarkMode ? "#5eead4" : "#0f766e",
                      borderColor: isDarkMode
                        ? "rgba(94, 234, 212, 0.28)"
                        : "rgba(15, 118, 110, 0.24)",
                    }}
                  >
                    {logoutLabel}
                  </Button>
                </Stack>
              ) : (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ display: { xs: "none", sm: "flex" } }}
                >
                  <Button
                    component={Link}
                    to="/login"
                    sx={{ textTransform: "none", fontWeight: 800 }}
                  >
                    {t("nav.login")}
                  </Button>
                  <Button
                    component={Link}
                    to="/register"
                    variant="contained"
                    sx={{
                      textTransform: "none",
                      fontWeight: 800,
                      borderRadius: 999,
                      background: BRAND_GRADIENT,
                    }}
                  >
                    {t("nav.register")}
                  </Button>
                </Stack>
              )}
            </Stack>
          </Toolbar>
        </Container>
      </AppBar>

      <Container
        component="main"
        data-app-content="true"
        maxWidth={contentMaxWidth}
        disableGutters={isLandingRoute}
        sx={{
          px: isLandingRoute ? 0 : { xs: 1.25, sm: 3 },
          pt: isLandingRoute ? 0 : { xs: 1.15, md: 4 },
          pb: user
            ? { xs: "calc(100px + env(safe-area-inset-bottom, 0px))", xl: 5 }
            : isLandingRoute
              ? 0
              : { xs: 3, md: 5 },
        }}
      >
        <PwaUpdateBanner />
        <BackendOfflineBanner />
        <SyncFeedbackAlert />
        <Box
          key={location.pathname}
          className="sn-page-transition"
          sx={{ minWidth: 0 }}
        >
          <Outlet />
        </Box>
      </Container>

      {user && (
        <Paper
          component="nav"
          data-mobile-navigation="true"
          aria-label={t("navigation.mobileAria")}
          elevation={0}
          sx={{
            display: { xs: "block", xl: "none" },
            position: "fixed",
            left: 12,
            right: 12,
            bottom: "max(12px, env(safe-area-inset-bottom, 0px))",
            zIndex: 1200,
            borderRadius: 1,
            overflow: "hidden",
            border: NAV_SOFT_BORDER,
            backdropFilter: NAV_BACKDROP_FILTER,
            backgroundColor: NAV_SURFACE_BACKGROUND,
            boxShadow: "var(--sn-shadow-strong)",
            ...(isDarkMode && {
              backgroundColor: NAV_SURFACE_BACKGROUND,
              borderColor: "var(--sn-border-soft)",
            }),
          }}
        >
          <BottomNavigation
            data-mobile-navigation-actions="true"
            aria-label={t("navigation.mobilePrimaryAria")}
            showLabels
            value={activeMobileTab}
            onChange={(_, nextValue) => {
              if (typeof nextValue === "string") {
                if (nextValue === "more") {
                  setMoreOpen(true);
                  return;
                }
                trackRuntimeEvent("mobile_navigation_selected", {
                  path: nextValue,
                });
                const item = mobileNavigationItems.find((tab) => tab.value === nextValue);
                navigate(item?.target ?? nextValue);
              }
            }}
            sx={{
              height: 64,
              bgcolor: "transparent",
              "& .MuiBottomNavigationAction-root": {
                minWidth: 0,
                minHeight: 48,
                flex: "1 1 0",
              },
              "& .Mui-selected": {
                color: "var(--sn-primary)",
              },
            }}
          >
            {visibleMobileTabs.map((tab) => {
              const Icon = tab.icon;

              return (
                <BottomNavigationAction
                  key={tab.value}
                  value={tab.value}
                  label={t(tab.labelKey)}
                  aria-current={tab.value !== "more" && getActiveMobileNavigation(location.pathname) === tab.value ? "page" : undefined}
                  aria-haspopup={tab.value === "more" ? "dialog" : undefined}
                  aria-expanded={tab.value === "more" ? moreOpen : undefined}
                  icon={
                    Icon ? (
                      <Icon size={21} strokeWidth={2.2} aria-hidden="true" />
                    ) : null
                  }
                  sx={{
                    px: 0.4,
                    "& .MuiBottomNavigationAction-label": {
                      fontSize: 11,
                      whiteSpace: "nowrap",
                    },
                  }}
                />
              );
            })}
          </BottomNavigation>
        </Paper>
      )}

      {user ? (
        <Drawer
          anchor="bottom"
          open={moreOpen}
          onClose={() => setMoreOpen(false)}
          slotProps={{
            paper: {
              role: "dialog",
              "aria-modal": true,
              "aria-labelledby": "mobile-more-heading",
              sx: {
                maxWidth: 560,
                width: "100%",
                mx: "auto",
                borderRadius: "8px 8px 0 0",
                maxHeight: "85dvh",
                pb: "max(12px, env(safe-area-inset-bottom, 0px))",
                bgcolor: "var(--sn-bg-app)",
              },
            },
          }}
        >
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, pt: 1 }}>
            <Typography component="h2" id="mobile-more-heading" variant="h6" sx={{ fontWeight: 800 }}>
              {t("navigation.more")}
            </Typography>
            <Tooltip title={t("navigation.closeMenu")}>
              <IconButton aria-label={t("navigation.closeMenu")} onClick={() => setMoreOpen(false)} sx={{ width: 44, height: 44 }}>
                <X size={20} aria-hidden="true" />
              </IconButton>
            </Tooltip>
          </Stack>
          <List component="nav" aria-label={t("navigation.mobileAria")}>
            {visibleMoreItems.map((item) => {
              const Icon = item.icon;
              return (
                <ListItemButton
                  key={item.value}
                  component={Link}
                  to={item.target ?? item.value}
                  selected={location.pathname === item.value}
                  onClick={() => setMoreOpen(false)}
                  sx={{ minHeight: 52, px: 2.5 }}
                >
                  <ListItemIcon sx={{ minWidth: 36, color: "var(--sn-accent)" }}>
                    {Icon ? <Icon size={21} aria-hidden="true" /> : null}
                  </ListItemIcon>
                  <ListItemText primary={t(item.labelKey)} slotProps={{ primary: { sx: { overflowWrap: "anywhere", fontWeight: 600 } } }} />
                </ListItemButton>
              );
            })}
            <ListItemButton onClick={() => { setMoreOpen(false); void handleLogout(); }} sx={{ minHeight: 52, px: 2.5 }}>
              <ListItemIcon sx={{ minWidth: 36 }}><LogOut size={21} aria-hidden="true" /></ListItemIcon>
              <ListItemText primary={logoutLabel} />
            </ListItemButton>
          </List>
        </Drawer>
      ) : null}

      <ProfileLanguageAgent />
      <HabitReminderAgent />
      {!hideGlobalAssistantLayer ? (
        <Suspense fallback={null}>
          <GlobalAssistantLayer />
        </Suspense>
      ) : null}
    </Box>
  );
};

export default Layout;
