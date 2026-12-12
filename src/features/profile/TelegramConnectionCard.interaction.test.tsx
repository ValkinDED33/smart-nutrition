// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TelegramConnectionStatus, TelegramConnectLink } from "@shared/api/auth";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { TelegramConnectionCard } from "./TelegramConnectionCard";
import { TELEGRAM_CONNECT_STATUS_POLL_INTERVAL_MS } from "./telegramConnectStatusModel";
import { accountCopy } from "./accountDataCardCopy";

const fixture = vi.hoisted(() => ({
  status: vi.fn(), connect: vi.fn(), disconnect: vi.fn(),
  language: "en" as "en" | "pl" | "uk",
}));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@shared/api/auth", () => ({
  getRemoteTelegramStatus: fixture.status, createTelegramConnectLink: fixture.connect,
  disconnectTelegram: fixture.disconnect,
}));

const disconnected: TelegramConnectionStatus = {
  configured: true, connected: false, provider: "telegram", botUsername: "local_qa_bot", connectedAt: null,
};
const connected: TelegramConnectionStatus = { ...disconnected, connected: true, connectedAt: "2026-12-11T08:00:00Z" };
const link: TelegramConnectLink = { ...disconnected, url: "https://t.me/local_qa_bot?start=synthetic-local-token", expiresAt: "2026-12-11T08:10:00Z" };
const copy = accountCopy.en;
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
};
let root: Root, container: HTMLDivElement, mounted: boolean;
let popup: { opener: unknown; location: { href: string }; close: ReturnType<typeof vi.fn> };
const render = async () => {
  await act(async () => root.render(<AppThemeProvider><MemoryRouter><TelegramConnectionCard /></MemoryRouter></AppThemeProvider>));
  mounted = true;
};
const button = (label: string) => {
  const element = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label);
  if (!element) throw new Error(`Missing Telegram action: ${label}`);
  return element;
};
const click = async (element: HTMLButtonElement) => { await act(async () => element.click()); };
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-12-11T08:00:00Z"));
  fixture.language = "en"; fixture.status.mockResolvedValue(disconnected);
  fixture.connect.mockResolvedValue(link); fixture.disconnect.mockResolvedValue(disconnected);
  popup = { opener: {}, location: { href: "about:blank" }, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  container = document.createElement("div"); document.body.appendChild(container);
  root = createRoot(container); mounted = false;
});
afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove(); vi.useRealTimers(); vi.restoreAllMocks(); vi.resetAllMocks(); vi.unstubAllGlobals();
});

describe("Telegram connection confirmation", () => {
  it("keeps link creation pending until the backend confirms connection", async () => {
    await render(); await click(button(copy.telegramConnect));
    expect(popup.location.href).toBe(link.url);
    expect(popup.opener).toBeNull();
    expect(container.textContent).toContain(copy.telegramConnectPending);
    expect(container.textContent).not.toContain(copy.telegramConnected);
    fixture.status.mockResolvedValueOnce(connected);
    await act(async () => vi.advanceTimersByTime(TELEGRAM_CONNECT_STATUS_POLL_INTERVAL_MS));
    expect(container.textContent).toContain(copy.telegramConnected);
    expect(container.textContent).not.toContain(copy.telegramConnectPending);
    expect(container.querySelector(`a[href="${link.url}"]`)).toBeNull();
    expect(button(copy.telegramDisconnect).disabled).toBe(false);
  });

  it("does not issue duplicate connect requests before disabled state is committed", async () => {
    const pending = deferred<TelegramConnectLink>(); fixture.connect.mockReturnValue(pending.promise);
    await render(); const connect = button(copy.telegramConnect);
    await act(async () => { connect.click(); connect.click(); });
    expect(fixture.connect).toHaveBeenCalledOnce();
    expect(window.open).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(link));
  });

  it("does not navigate a delayed link after leaving the connection screen", async () => {
    const pending = deferred<TelegramConnectLink>(); fixture.connect.mockReturnValueOnce(pending.promise);
    await render(); await click(button(copy.telegramConnect));
    await act(async () => root.unmount()); mounted = false;
    expect(popup.close).toHaveBeenCalled();
    await act(async () => pending.resolve(link));
    expect(popup.location.href).toBe("about:blank");
  });

  it("does not accept an older status read after a confirmed disconnect", async () => {
    fixture.status.mockResolvedValueOnce(connected);
    await render();
    const old = deferred<TelegramConnectionStatus>(); fixture.status.mockReturnValueOnce(old.promise);
    const disconnect = button(copy.telegramDisconnect);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      disconnect.click();
    });
    await act(async () => old.resolve(connected));
    expect(container.textContent).toContain(copy.telegramDisconnectSuccess);
    expect(button(copy.telegramConnect).disabled).toBe(false);
  });

  it("refuses disconnect success if the backend still reports connected", async () => {
    fixture.status.mockResolvedValueOnce(connected); fixture.disconnect.mockResolvedValueOnce(connected);
    await render(); await click(button(copy.telegramDisconnect));
    expect(container.textContent).toContain(copy.telegramDisconnectError);
    expect(container.textContent).not.toContain(copy.telegramDisconnectSuccess);
    expect(button(copy.telegramDisconnect).disabled).toBe(false);
  });

  it.each([
    { language: "uk" as const, text: accountCopy.uk },
    { language: "pl" as const, text: accountCopy.pl },
    { language: "en" as const, text: accountCopy.en },
  ])("exposes an honest unavailable state in $language", async ({ language, text }) => {
    fixture.language = language; fixture.status.mockResolvedValueOnce({ ...disconnected, configured: false });
    await render();
    expect(container.textContent).toContain(text.telegramUnavailable);
    expect(button(text.telegramConnect).disabled).toBe(true);
    expect(fixture.connect).not.toHaveBeenCalled();
  });

  it("allows retry after status failure without exposing private error text", async () => {
    fixture.status.mockRejectedValueOnce(new Error("Private Telegram upstream error"));
    await render();
    expect(container.textContent).toContain(copy.telegramStatusUnknown);
    expect(container.textContent).not.toContain("Private Telegram upstream error");
    expect(button(copy.telegramConnect).disabled).toBe(true);
    await click(button(copy.telegramRetry));
    expect(button(copy.telegramConnect).disabled).toBe(false);
  });

  it("recovers if opening a window fails synchronously", async () => {
    vi.mocked(window.open).mockImplementationOnce(() => { throw new Error("Popup unavailable"); });
    await render(); await click(button(copy.telegramConnect));
    expect(container.textContent).toContain(copy.telegramConnectError);
    expect(button(copy.telegramConnect).disabled).toBe(false);
    expect(fixture.connect).not.toHaveBeenCalled();
  });

  it("does not issue duplicate disconnect requests", async () => {
    fixture.status.mockResolvedValueOnce(connected);
    const pending = deferred<TelegramConnectionStatus>(); fixture.disconnect.mockReturnValue(pending.promise);
    await render(); const disconnect = button(copy.telegramDisconnect);
    await act(async () => { disconnect.click(); disconnect.click(); });
    expect(fixture.disconnect).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(disconnected));
    expect(container.textContent).toContain(copy.telegramDisconnectSuccess);
  });
});
