import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { normalizeProfileState } from "./model/store";
import { createInitialWaterState } from "../water/waterModel";
import { BodyWeeklyReportCard } from "./BodyWeeklyReportCard";

vi.mock("../../shared/language", () => ({ useLanguage: () => ({ appLanguage: "en" }) }));

const renderReport = (bloodPressureHistory: unknown[]) => {
  const state = {
    auth: { user: { id: "qa-readings", height: 170, weight: 70 } },
    profile: normalizeProfileState({ bloodPressureHistory }),
    meal: { items: [] },
    water: createInitialWaterState(),
  };
  const store = configureStore({ reducer: () => state });
  return renderToStaticMarkup(createElement(Provider, {
    store,
    children: createElement(MemoryRouter, { children: createElement(BodyWeeklyReportCard) }),
  }));
};

const reading = (id: string, day: number, note = "") => ({
  id, recordedAt: `2026-11-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  systolic: 121, diastolic: 79, pulse: null, unit: "mmHg", source: "telegram_photo", note,
});

describe("body report canonical readings", () => {
  it("renders saved pressure without weight check-ins and leaves absent pulse absent", () => {
    const html = renderReport([reading("qa-reading", 7, "qa-confirmed-reading")]);
    expect(html).toContain('data-blood-pressure-history="true"');
    expect(html).toContain("121/79 mmHg");
    expect(html).toContain("Pulse: -");
    expect(html).toContain('dateTime="2026-11-07T09:00:00.000Z"');
    expect(html).toContain("qa-confirmed-reading");
    expect(html).toContain("Add at least one weekly check-in");
    expect(html).toContain('href="/profile#telegram-connect"');
  });

  it("does not invent readings for an empty account", () => {
    const html = renderReport([]);
    expect(html).toContain("No pressure or pulse records yet.");
    expect(html).not.toContain("121/79");
  });

  it("shows only the newest five records and escapes private note markup", () => {
    const html = renderReport(Array.from({ length: 7 }, (_, index) => reading(
      `qa-${index}`, index + 1, index === 6 ? "<script>qa-note</script>" : `qa-note-day-${index + 1}`,
    )));
    expect(html).toContain("Show more");
    expect(html).not.toContain("qa-note-day-1");
    expect(html).not.toContain("qa-note-day-2");
    expect(html).toContain("qa-note-day-3");
    expect(html).toContain("&lt;script&gt;qa-note&lt;/script&gt;");
    expect(html).not.toContain("<script>qa-note</script>");
  });
});
