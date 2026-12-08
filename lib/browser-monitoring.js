let allowed = false;
let sdkPromise;
let browserSdk;

export function setPerformanceConsent(granted) {
  allowed = granted;
  browserSdk?.updateBrowserMonitoring(granted);
  if (!granted || !process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  sdkPromise ??= import('./browser-sentry').catch(() => {
    sdkPromise = undefined;
    return null;
  });
  void sdkPromise.then((sdk) => {
    if (sdk && allowed && !browserSdk) {
      sdk.startBrowserMonitoring(() => allowed);
      browserSdk = sdk;
    }
  }).catch(() => {});
}

export function trackRouterTransition(...args) {
  if (!allowed) return;
  void sdkPromise?.then((sdk) => {
    if (allowed && browserSdk) sdk?.trackTransition(...args);
  });
}
