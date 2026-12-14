import {
  describeBackendDriftHint,
  describeBackendHealth,
  describeCorsResponse,
  hasExposedRequestId,
  isRenderCloudHealth,
} from "./liveAuditDiagnostics.mjs";

const defaultAppUrl = "https://www.smart-nutrition.club";
const defaultApiUrl = "https://smart-nutrition-sk5r.onrender.com";
const requestTimeoutMs = 12_000;

const routeHeavyVendorPrefixes = [
  "analytics-vendor-",
  "browser-image-compression-",
  "capacitor-vendor-",
  "firebase-vendor-",
  "markdown-vendor-",
  "react-three-vendor-",
  "scanner-vendor-",
  "three-core-vendor-",
];

const protectedSitemapFragments = [
  "/admin",
  "/app",
  "/assistant",
  "/community",
  "/dashboard",
  "/meal-builder",
  "/meals",
  "/onboarding",
  "/profile",
  "/progress",
  "/settings",
  "/verify-email",
  "/reset-password",
  "token=",
];

const checks = [];

const normalizeOrigin = (value) => String(value || "").replace(/\/+$/, "");
const readOriginList = (value, fallback) => {
  const origins = String(value || "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);

  return [...new Set(origins.length > 0 ? origins : fallback)];
};
const appOrigin = normalizeOrigin(
  process.env.SMART_NUTRITION_LIVE_APP_URL || defaultAppUrl
);
const trustedAppOrigins = readOriginList(
  process.env.SMART_NUTRITION_LIVE_APP_ORIGINS,
  [appOrigin, "https://www.smart-nutrition.club", "https://smart-nutrition.club"]
);
const apiOrigin = normalizeOrigin(
  process.env.SMART_NUTRITION_LIVE_API_URL || defaultApiUrl
);

const joinUrl = (origin, pathname) =>
  `${origin}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;

const addCheck = (label, pass, detail) => {
  checks.push({ label, pass, detail });
};

const fetchWithTimeout = async (url, options = {}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    return await fetch(url, {
      redirect: "follow",
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
};

const readText = async (response) => {
  try {
    return await response.text();
  } catch {
    return "";
  }
};

const readJson = async (response) => {
  const body = await readText(response);

  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
};

const collectInitialJavaScriptAssets = (html) => {
  const assets = new Set();
  const scriptPattern = /<script[^>]+src="\/assets\/([^"]+\.js)"/g;
  const modulePreloadPattern =
    /<link[^>]+rel="modulepreload"[^>]+href="\/assets\/([^"]+\.js)"/g;

  for (const match of html.matchAll(scriptPattern)) {
    assets.add(match[1]);
  }

  for (const match of html.matchAll(modulePreloadPattern)) {
    assets.add(match[1]);
  }

  return [...assets].sort((left, right) => left.localeCompare(right));
};

const inspectFrontend = async () => {
  const response = await fetchWithTimeout(joinUrl(appOrigin, "/"));
  const html = await readText(response);

  addCheck(
    "live frontend root returns HTML",
    response.ok && /<!doctype html>/i.test(html),
    `${joinUrl(appOrigin, "/")} must return the deployed Vercel app HTML.`
  );

  addCheck(
    "live frontend has canonical production URL",
    html.includes('<link rel="canonical" href="https://www.smart-nutrition.club/"'),
    "Landing HTML must keep the canonical https://www.smart-nutrition.club/ URL."
  );

  addCheck(
    "live frontend exposes PWA manifest",
    html.includes('rel="manifest"') &&
      html.includes("/manifest.webmanifest"),
    "Landing HTML must link the deployed PWA manifest."
  );

  const initialAssets = collectInitialJavaScriptAssets(html);
  addCheck(
    "live frontend has initial JavaScript assets",
    initialAssets.length > 0,
    "Vercel HTML must reference deployed JavaScript assets."
  );

  const routeHeavyInitialAssets = initialAssets.filter((asset) =>
    routeHeavyVendorPrefixes.some((prefix) => asset.startsWith(prefix))
  );
  addCheck(
    "live initial payload excludes route-heavy vendors",
    routeHeavyInitialAssets.length === 0,
    `Scanner, photo, markdown, analytics, native, and 3D vendors must stay route-lazy. Found: ${routeHeavyInitialAssets.join(", ") || "none"}.`
  );

  await Promise.all(
    initialAssets.map(async (asset) => {
      const assetResponse = await fetchWithTimeout(joinUrl(appOrigin, `/assets/${asset}`));
      addCheck(
        `live initial asset resolves: ${asset}`,
        assetResponse.ok,
        `/assets/${asset} must return 200 from the deployed frontend.`
      );
    })
  );
};

const inspectSeoDiscovery = async () => {
  const robotsResponse = await fetchWithTimeout(joinUrl(appOrigin, "/robots.txt"));
  const robotsText = await readText(robotsResponse);

  addCheck(
    "live robots.txt returns 200",
    robotsResponse.ok,
    "robots.txt must be reachable for crawler discovery."
  );

  addCheck(
    "live robots points to canonical sitemap and blocks protected routes",
    robotsText.includes("Sitemap: https://www.smart-nutrition.club/sitemap.xml") &&
      robotsText.includes("Sitemap: https://www.smart-nutrition.club/sitemap-images.xml") &&
      robotsText.includes("Allow: /llms.txt") &&
      robotsText.includes("Allow: /ai.txt") &&
      robotsText.includes("Disallow: /admin") &&
      robotsText.includes("Disallow: /verify-email") &&
      robotsText.includes("Disallow: /reset-password") &&
      robotsText.includes("Disallow: /*?token="),
    "robots.txt must advertise text/image/AI discovery files while blocking protected/token routes."
  );

  const sitemapResponse = await fetchWithTimeout(joinUrl(appOrigin, "/sitemap.xml"));
  const sitemapText = await readText(sitemapResponse);

  addCheck(
    "live sitemap.xml returns 200",
    sitemapResponse.ok,
    "sitemap.xml must be reachable for crawler discovery."
  );

  addCheck(
    "live sitemap lists only public canonical routes",
    sitemapText.includes("<loc>https://www.smart-nutrition.club/</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/uk.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/pl.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/en.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/ru.html</loc>") &&
      sitemapText.includes('hreflang="uk" href="https://www.smart-nutrition.club/uk.html"') &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/ai-nutrition-companion.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/meal-planner.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/barcode-scanner.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/photo-meal-recognition.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/hydration-tracker.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/family-wellness.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/telegram-nutrition-assistant.html</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/register</loc>") &&
      sitemapText.includes("<loc>https://www.smart-nutrition.club/login</loc>") &&
      protectedSitemapFragments.every((fragment) => !sitemapText.includes(fragment)),
    "sitemap.xml must include public entry routes and exclude protected or token routes."
  );

  const imageSitemapResponse = await fetchWithTimeout(
    joinUrl(appOrigin, "/sitemap-images.xml")
  );
  const imageSitemapText = await readText(imageSitemapResponse);

  addCheck(
    "live image sitemap exposes public brand imagery",
    imageSitemapResponse.ok &&
      imageSitemapText.includes("<image:loc>https://www.smart-nutrition.club/og.png</image:loc>") &&
      imageSitemapText.includes("<image:loc>https://www.smart-nutrition.club/icon-512.png</image:loc>") &&
      protectedSitemapFragments.every((fragment) => !imageSitemapText.includes(fragment)),
    "sitemap-images.xml must be reachable and must not list protected app routes."
  );

  const llmsResponse = await fetchWithTimeout(joinUrl(appOrigin, "/llms.txt"));
  const llmsText = await readText(llmsResponse);
  const aiResponse = await fetchWithTimeout(joinUrl(appOrigin, "/ai.txt"));
  const aiText = await readText(aiResponse);

  addCheck(
    "live AI discovery files describe public product only",
    llmsResponse.ok &&
      aiResponse.ok &&
      /^# Smart Nutrition\s*$/m.test(llmsText) &&
      llmsText.includes("Canonical site: [Smart Nutrition](https://www.smart-nutrition.club/)") &&
      llmsText.includes("Backend/cloud state is the source of truth") &&
      aiText.includes("LLM summary: https://www.smart-nutrition.club/llms.txt") &&
      protectedSitemapFragments.every((fragment) => !llmsText.includes(fragment)) &&
      protectedSitemapFragments.every((fragment) => !aiText.includes(fragment)),
    "llms.txt and ai.txt must be reachable and must not advertise protected app routes."
  );

  const manifestResponse = await fetchWithTimeout(
    joinUrl(appOrigin, "/manifest.webmanifest")
  );
  const manifest = await readJson(manifestResponse);
  const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];

  addCheck(
    "live manifest.webmanifest is valid PWA metadata",
    manifestResponse.ok &&
      String(manifest?.name || "").startsWith("Smart Nutrition") &&
      manifest?.id === "/" &&
      manifest?.start_url === "/" &&
      manifest?.scope === "/" &&
      icons.some((icon) => String(icon.sizes || "").includes("512x512")),
    "manifest.webmanifest must keep Smart Nutrition identity, id/start_url/scope, and a 512 icon."
  );
};

const inspectBackend = async () => {
  const healthResponse = await fetchWithTimeout(joinUrl(apiOrigin, "/api/health"));
  const health = await readJson(healthResponse);
  const healthText = JSON.stringify(health || {}).toLowerCase();
  const forbiddenHealthFragments = [
    "telegram",
    "openrouter",
    "groq",
    "google",
    "provider_order",
    "request",
    "warning",
    "limit",
    "keepalive",
    "databaseName".toLowerCase(),
  ];

  addCheck(
    "live backend health is sanitized and cloud-backed",
    healthResponse.ok && isRenderCloudHealth(health),
    `/api/health must expose only minimal public liveness state plus a safe Render deployment fingerprint for a cloud-backed deployment. (${describeBackendHealth(
      { response: healthResponse, health }
    )})${describeBackendDriftHint({ response: healthResponse, health })}`
  );

  addCheck(
    "live backend health does not expose diagnostics",
    forbiddenHealthFragments.every((fragment) => !healthText.includes(fragment)),
    "/api/health must not expose providers, Telegram, metrics, warnings, keepalive, limits, or database names."
  );

  const readyResponse = await fetchWithTimeout(joinUrl(apiOrigin, "/api/ready"));
  const ready = await readJson(readyResponse);
  const readyChecks = ready?.checks || {};

  addCheck(
    "live backend readiness is green",
    readyResponse.ok &&
      ready?.ok === true &&
      ready?.ready === true &&
      readyChecks.storage === true &&
      readyChecks.cache === true &&
      readyChecks.static === true &&
      readyChecks.email === true,
    "/api/ready must confirm storage, cache, static, and email readiness."
  );
};

const inspectCors = async () => {
  for (const trustedOrigin of trustedAppOrigins) {
    const trustedPreflight = await fetchWithTimeout(joinUrl(apiOrigin, "/api/health"), {
      method: "OPTIONS",
      headers: {
        Origin: trustedOrigin,
        "Access-Control-Request-Method": "GET",
      },
    });
    const trustedAllowOrigin = trustedPreflight.headers.get(
      "access-control-allow-origin"
    );
    const trustedAllowCredentials = trustedPreflight.headers.get(
      "access-control-allow-credentials"
    );

    addCheck(
      `live CORS preflight allows ${trustedOrigin} credentials`,
      [200, 204].includes(trustedPreflight.status) &&
        trustedAllowOrigin === trustedOrigin &&
        trustedAllowCredentials === "true",
      `Render backend must allow credentialed preflight requests from ${trustedOrigin}. (${describeCorsResponse(
        trustedPreflight
      )})`
    );

    const trustedGet = await fetchWithTimeout(joinUrl(apiOrigin, "/api/health"), {
      method: "GET",
      headers: {
        Origin: trustedOrigin,
      },
    });
    const trustedGetAllowOrigin = trustedGet.headers.get(
      "access-control-allow-origin"
    );
    const trustedGetAllowCredentials = trustedGet.headers.get(
      "access-control-allow-credentials"
    );

    addCheck(
      `live CORS response exposes diagnostics for ${trustedOrigin}`,
      trustedGet.ok &&
        trustedGetAllowOrigin === trustedOrigin &&
        trustedGetAllowCredentials === "true" &&
        hasExposedRequestId(trustedGet),
      `Render backend must expose browser-readable request-id diagnostics on actual credentialed responses from ${trustedOrigin}. (${describeCorsResponse(
        trustedGet
      )})`
    );
  }

  const untrustedOrigin = "https://example.invalid";
  const untrustedResponse = await fetchWithTimeout(joinUrl(apiOrigin, "/api/health"), {
    method: "OPTIONS",
    headers: {
      Origin: untrustedOrigin,
      "Access-Control-Request-Method": "GET",
    },
  });
  const untrustedAllowOrigin = untrustedResponse.headers.get(
    "access-control-allow-origin"
  );

  addCheck(
    "live CORS rejects untrusted credential origin",
    untrustedAllowOrigin !== untrustedOrigin,
    `Render backend must not reflect arbitrary origins for credentialed browser requests. (${describeCorsResponse(
      untrustedResponse
    )})`
  );
};

const main = async () => {
  await inspectFrontend();
  await inspectSeoDiscovery();
  await inspectBackend();
  await inspectCors();

  const failed = checks.filter((check) => !check.pass);

  if (failed.length > 0) {
    console.error("Smart Nutrition live production audit failed:");
    for (const check of failed) {
      console.error(`FAIL ${check.label}`);
      console.error(`     ${check.detail}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`Smart Nutrition live production audit passed: ${checks.length} checks.`);
};

main().catch((error) => {
  console.error("Smart Nutrition live production audit failed to run.");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
