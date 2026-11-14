import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SectionTabs } from "./SectionTabs";

describe("SectionTabs", () => {
  it("renders sections and marks the active section", () => {
    const html = renderToString(
      <SectionTabs
        sections={[
          { id: "today", label: "Today" },
          { id: "meals", label: "Meals", badge: "2" },
        ]}
        activeSection="meals"
        onChange={vi.fn()}
      />
    );

    expect(html).toContain("Today");
    expect(html).toContain("Meals");
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-current="page"');
  });

  it("marks sticky-on-mobile navigation without changing the default tabs", () => {
    const html = renderToString(
      <SectionTabs
        sections={[{ id: "today", label: "Today" }]}
        activeSection="today"
        onChange={vi.fn()}
        stickyOnMobile
      />
    );

    expect(html).toContain('data-ai-sticky-on-mobile="true"');
  });

  it.each(["meals", "unknown"])("keeps one keyboard entry point when active section is %s", (activeSection) => {
    const html = renderToString(<SectionTabs sections={[{ id: "today", label: "Today" }, { id: "meals", label: "Meals" }]}
      activeSection={activeSection} onChange={vi.fn()} workspace />);
    const tabs = Array.from(html.matchAll(/<button\b[^>]*role="tab"[^>]*>/g), (match) => match[0]);
    expect(tabs).toHaveLength(2);
    expect(tabs.filter((tab) => tab.includes('tabindex="0"'))).toHaveLength(1);
    expect(tabs.filter((tab) => tab.includes('aria-selected="true"'))).toHaveLength(1);
    expect(tabs.at(activeSection === "unknown" ? 0 : 1)).toContain('tabindex="0"');
    expect(html).toContain("min-height:44px");
  });
});
