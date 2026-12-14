// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@domain/products/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import mealReducer, { replaceMealState } from "./mealSlice";
import { BarcodeScanner } from "./BarcodeScanner";
import { BARCODE_SCAN_NO_RESULT_TIMEOUT_MS } from "./barcodeScannerModel";

const fixture = vi.hoisted(() => ({ camera: vi.fn(), decode: vi.fn(), lookup: vi.fn(), intake: vi.fn(), recent: vi.fn(), catalog: vi.fn() }));
vi.mock("@zxing/browser", () => ({ BrowserMultiFormatReader: class { decodeFromStream = fixture.decode; } }));
vi.mock("@shared/api/products", () => ({ fetchProductByBarcode: fixture.lookup }));
vi.mock("@shared/api/platform", () => ({ submitCatalogSubmission: fixture.catalog }));
vi.mock("@shared/lib/sound", () => ({ playScanErrorSound: vi.fn(), playScanSuccessSound: vi.fn() }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en" }) }));
vi.mock("./mealCloudSync", () => ({ addProductIntakeToCloud: fixture.intake, rememberRecentMealProductInCloud: fixture.recent }));
vi.mock("./ProductCard", () => ({ ProductCard: ({ product }: { product: Product }) => <output>{product.name}</output> }));

const OWNER = "scanner-owner";
const FIRST_CODE = "1234567890123";
const SECOND_CODE = "9876543210123";
const START = "Start scanner";
const STOP = "Stop scanner";
const SEARCH = "Find and add";
const CREATE = "Create and add";
const GRAMS = "Grams eaten";
const PRODUCT_NAME = "Product name";
const OTHER_ACCOUNT = "other-account";
const FIRST_NAME = "QA oats";
const SECOND_NAME = "QA rice";
const product = (name = FIRST_NAME): Product => ({ id: name, name, barcode: FIRST_CODE, unit: "g", source: "Manual", nutrients: createEmptyNutrients() });
const deferred = <T,>() => {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
const media = () => {
  const track = { stop: vi.fn(), getCapabilities: () => ({}), getSettings: () => ({}) };
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
};
let root: Root, container: HTMLDivElement, stream: ReturnType<typeof media>, stop: ReturnType<typeof vi.fn>;
let store: ReturnType<typeof createStore>;
const createStore = () => configureStore({ reducer: { meal: mealReducer } });
beforeEach(() => {
  vi.resetAllMocks(); setCachedRemoteStateOwner(OWNER);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, mediaDevices: { getUserMedia: fixture.camera } });
  vi.stubGlobal("MediaStream", class { static [Symbol.hasInstance](value: unknown) { return value === stream; } });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  stream = media(); fixture.camera.mockResolvedValue(stream);
  stop = vi.fn(); fixture.decode.mockImplementation(async (_stream, video) => { video.srcObject = stream; return { stop }; });
  fixture.lookup.mockResolvedValue(product()); fixture.recent.mockResolvedValue(undefined);
  fixture.intake.mockResolvedValue({ ok: true, outcomes: { mealAdded: true } });
  store = createStore(); container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  setCachedRemoteStateOwner(null);
});
const render = () => act(async () => root.render(<Provider store={store}><BarcodeScanner mealType="dinner" /></Provider>));
const button = (text: string) => {
  const found = [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === text);
  if (!found) throw new Error(`Missing scanner action: ${text}`);
  return found;
};
const click = (text: string) => act(async () => button(text).click());
const input = (label: string) => {
  const target = [...container.querySelectorAll("label")].find((item) => item.textContent === label)?.htmlFor;
  const found = target && container.querySelector<HTMLInputElement>(`[id="${target}"]`);
  if (!found) throw new Error(`Missing scanner field: ${label}`);
  return found;
};
const type = (label: string, value: string) => act(async () => {
  const field = input(label);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
});
const hide = () => act(async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
});
const pagehide = () => act(async () => window.dispatchEvent(new Event("pagehide")));
const leave = () => act(async () => root.render(null));
const transitionOwner = (same = false) => {
  setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(same ? OWNER : "scanner-other");
};

