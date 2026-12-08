export const CONSENT_COOKIE = 'beltusConsent';
export const VISITOR_COOKIE = 'beltusVisitor';
export const DEFAULT_VISITOR_POLICY_VERSION = '2026-12-visitor-v1';
export const VISITOR_GEO_HEADERS = ['x-beltus-country', 'x-beltus-geo-proof'];
export const CONSENT_MAX_AGE = 180 * 24 * 60 * 60 * 1000;
export const DEFAULT_POLICY_VERSION = '2026-12-v1';
export const OPTIONAL_CATEGORIES = ['analytics', 'performance', 'marketing'];
export const SOURCES = ['direct', 'search', 'social', 'referral', 'internal'];
export const NO_OPTIONAL = Object.freeze({ analytics: false, performance: false, marketing: false });
export const ALL_OPTIONAL = Object.freeze({ analytics: true, performance: true, marketing: true });

const publicPages = [
  '/', '/about', '/blog', '/careers', '/contact', '/portfolio', '/prices',
  '/privacy-policy', '/services', '/terms',
  '/services/web-design-development', '/services/seo', '/services/digital-marketing',
  '/services/lead-generation', '/services/custom-software',
];

export const PAGE_BUCKETS = [...publicPages, '/blog/[article]', '/portfolio/[project]'];

export function pageBucket(pathname) {
  const path = pathname.replace(/\/$/, '') || '/';
  if (publicPages.includes(path)) return path;
  if (/^\/blog\/[a-z0-9-]{1,160}$/.test(path)) return '/blog/[article]';
  if (/^\/portfolio\/[a-z0-9-]{1,160}$/.test(path)) return '/portfolio/[project]';
  return null;
}

export function referrerCategory(value, origin) {
  if (!value) return 'direct';
  try {
    const referrer = new URL(value);
    const host = referrer.hostname;
    if (referrer.origin === origin) return 'internal';
    if (/^(www\.)?(google\.[a-z]{2,3}(\.[a-z]{2})?|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/.test(host)) return 'search';
    if (/(^|\.)(facebook\.com|instagram\.com|linkedin\.com|reddit\.com|youtube\.com|x\.com|t\.co)$/.test(host)) return 'social';
    return 'referral';
  } catch {
    return 'direct';
  }
}

export function aggregateStatsEnabled(env) {
  return (env.WEBSITE_AGGREGATE_STATS_ENABLED === true || env.WEBSITE_AGGREGATE_STATS_ENABLED === 'true')
    && Boolean(env.WEBSITE_ANALYTICS_INTERNAL_KEY?.length >= 32)
    && env.WEBSITE_AGGREGATE_NOTICE_VERSION === (env.WEBSITE_CONSENT_POLICY_VERSION || DEFAULT_POLICY_VERSION);
}
