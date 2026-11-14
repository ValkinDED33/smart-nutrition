import { describe, expect, it } from "vitest";
import { navigation } from "@shared/config/navigation";
import {
  desktopNavigationItems,
  getVisibleNavigationItems,
  mobileNavigationItems,
  mobileMoreNavigationItems,
  getActiveMobileNavigation,
} from "./appNavigation";

const WOMEN_HEALTH_ROUTE = "/women-health";
const ASSISTANT_ROUTE = "/coach";
const TODAY_ROUTE = "/dashboard";
const FOOD_ROUTE = "/meals";
const PROGRESS_ROUTE = "/progress";

describe("appNavigation", () => {
  it("keeps women-health navigation hidden until profile context allows it", () => {
    const visible = getVisibleNavigationItems(desktopNavigationItems, "USER", {
      womenHealthVisible: false,
    });

    expect(visible.map((item) => item.value)).not.toContain(WOMEN_HEALTH_ROUTE);
  });

  it("surfaces women-health navigation through the canonical profile entrypoint", () => {
    const desktop = getVisibleNavigationItems(desktopNavigationItems, "USER", {
      womenHealthVisible: true,
    });
    const mobile = getVisibleNavigationItems(mobileMoreNavigationItems, "USER", {
      womenHealthVisible: true,
    });

    expect(desktop.map((item) => item.value)).toContain(WOMEN_HEALTH_ROUTE);
    expect(mobile.map((item) => item.value)).toContain(WOMEN_HEALTH_ROUTE);
    expect(navigation.uk.womenHealth).toBe("Жіноче");
    expect(navigation.pl.womenHealth).toBe("Kobieta");
    expect(navigation.en.womenHealth).toBe("Women");
  });

  it.each(["USER", "HELPER", "OWNER"] as const)("keeps five stable primary destinations for %s without exposing role-only tools", (role) => {
    expect(getVisibleNavigationItems(mobileNavigationItems, role, { womenHealthVisible: true }).map((item) => item.value))
      .toEqual([TODAY_ROUTE, FOOD_ROUTE, ASSISTANT_ROUTE, PROGRESS_ROUTE, "more"]);
    expect(mobileNavigationItems.find((item) => item.value === ASSISTANT_ROUTE)?.target).toBe("/coach?section=chat");
  });

  it("keeps More complete but permission-scoped", () => {
    const ordinary = getVisibleNavigationItems(mobileMoreNavigationItems, "USER", { womenHealthVisible: false }).map((item) => item.value);
    expect(ordinary).toEqual(["/reminders", "/recipes", "/community", "/profile"]);
    const contextual = getVisibleNavigationItems(mobileMoreNavigationItems, "OWNER", { womenHealthVisible: true }).map((item) => item.value);
    expect(contextual).toContain(WOMEN_HEALTH_ROUTE);
    expect(contextual).toContain("/admin");
  });

  it.each([[TODAY_ROUTE, TODAY_ROUTE], [FOOD_ROUTE, FOOD_ROUTE], [ASSISTANT_ROUTE, ASSISTANT_ROUTE], ["/progress/body", PROGRESS_ROUTE],
    ["/profile", "more"], [WOMEN_HEALTH_ROUTE, "more"], ["/admin", "more"], ["/recipes", "more"], ["/meals-other", "more"]])
    ("marks the primary destination for %s as %s", (pathname, expected) => expect(getActiveMobileNavigation(pathname)).toBe(expected));

  it("does not use admin access as a substitute for women-health context", () => {
    const visible = getVisibleNavigationItems(desktopNavigationItems, "OWNER", {
      womenHealthVisible: false,
    });

    expect(visible.map((item) => item.value)).toContain("/admin");
    expect(visible.map((item) => item.value)).not.toContain(WOMEN_HEALTH_ROUTE);
  });
});
