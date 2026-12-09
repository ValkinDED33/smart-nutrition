import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Stack } from "@mui/material";
import { SectionTabs } from "@shared/ui";

interface ProfileSectionTab {
  id: string;
  label: string;
  content: ReactNode;
  aliases?: string[];
}

interface ProfileSectionTabsProps {
  sections: ProfileSectionTab[];
  ariaLabel: string;
}

const getSectionIdFromHash = (hash: string) => {
  if (!hash.startsWith("#")) {
    return "";
  }

  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
};

export const ProfileSectionTabs = ({ sections, ariaLabel }: ProfileSectionTabsProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const firstSectionId = sections[0]?.id ?? "";
  const sectionIds = useMemo(() => new Set(sections.map((section) => section.id)), [sections]);
  const hashSectionId = getSectionIdFromHash(location.hash);
  const aliasSectionId = sections.find((section) => section.aliases?.includes(hashSectionId))?.id;
  const safeActiveSection = sectionIds.has(hashSectionId) ? hashSectionId : aliasSectionId ?? firstSectionId;
  const selectedSection =
    sections.find((section) => section.id === safeActiveSection) ?? sections[0];
  const sectionRef = useRef<HTMLDivElement>(null);
  const navigationRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hashSectionId && (hashSectionId === safeActiveSection || aliasSectionId)) {
      sectionRef.current?.scrollIntoView?.({ block: "start" });
    }
  }, [hashSectionId, safeActiveSection, aliasSectionId]);

  useEffect(() => {
    const revealActiveTab = () => {
      const rail = navigationRef.current?.querySelector<HTMLElement>('[data-nano-section-tabs]');
      const activeTab = rail?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!rail || !activeTab) return;
      const visible = rail.getBoundingClientRect();
      const active = activeTab.getBoundingClientRect();
      if (active.left < visible.left) rail.scrollLeft -= visible.left - active.left;
      else if (active.right > visible.right) rail.scrollLeft += active.right - visible.right;
    };
    revealActiveTab();
    window.addEventListener("resize", revealActiveTab);
    return () => window.removeEventListener("resize", revealActiveTab);
  }, [safeActiveSection, selectedSection?.label]);

  const handleSectionChange = (sectionId: string) => {
    navigate(
      {
        pathname: location.pathname,
        search: location.search,
        hash: sectionId,
      },
      { replace: true }
    );
  };

  if (!selectedSection) {
    return null;
  }

  return (
    <Stack ref={navigationRef} spacing={{ xs: 1.25, md: 2.5 }}>
      <SectionTabs
        sections={sections.map(({ id, label }) => ({ id, label }))}
        activeSection={safeActiveSection}
        onChange={handleSectionChange}
        ariaLabel={ariaLabel}
        stickyOnMobile
      />

      <Box key={safeActiveSection} ref={sectionRef} id={safeActiveSection} sx={{ scrollMarginTop: "calc(var(--sn-shell-header-height, 64px) + 72px)" }}>{selectedSection.content}</Box>
    </Stack>
  );
};
