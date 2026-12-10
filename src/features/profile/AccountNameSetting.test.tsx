// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { readFileSync } from "node:fs";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { setUser } from "@features/auth/authSlice";
import { AuthApiError, updateAccountName } from "@shared/api/auth";
import type { User } from "@domain/user/types";
import { AccountNameSetting } from "./AccountNameSetting";

const EDIT_NAME_LABEL_UK = "Змінити ім'я";
const ARIA_LABEL_ATTRIBUTE = "aria-label";

const fixture = vi.hoisted(() => ({ language: "uk" }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(), updateAccountName: vi.fn() }));
const user: User = { id: "name-qa", email: "qa@example.test", name: "QA Owner", role: "OWNER", age: 30,
  weight: 70, height: 175, gender: "male", activity: "moderate", goal: "maintain" };
const makeStore = () => configureStore({ reducer: { auth: authReducer }, preloadedState: { auth: { ...authReducer(undefined, { type: "init" }), user } } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof makeStore>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); fixture.language = "uk";
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  store = makeStore(); vi.mocked(updateAccountName).mockResolvedValue({ ...user, name: "ADMIN" });
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals();
});
const render = async () => { await act(async () => root.render(<Provider store={store}><AccountNameSetting /></Provider>)); };
const edit = async () => {
  await act(async () => container.querySelector<HTMLButtonElement>("button[aria-label]")!.click());
};
const input = async (name: string) => {
  const field = container.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, name);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = async () => { await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); };

describe("settings-only account name editor", () => {
  it("mounts only in account settings, not beside the profile avatar", () => {
    const source = readFileSync("src/pages/ProfilePage.tsx", "utf8");
    expect(source.match(/<AccountNameSetting\b/g)).toHaveLength(1);
    expect(source.indexOf("<AccountNameSetting")).toBeGreaterThan(source.indexOf('id: "security"'));
    expect(source).toContain('<AccountNameSetting key={user.id} />');
  });
  it.each([["uk", EDIT_NAME_LABEL_UK], ["pl", "Zmień nazwę"], ["en", "Edit name"]])("shows a localized pencil without editing an avatar (%s)", async (language, label) => {
    fixture.language = language; await render();
    expect(container.querySelector("button")!.getAttribute(ARIA_LABEL_ATTRIBUTE)).toBe(label);
    expect(container.querySelector("input")).toBeNull(); expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain(user.name);
  });
  it("waits for backend confirmation before updating the name and preserves stable identity", async () => {
    let finish!: (user: User) => void;
    vi.mocked(updateAccountName).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render(); await edit(); await input("  ADMIN  "); await submit();
    expect(store.getState().auth.user?.name).toBe(user.name);
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(updateAccountName).toHaveBeenCalledWith("ADMIN", user.id, expect.any(AbortSignal));
    await act(async () => finish({ ...user, name: "ADMIN" }));
    expect(store.getState().auth.user).toMatchObject({ id: user.id, role: user.role, email: user.email, name: "ADMIN" });
    expect(container.querySelector("input")).toBeNull(); expect(container.textContent).toContain("Ім'я збережено.");
    expect(document.activeElement?.getAttribute(ARIA_LABEL_ATTRIBUTE)).toBe(EDIT_NAME_LABEL_UK);
  });
  it("validates and cancels without saving an unchanged or invalid draft", async () => {
    await render(); await edit(); await input(" "); await submit();
    expect(updateAccountName).not.toHaveBeenCalled(); expect(container.textContent).toContain("від 2 до 80");
    await act(async () => container.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(container.querySelector("input")).toBeNull();
    expect(document.activeElement?.getAttribute(ARIA_LABEL_ATTRIBUTE)).toBe(EDIT_NAME_LABEL_UK);
    await edit(); await submit(); expect(updateAccountName).not.toHaveBeenCalled();
  });
  it("keeps the draft and existing name when the server rejects a duplicate", async () => {
    vi.mocked(updateAccountName).mockRejectedValue(new AuthApiError("NAME_IN_USE", "Internal message"));
    await render(); await edit(); await input("ADMIN"); await submit();
    expect(container.textContent).toContain("вже використовується");
    expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("ADMIN");
    expect(store.getState().auth.user?.name).toBe(user.name);
    expect(container.textContent).not.toContain("Internal message");
  });
  it("does not replace a different signed-in account with a late save response", async () => {
    let finish!: (user: User) => void;
    vi.mocked(updateAccountName).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render(); await edit(); await input("ADMIN"); await submit();
    const other = { ...user, id: "another-account", name: "Other" };
    await act(async () => store.dispatch(setUser(other)));
    await act(async () => finish({ ...user, name: "ADMIN" }));
    expect(store.getState().auth.user).toMatchObject(other);
    expect(container.textContent).not.toContain("Ім'я збережено.");
  });
});
