import type { ReactNode } from "react";
import { Box, ButtonBase, Chip, Stack, Typography } from "@mui/material";

interface SectionTabItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
}

interface SectionTabsProps {
  sections: SectionTabItem[];
  activeSection: string;
  onChange: (sectionId: string) => void;
  ariaLabel?: string;
  stickyOnMobile?: boolean;
  workspace?: boolean;
}

export const SectionTabs = ({
  sections,
  activeSection,
  onChange,
  ariaLabel = "Page sections",
  stickyOnMobile = false,
  workspace = false,
}: SectionTabsProps) => {
  const activeId = sections.some((section) => section.id === activeSection)
    ? activeSection
    : sections.at(0)?.id;

  return (
  <Box
    data-ai-morphing-tabs="true"
    data-nano-section-tabs="true"
    data-ai-shared-element-transition="section-tabs"
    data-ai-sticky-on-mobile={stickyOnMobile ? "true" : undefined}
    data-workspace-tabs={workspace ? "true" : undefined}
    sx={{
      width: "100%",
      overflowX: "auto",
      WebkitOverflowScrolling: "touch",
      pb: 0.25,
      scrollbarWidth: "thin",
      ...(stickyOnMobile && {
        position: { xs: "sticky", md: "static" },
        // Keep in sync with the AppLayout mobile Toolbar minHeight.
        top: { xs: 64, md: "auto" },
        zIndex: { xs: 6, md: "auto" },
        mx: { xs: -1, md: 0 },
        px: { xs: 1, md: 0 },
        py: { xs: 0.45, md: 0 },
        borderRadius: 1,
        backgroundColor: { xs: "var(--sn-bg-app)", md: "transparent" },
        boxShadow: {
          xs: "0 12px 26px -20px rgba(2,6,23,0.5)",
          md: "none",
        },
      }),
    }}
  >
    <Stack
      role="tablist"
      aria-label={ariaLabel}
      direction="row"
      spacing={0.8}
      sx={{
        minWidth: "max-content",
        p: workspace ? 0 : { xs: 0.35, md: 0.5 },
        borderRadius: 1,
        border: workspace ? 0 : "1px solid var(--sn-border-soft)",
        bgcolor: workspace ? "transparent" : "var(--sn-surface-glass)",
        boxShadow: workspace ? "none" : "var(--sn-shadow-soft)",
        backdropFilter: workspace ? "none" : "blur(18px)",
        backgroundImage: workspace ? "none" : "var(--sn-nano-grid)",
        backgroundSize: "26px 26px",
      }}
    >
      {sections.map((section, index) => {
        const active = section.id === activeId;

        return (
          <ButtonBase
            key={section.id}
            data-ai-morphing-tab={section.id}
            role="tab"
            aria-selected={active}
            aria-current={active ? "page" : undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(section.id)}
            onKeyDown={(event) => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1
                : (index + (event.key === "ArrowRight" ? 1 : -1) + sections.length) % sections.length;
              const next = sections.at(nextIndex);
              if (next) {
                onChange(next.id);
                event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]').item(nextIndex)?.focus();
              }
            }}
            sx={{
              minHeight: workspace ? 44 : { xs: 34, sm: 42 },
              minWidth: { xs: 76, sm: 118 },
              px: { xs: 0.9, sm: 1.6 },
              borderRadius: 1,
              border: "1px solid",
              borderColor: active ? "var(--sn-border-strong)" : "transparent",
              color: active ? "var(--sn-accent)" : "text.secondary",
              bgcolor: active ? "var(--sn-accent-soft)" : "transparent",
              boxShadow: active && !workspace ? "var(--sn-glow)" : "none",
              position: "relative",
              overflow: "hidden",
              transition:
                "background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease",
              "&::after": {
                display: workspace ? "none" : "block",
                content: '""',
                position: "absolute",
                left: 14,
                right: 14,
                bottom: 5,
                height: 3,
                borderRadius: 99,
                background:
                  "linear-gradient(90deg, var(--sn-accent), rgba(132,204,22,0.86))",
                opacity: active ? 1 : 0,
                transform: active ? "scaleX(1)" : "scaleX(0.3)",
                transformOrigin: "50% 50%",
                transition: "opacity 160ms ease, transform 160ms ease",
              },
              "&::before": {
                display: workspace ? "none" : "block",
                content: '""',
                position: "absolute",
                inset: 4,
                borderRadius: 1,
                border: "1px solid rgba(94,234,212,0.18)",
                opacity: active ? 0.72 : 0,
                transform: active ? "scale(1)" : "scale(0.92)",
                transition: "opacity 160ms ease, transform 160ms ease",
              },
              "@media (hover: hover) and (pointer: fine)": {
                "&:hover": {
                  bgcolor: active ? "var(--sn-accent-soft)" : "rgba(20,184,166,0.08)",
                  transform: "translateY(-1px)",
                },
                "&:hover::before": {
                  opacity: active ? 0.72 : 0.42,
                  transform: "scale(1)",
                },
                "&:hover::after": {
                  opacity: active ? 1 : 0.42,
                  transform: "scaleX(1)",
                },
              },
              "&:focus-visible": {
                outline: "3px solid rgba(20,184,166,0.28)",
                outlineOffset: 2,
              },
            }}
          >
            <Stack direction="row" spacing={0.8} alignItems="center" minWidth={0}>
              {section.icon ? <Box sx={{ display: "grid", placeItems: "center" }}>{section.icon}</Box> : null}
              <Typography
                component="span"
                sx={{
                  fontWeight: 900,
                  fontSize: { xs: 12.5, sm: 14 },
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {section.label}
              </Typography>
              {section.badge ? (
                <Chip
                  label={section.badge}
                  size="small"
                  sx={{ height: { xs: 18, sm: 20 }, fontSize: 11, fontWeight: 800 }}
                />
              ) : null}
            </Stack>
          </ButtonBase>
        );
      })}
    </Stack>
  </Box>
  );
};