describe("scanner camera and draft ownership", () => {
  it("requests one camera stream only after an explicit start and stops it on leave", async () => {
    await render(); expect(fixture.camera).not.toHaveBeenCalled(); await click(START);
    expect(fixture.camera).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ audio: false }));
    expect(fixture.decode).toHaveBeenCalledWith(stream, container.querySelector("video"), expect.any(Function));
    await leave(); expect(stream.track.stop).toHaveBeenCalled(); expect(stop).toHaveBeenCalled();
  });

  it("keeps the active decoder when canonical meal state changes", async () => {
    await render(); await click(START);
    await act(async () => store.dispatch(replaceMealState({ items: [] })));
    expect(fixture.camera).toHaveBeenCalledOnce(); expect(fixture.decode).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
  });

  it("handles duplicate decoded frames through one confirmed intake", async () => {
    const pending = deferred<{ outcomes: { mealAdded: boolean } }>(); fixture.intake.mockReturnValueOnce(pending.promise);
    await render(); await type(GRAMS, "100"); await click(START);
    const onDecoded = fixture.decode.mock.calls[0]![2] as (result: { getText: () => string }) => Promise<void>;
    await act(async () => { void onDecoded({ getText: () => FIRST_CODE }); void onDecoded({ getText: () => FIRST_CODE }); });
    expect(fixture.lookup).toHaveBeenCalledOnce(); expect(fixture.intake).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain("Added to diary:");
    await act(async () => pending.resolve({ outcomes: { mealAdded: true } }));
    expect(container.textContent).toContain(`Added to diary: ${FIRST_NAME}`);
    expect(stream.track.stop).toHaveBeenCalled();
  });

  it.each(["stop", "hidden", "pagehide", "leave", OTHER_ACCOUNT, "relogin"])("releases late camera permission after %s without starting a decoder", async (reason) => {
    const pending = deferred<ReturnType<typeof media>>(); fixture.camera.mockReturnValueOnce(pending.promise);
    await render(); await click(START);
    if (reason === "stop") await click(STOP);
    else if (reason === "hidden") await hide();
    else if (reason === "pagehide") await pagehide();
    else if (reason === "leave") await leave();
    else transitionOwner(reason === "relogin");
    await act(async () => pending.resolve(stream));
    expect(stream.track.stop).toHaveBeenCalled(); expect(fixture.decode).not.toHaveBeenCalled();
    expect(fixture.intake).not.toHaveBeenCalled();
  });

  it.each(["hidden", "pagehide"])("stops active tracks on %s and waits for an explicit restart", async (reason) => {
    await render(); await click(START);
    if (reason === "hidden") await hide(); else await pagehide();
    expect(stop).toHaveBeenCalled(); expect(stream.track.stop).toHaveBeenCalled();
    expect(container.querySelector("video")?.srcObject).toBeNull();
    await act(async () => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(fixture.camera).toHaveBeenCalledOnce(); await click(START); expect(fixture.camera).toHaveBeenCalledTimes(2);
  });

  it("stops a stream before a pending decoder settles and blocks overlapping camera starts", async () => {
    const pending = deferred<{ stop: ReturnType<typeof vi.fn> }>();
    fixture.decode.mockImplementationOnce((_stream, video) => { video.srcObject = stream; return pending.promise; });
    await render(); await click(START); await click(STOP);
    expect(stream.track.stop).toHaveBeenCalled(); expect(button(START).disabled).toBe(true);
    await act(async () => pending.resolve({ stop })); expect(stop).toHaveBeenCalled();
    expect(button(START).disabled).toBe(false); expect(fixture.camera).toHaveBeenCalledOnce();
  });

  it.each([false, true])("stops an active camera when the rendered owner becomes stale (relogin=%s)", async (same) => {
    await render(); await click(START); transitionOwner(same); await render();
    expect(container.querySelector("video")).toBeNull();
    expect(stop).toHaveBeenCalled(); expect(stream.track.stop).toHaveBeenCalled();
  });

  it("starts the no-result timeout only after permission and decoder readiness", async () => {
    vi.useFakeTimers(); const pending = deferred<ReturnType<typeof media>>(); fixture.camera.mockReturnValueOnce(pending.promise);
    await render(); await click(START);
    await act(async () => vi.advanceTimersByTimeAsync(BARCODE_SCAN_NO_RESULT_TIMEOUT_MS + 1));
    expect(container.querySelector('[data-scanner-state="no-result"]')).toBeNull();
    await act(async () => pending.resolve(stream));
    await act(async () => vi.advanceTimersByTimeAsync(BARCODE_SCAN_NO_RESULT_TIMEOUT_MS + 1));
    expect(container.querySelector('[data-scanner-state="no-result"]')).not.toBeNull();
  });

  it("offers manual recovery after permission denial without trying the decoder", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    fixture.camera.mockRejectedValueOnce(new DOMException("Denied by fixture", "NotAllowedError"));
    await render(); await click(START);
    expect(fixture.decode).not.toHaveBeenCalled(); expect(warning).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("Check camera access or use manual search.");
    expect(input(PRODUCT_NAME)).toBeDefined(); expect(button(START).disabled).toBe(false);
  });

  it.each(["hidden", "pagehide", "leave", OTHER_ACCOUNT, "relogin", "changed-code"])("does not add a late barcode lookup after %s", async (reason) => {
    const pending = deferred<Product>(); fixture.lookup.mockReturnValueOnce(pending.promise);
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    expect(fixture.lookup).toHaveBeenCalledOnce();
    if (reason === "hidden") await hide();
    else if (reason === "pagehide") await pagehide();
    else if (reason === "leave") await leave();
    else if (reason === "changed-code") await type("Barcode", SECOND_CODE);
    else transitionOwner(reason === "relogin");
    await act(async () => pending.resolve(product()));
    expect(fixture.intake).not.toHaveBeenCalled(); expect(fixture.recent).not.toHaveBeenCalled();
    expect(container.querySelector("output")).toBeNull();
  });

  it("keeps the newest lookup when an older one settles last", async () => {
    const first = deferred<Product>(), second = deferred<Product>();
    fixture.lookup.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    expect(fixture.lookup).toHaveBeenCalledOnce();
    await type("Barcode", SECOND_CODE); await click(SEARCH);
    expect(fixture.lookup).toHaveBeenCalledTimes(2);
    await act(async () => second.resolve(product(SECOND_NAME)));
    await act(async () => first.resolve(product()));
    expect(fixture.intake).toHaveBeenCalledOnce();
    expect(fixture.intake.mock.calls[0]![1].product.name).toBe(SECOND_NAME);
    expect(container.textContent).toContain(SECOND_NAME); expect(container.textContent).not.toContain(FIRST_NAME);
  });

  it("does not start two manual saves from immediate duplicate clicks", async () => {
    const pending = deferred<{ outcomes: { mealAdded: boolean } }>(); fixture.intake.mockReturnValueOnce(pending.promise);
    fixture.lookup.mockResolvedValueOnce(null);
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    expect(fixture.lookup).toHaveBeenCalledOnce(); await type(PRODUCT_NAME, FIRST_NAME);
    await act(async () => { button(CREATE).click(); button(CREATE).click(); });
    expect(fixture.intake).toHaveBeenCalledOnce(); expect(button(CREATE).disabled).toBe(true);
    expect(container.textContent).not.toContain("Product added to the meal and your library");
    await act(async () => pending.resolve({ outcomes: { mealAdded: true } }));
    expect(container.textContent).toContain("Product added to the meal and your library");
  });

  it("retains manual grams and nutrition when the existing form is hidden and reopened", async () => {
    fixture.lookup.mockResolvedValueOnce(null);
    await render(); await type(GRAMS, "175"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    await type(PRODUCT_NAME, FIRST_NAME); await type("Kcal per 100 g", "230");
    await click("Hide form"); await click("Fill manually");
    expect(input(PRODUCT_NAME).value).toBe(FIRST_NAME); expect(input("Kcal per 100 g").value).toBe("230");
    expect(input(GRAMS).value).toBe("175"); expect(fixture.intake).not.toHaveBeenCalled();
  });

  it("locks catalog retries to one owner-bound request without logging food again", async () => {
    fixture.lookup.mockResolvedValueOnce(null);
    fixture.intake.mockResolvedValueOnce({ outcomes: { mealAdded: true }, catalog: { failed: true } });
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    await type(PRODUCT_NAME, FIRST_NAME); await click(CREATE);
    const pending = deferred<void>(); fixture.catalog.mockReturnValueOnce(pending.promise);
    const retry = button("Try again"); await act(async () => { retry.click(); retry.click(); });
    expect(fixture.catalog).toHaveBeenCalledOnce(); expect(fixture.catalog.mock.calls[0]![1]).toMatchObject({ ownerUserId: OWNER });
    expect(fixture.catalog.mock.calls[0]![0].requestId).toBe(fixture.intake.mock.calls[0]![1].idempotencyKey);
    expect(fixture.intake).toHaveBeenCalledOnce(); await act(async () => pending.resolve(undefined));
    expect(container.textContent).toContain("Shared catalog accepted the product for moderation.");
  });
  it.each([false, true])("refuses an old catalog retry without replaying intake (relogin=%s)", async (same) => {
    fixture.lookup.mockResolvedValueOnce(null);
    fixture.intake.mockResolvedValueOnce({ outcomes: { mealAdded: true }, catalog: { failed: true } });
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    await type(PRODUCT_NAME, FIRST_NAME); await click(CREATE); transitionOwner(same); await click("Try again");
    expect(fixture.catalog).not.toHaveBeenCalled(); expect(fixture.intake).toHaveBeenCalledOnce();
  });

  it.each([false, true])("refuses an old manual draft before intake (relogin=%s)", async (same) => {
    fixture.lookup.mockResolvedValueOnce(null);
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    await type(PRODUCT_NAME, FIRST_NAME); transitionOwner(same); await click(CREATE);
    expect(fixture.intake).not.toHaveBeenCalled();
  });

  it.each(["replaced", "invalid", "leave", OTHER_ACCOUNT])("does not apply an obsolete package file read after %s", async (reason) => {
    const readers: Reader[] = [];
    class Reader extends EventTarget {
      result: string | null = null;
      abort = vi.fn();
      readAsDataURL = vi.fn();
      constructor() { super(); readers.push(this); }
    }
    vi.stubGlobal("FileReader", Reader); fixture.lookup.mockResolvedValueOnce(null);
    await render(); await type(GRAMS, "100"); await type("Barcode", FIRST_CODE); await click(SEARCH);
    const choose = (type = "image/png") => act(async () => {
      const field = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(field, "files", { configurable: true, value: [new File(["package"], "package.png", { type })] });
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await choose(); expect(readers).toHaveLength(1);
    if (reason === "replaced") await choose();
    else if (reason === "invalid") await choose("text/plain");
    else if (reason === "leave") await leave();
    else transitionOwner();
    if (reason !== OTHER_ACCOUNT) expect(readers[0]!.abort).toHaveBeenCalled();
    await act(async () => { readers[0]!.result = "data:image/png;base64,AA=="; readers[0]!.dispatchEvent(new Event("load")); });
    if (reason !== "leave") expect(input("Photo / package URL").value).toBe("");
    expect(fixture.intake).not.toHaveBeenCalled();
  });
});
