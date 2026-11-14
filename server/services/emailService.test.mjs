import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmailService } from "./emailService.mjs";

const createConfig = (overrides = {}) => ({
  resendApiKey: "test-resend-key",
  emailFromAddress: "hello@smart-nutrition.club",
  emailFromName: "Smart Nutrition",
  appBaseUrl: "https://smart-nutrition.club",
  ...overrides,
});

const createResendClient = (send) => ({
  emails: {
    send,
  },
});

const createLogger = () => ({
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
});

const createFetchResponse = ({ ok = true, status = 200, payload = {} } = {}) => ({
  ok,
  status,
  statusText: ok ? "OK" : "Bad Request",
  json: vi.fn(async () => payload),
});

const createService = ({
  send = vi.fn(),
  config,
  logger = createLogger(),
  fetchImpl = vi.fn(),
  providerTimeoutMs,
  wait = vi.fn(),
} = {}) => ({
  logger,
  wait,
  service: createEmailService({
    config: config ?? createConfig(),
    logger,
    resendClient: createResendClient(send),
    fetchImpl,
    retryDelaysMs: [0, 0, 0],
    providerTimeoutMs,
    wait,
  }),
});

describe("email service", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("passes the timeout signal and stable idempotency header through the installed Resend SDK", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url, { signal }) => new Promise((_resolveFetch, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);
    const service = createEmailService({ config: createConfig(), logger: createLogger(),
      providerTimeoutMs: 8000, retryDelaysMs: [0, 0, 0], wait: vi.fn() });
    const pending = service.sendRegistrationVerificationEmail({
      to: "registration@example.test", name: "QA",
      verificationUrl: "https://app.example.test/verify-email?token=fixture", expiresAt: new Date(),
    });
    await vi.advanceTimersByTimeAsync(24_000);
    await expect(pending).resolves.toMatchObject({ ok: false, attempts: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const keys = fetchMock.mock.calls.map((call) => call[1].headers.get("Idempotency-Key"));
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds Resend timeouts and reuses one idempotency key across retries", async () => {
    vi.useFakeTimers();
    const send = vi.fn((_payload, { signal }) => new Promise((resolveSend) => {
      signal.addEventListener("abort", () => resolveSend({
        data: null, error: { name: "application_error", statusCode: null },
      }), { once: true });
    }));
    const { service } = createService({ send, providerTimeoutMs: 8000 });
    const result = service.sendRegistrationVerificationEmail({
      to: "registration@example.test", name: "QA",
      verificationUrl: "https://app.example.test/verify-email?token=fixture",
      expiresAt: new Date(),
    });
    await vi.advanceTimersByTimeAsync(24_000);
    await expect(result).resolves.toMatchObject({ ok: false, code: "EMAIL_SEND_FAILED", attempts: 3 });
    expect(send).toHaveBeenCalledTimes(3);
    const options = send.mock.calls.map((call) => call[1]);
    expect(options.every((option) => option.signal.aborted)).toBe(true);
    expect(new Set(options.map((option) => option.idempotencyKey)).size).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("sends a successful email once", async () => {
    const send = vi.fn().mockResolvedValue({
      data: { id: "email-1" },
      error: null,
    });
    const { service } = createService({ send });

    await expect(
      service.sendPasswordResetEmail({
        to: "user@example.com",
        name: "User",
        resetUrl: "https://smart-nutrition.club/reset-password?token=secret",
        expiresAt: new Date("2026-06-07T12:00:00.000Z"),
      })
    ).resolves.toEqual({
      ok: true,
      messageId: "email-1",
      attempts: 1,
    });

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("uses Brevo as the primary transactional provider when configured", async () => {
    const send = vi.fn();
    const fetchImpl = vi.fn(async () =>
      createFetchResponse({ payload: { messageId: "brevo-email-1" } })
    );
    const { service } = createService({
      send,
      fetchImpl,
      config: createConfig({ brevoApiKey: "brevo-key" }),
    });

    await expect(
      service.sendRegistrationVerificationEmail({
        to: "user@example.com",
        name: "User",
        verificationUrl: "https://smart-nutrition.club/verify-email?token=secret",
        expiresAt: new Date("2026-06-07T12:00:00.000Z"),
      })
    ).resolves.toEqual({
      ok: true,
      provider: "brevo",
      messageId: "brevo-email-1",
      attempts: 1,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.brevo.com/v3/smtp/email",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "api-key": "brevo-key",
          "Content-Type": "application/json",
        }),
        signal: expect.any(AbortSignal),
      })
    );
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({
      sender: {
        email: "hello@smart-nutrition.club",
        name: "Smart Nutrition",
      },
      to: [{ email: "user@example.com" }],
      subject: "Confirm your Smart Nutrition email",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("falls back to Resend when Brevo transactional delivery fails", async () => {
    const send = vi.fn().mockResolvedValue({
      data: { id: "resend-email-1" },
      error: null,
    });
    const fetchImpl = vi.fn(async () =>
      createFetchResponse({
        ok: false,
        status: 400,
        payload: { code: "invalid_parameter", message: "Brevo rejected payload" },
      })
    );
    const logger = createLogger();
    const { service } = createService({
      send,
      fetchImpl,
      logger,
      config: createConfig({ brevoApiKey: "brevo-key" }),
    });

    await expect(
      service.sendPasswordResetEmail({
        to: "user@example.com",
        name: "User",
        resetUrl: "https://smart-nutrition.club/reset-password?token=secret",
        expiresAt: new Date("2026-06-07T12:00:00.000Z"),
      })
    ).resolves.toEqual({
      ok: true,
      messageId: "resend-email-1",
      attempts: 1,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      "[email] falling back to resend transactional delivery",
      expect.objectContaining({
        provider: "resend",
        previousProvider: "brevo",
        previousCode: "BREVO_SEND_FAILED",
      })
    );
  });

  it("retries transient Brevo failures before falling back to Resend reserve", async () => {
    const send = vi.fn().mockResolvedValue({
      data: { id: "resend-email-2" },
      error: null,
    });
    const fetchImpl = vi.fn(async () =>
      createFetchResponse({
        ok: false,
        status: 503,
        payload: { code: "service_unavailable", message: "Brevo unavailable" },
      })
    );
    const logger = createLogger();
    const wait = vi.fn();
    const { service } = createService({
      send,
      fetchImpl,
      logger,
      wait,
      config: createConfig({ brevoApiKey: "brevo-key" }),
    });

    const result = await service.sendRegistrationVerificationEmail({
      to: "user@example.com",
      name: "User",
      verificationUrl: "https://smart-nutrition.club/verify-email?token=secret",
      expiresAt: new Date("2026-06-07T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: true,
      messageId: "resend-email-2",
      attempts: 1,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      "[email] brevo delivery failed",
      expect.objectContaining({
        provider: "brevo",
        status: 503,
        code: "service_unavailable",
        message: "Brevo unavailable",
        attempts: 3,
      })
    );
    expect(logger.warn).toHaveBeenCalledWith(
      "[email] falling back to resend transactional delivery",
      expect.objectContaining({
        provider: "resend",
        previousProvider: "brevo",
        previousCode: "BREVO_SEND_FAILED",
      })
    );
  });

  it("reports Brevo success after transient retry without using Resend", async () => {
    const send = vi.fn();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        createFetchResponse({
          ok: false,
          status: 503,
          payload: { code: "service_unavailable", message: "Brevo warming up" },
        })
      )
      .mockResolvedValueOnce(
        createFetchResponse({ payload: { messageId: "brevo-email-2" } })
      );
    const wait = vi.fn();
    const { service } = createService({
      send,
      fetchImpl,
      wait,
      providerTimeoutMs: 1200,
      config: createConfig({ brevoApiKey: "brevo-key" }),
    });

    const result = await service.sendPasswordResetEmail({
      to: "user@example.com",
      name: "User",
      resetUrl: "https://smart-nutrition.club/reset-password?token=secret",
      expiresAt: new Date("2026-06-07T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: true,
      provider: "brevo",
      messageId: "brevo-email-2",
      attempts: 2,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(wait).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("retries transient provider failures and then succeeds", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { statusCode: 503, code: "service_unavailable", message: "Provider busy" },
      })
      .mockResolvedValueOnce({
        data: null,
        error: { statusCode: 429, code: "rate_limited", message: "Retry later" },
      })
      .mockResolvedValueOnce({
        data: { id: "email-2" },
        error: null,
      });
    const logger = createLogger();
    const { service } = createService({ send, logger });

    const result = await service.sendRegistrationVerificationEmail({
      to: "user@example.com",
      name: "User",
      verificationUrl: "https://smart-nutrition.club/verify-email?token=secret",
      expiresAt: new Date("2026-06-07T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: true,
      messageId: "email-2",
      attempts: 3,
    });
    expect(send).toHaveBeenCalledTimes(3);
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(logger.error.mock.calls[0][1]).toMatchObject({
      provider: "resend",
      status: 503,
      code: "service_unavailable",
      message: "Provider busy",
      transient: true,
      attempt: 1,
      maxAttempts: 3,
      willRetry: true,
    });
  });

  it("sends partner invite email with code, link, and scoped privacy copy", async () => {
    const send = vi.fn().mockResolvedValue({
      data: { id: "partner-email-1" },
      error: null,
    });
    const { service } = createService({ send });

    const result = await service.sendPartnerInviteEmail({
      to: "partner@example.com",
      inviterName: "Anna",
      inviteUrl: "https://smart-nutrition.club/partner-invite?code=SN-ABC123",
      code: "SN-ABC123",
      expiresAt: new Date("2026-06-07T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: true,
      messageId: "partner-email-1",
      attempts: 1,
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["partner@example.com"],
        subject: "Join your Smart Nutrition family space",
        text: expect.stringContaining("SN-ABC123"),
        html: expect.stringContaining("SN-ABC123"),
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal), idempotencyKey: expect.any(String) })
    );
    expect(send.mock.calls[0][0].text).toContain("private profile data are not shared");
  });

  it("returns EMAIL_SEND_FAILED after max attempts for repeated transient failures", async () => {
    const send = vi.fn().mockResolvedValue({
      data: null,
      error: { statusCode: 503, code: "service_unavailable", message: "Provider down" },
    });
    const logger = createLogger();
    const { service } = createService({ send, logger });

    const result = await service.sendPasswordResetEmail({
      to: "user@example.com",
      name: "User",
      resetUrl: "https://smart-nutrition.club/reset-password?token=secret",
      expiresAt: new Date("2026-06-07T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: false,
      code: "EMAIL_SEND_FAILED",
      attempts: 3,
    });
    expect(send).toHaveBeenCalledTimes(3);
    expect(logger.error).toHaveBeenCalledWith(
      "[email] delivery failed",
      expect.objectContaining({
        provider: "resend",
        status: 503,
        code: "service_unavailable",
        message: "Provider down",
        attempts: 3,
      })
    );
  });

  it("returns EMAIL_NOT_CONFIGURED without retrying", async () => {
    const send = vi.fn();
    const service = createEmailService({
      config: createConfig({ resendApiKey: "", emailFromAddress: "" }),
      logger: createLogger(),
      resendClient: null,
      retryDelaysMs: [0, 0, 0],
      wait: vi.fn(),
    });

    const result = await service.sendRegistrationVerificationEmail({
      to: "user@example.com",
      name: "User",
      verificationUrl: "https://smart-nutrition.club/verify-email?token=secret",
      expiresAt: new Date("2026-06-07T12:00:00.000Z"),
    });

    expect(result).toEqual({
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
    });
    expect(send).not.toHaveBeenCalled();
    expect(service.getStatus()).toMatchObject({
      configured: false,
      provider: "resend",
      fromAddress: null,
      fromName: "Smart Nutrition",
      retryEnabled: true,
      maxAttempts: 3,
    });
  });
});
