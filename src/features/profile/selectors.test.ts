import { describe, expect, it } from "vitest";
import type { RootState } from "../../app/store";
import type { BloodPressureHistoryItem } from "@domain/profile/types";
import { selectBloodPressureHistory, selectLatestBloodPressure } from "./selectors";

const record = (id: string, recordedAt: string, pulse: number | null = null): BloodPressureHistoryItem => ({
  id, recordedAt, pulse, systolic: 121, diastolic: 79, unit: "mmHg", note: "", source: "telegram_photo",
});
const stateWithHistory = (bloodPressureHistory: BloodPressureHistoryItem[]) => ({
  profile: { bloodPressureHistory },
} as RootState);

describe("canonical pressure history selectors", () => {
  it("keeps empty history empty instead of inventing normal readings", () => {
    expect(selectLatestBloodPressure(stateWithHistory([]))).toBeNull();
  });

  it("selects the newest timestamp, not arrival order, and preserves absent pulse", () => {
    const history = [record("new", "2026-11-07T09:00:00.000Z"), record("old", "2026-11-05T09:00:00.000Z", 73)];
    expect(selectLatestBloodPressure(stateWithHistory(history))).toEqual(history[0]);
    expect(history.map((item) => item.id)).toEqual(["new", "old"]);
    expect(selectBloodPressureHistory(stateWithHistory([...history].reverse())).map((item) => item.id)).toEqual(["new", "old"]);
  });

  it("ignores invalid timestamps and does not memoize another account's readings", () => {
    expect(selectLatestBloodPressure(stateWithHistory([record("invalid", "invalid-date")]))).toBeNull();
    expect(selectLatestBloodPressure(stateWithHistory([record("A", "2026-11-07T09:00:00.000Z")]))?.id).toBe("A");
    expect(selectLatestBloodPressure(stateWithHistory([]))).toBeNull();
  });
});
