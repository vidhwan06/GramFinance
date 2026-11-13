/**
 * URL and link analysis module (Phase 5).
 *
 * Performs safe, deterministic analysis of URLs found in user-submitted
 * content. Never executes or fetches user-provided URLs. Protects against
 * SSRF by only analyzing URL structure — no network requests are made.
 *
 * Detects:
 *   - Domain impersonation (typosquatting, lookalike domains)
 * *   - Suspicious subdomains
 *   - URL shorteners
 *   - Misleading domain names (gov/bank keywords on non-official TLDs)
 *   - IP-based URLs
 *   - Reserved/non-resolving TLDs (.invalid, .test, .example, .localhost)
 *
 * Does NOT claim a site is malicious without supporting evidence.
 * Does NOT claim a site is safe merely because no threat was found.
 */

/**
 * Result of URL analysis for a single URL.
 */export interface URLAnalysisResult {
  url: string;
  hostname: string;
  protocol: string;
  isIPBased: boolean;
  isShortener: boolean;
  isOfficialGovDomain: boolean;
  isReservedTLD: boolean;
  hasSuspiciousSubdomain: boolean;
  hasLookalikeDomain: boolean;
  hasMisleadingKeywords: boolean;
  riskLevel: 'none' | 'low' | 'medium' | 'high';
  reasons: string[];
}

/**
 * Result of analyzing all URLs in a text.
 */
export interface URLAnalysisSummary {
  urls: URLAnalysisResult[];
  highestRisk: 'none' | 'low' | 'medium' | 'high';
  totalReasons: string[];
}

/**
 * Official Indian government domains that must never be flagged as suspicious.
 */
const OFFICIAL_GOV_DOMAINS = /(?:^|\.)(?:gov\.in|nic\.in)$/i;

/**
 * Reserved, non-resolving TLDs that should never appear in legitimate links.
 */
const RESERVED_TLDS = ['.invalid', '.test', '.example', '.localhost'];

/**
 * Common URL shortener domains used to conceal destinations.
 */
const URL_SHORTENERS = [
  'bit.ly', 'tinyurl.com', 'is.gd', 'cutt.ly', 't.co', 'rb.gy', 'ow.ly',
  'bitly.com', 'rebrand.ly', 'shorturl.at', 'tiny.cc', 'cli.re',
];

/**
 * Keywords that suggest impersonation when found on non-official domains.
 */
const MISLEADING_KEYWORDS = [
  'gov', 'government', 'aadhaar', 'pan', 'upi', 'bank', 'sbi', 'hdfc', 'icici',
  'axis', 'kotak', 'pnb', 'canara', 'unionbank', 'baroda', 'india', 'bharat',
  'official', 'verify', 'verification', 'secure', 'login', 'account',
  'customer-care', 'customercare', 'helpline', 'support',
];

/**
 * Known typosquatting / lookalike patterns for major Indian brands.
 * Each entry: [legitimate brand, suspicious lookalike pattern].
 */
const LOOKALIKE_PATTERNS: Array<{ brand: string; pattern: RegExp }> = [
  { brand: 'SBI', pattern: /sbi[-_]?(net|online|banking|verify|login)/i },
  { brand: 'HDFC', pattern: /hdfc[-_]?(bank|net|online|verify|login)/i },
  { brand: 'ICICI', pattern: /icici[-_]?(bank|net|online|verify|login)/i },
  { brand: 'Axis', pattern: /axis[-_]?(bank|net|online|verify|login)/i },
  { brand: 'PM-KISAN', pattern: /pm[-_]?kisan[-_]?(benefit|status|installment|verify|claim)/i },
  { brand: 'PMUY', pattern: /pmuy[-_]?(subsidy|cylinder|connection|verify|claim)/i },
  { brand: 'Aadhaar', pattern: /aadhaar[-_]?(verify|update|download|status)/i },
  { brand: 'UPI', pattern: /upi[-_]?(pay|verify|collect|request|id)/i },
];

function isOfficialGovDomain(hostname: string): boolean {
  return OFFICIAL_GOV_DOMAINS.test(hostname.toLowerCase());
}

function isReservedTLD(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  // Check for exact hostname match (e.g., "localhost")
  if (RESERVED_TLDS.some((tld) => lower === tld.slice(1))) return true;
  // Check for TLD suffix (e.g., "example.invalid")
  return RESERVED_TLDS.some((tld) => lower.endsWith(tld));
}

function isShortener(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return URL_SHORTENERS.some((s) => lower === s || lower.endsWith('.' + s));
}

function isIPBased(hostname: string): boolean {
  // IPv4 dotted decimal
  const ipv4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;
  // IPv6 (simplified)
  const ipv6 = /^[0-9a-fA-F:]+$/;
  return ipv4.test(hostname) || (ipv6.test(hostname) && hostname.includes(':'));
}

function hasSuspiciousSubdomain(hostname: string): boolean {
  // Too many subdomain levels (e.g., a.b.c.d.example.com)
  const parts = hostname.split('.');
  if (parts.length <= 3) return false;

  // Check if any subdomain segment contains misleading keywords
  const subdomains = parts.slice(0, parts.length - 2);
  const lowerSubdomains = subdomains.join('.').toLowerCase();
  return MISLEADING_KEYWORDS.some((kw) => lowerSubdomains.includes(kw));
}

function hasLookalikeDomain(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return LOOKALIKE_PATTERNS.some((lp) => lp.pattern.test(lower));
}

function hasMisleadingKeywords(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return MISLEADING_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Extract candidate URLs from text without making any network requests.
 */
function extractCandidateURLs(text: string): string[] {
  const matches: string[] = [];

  // Standard http/https URLs
  const httpMatches = text.match(/https?:\/\/[^\s<>"',]+/gi);
  if (httpMatches) matches.push(...httpMatches);

  // Bare domains with common TLDs
  const bareMatches = text.match(
    /\b[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)*\.(?:com|net|org|xyz|top|tk|ml|ga|cf|biz|info|site|online|club|work|in)\b(?:\/[^\s<>"',]*)?/gi
  );
  if (bareMatches) matches.push(...bareMatches);

  // URL shorteners
  const shortMatches = text.match(
    /\b(?:bit\.ly|tinyurl\.com|is\.gd|cutt\.ly|t\.co|rb\.gy|ow\.ly|bitly\.com|rebrand\.ly|shorturl\.at|tiny\.cc|cli\.re)\/[^\s<>"',]+/gi
  );
  if (shortMatches) matches.push(...shortMatches);

  // Deduplicate: strip protocol from http URLs and remove bare domain duplicates
  const normalized = matches.map((m) => m.replace(/^https?:\/\//, ''));
  const unique = [...new Set(normalized)];

  // Re-add protocol for http URLs that have no bare domain equivalent
  return unique.map((u) => {
    const httpVersion = matches.find((m) => m.replace(/^https?:\/\//, '') === u);
    return httpVersion ?? u;
  });
}

/**
 * Analyze all URLs found in the given text.
 *
 * Never fetches or executes the URLs. Purely structural analysis.
 */
export function analyzeURLs(text: string): URLAnalysisSummary {
  const urls = extractCandidateURLs(text);
  const results: URLAnalysisResult[] = [];

  for (const url of urls) {
    const result = analyzeSingleURL(url);
    results.push(result);
  }

  // Determine highest risk across all URLs
  let highestRisk: URLAnalysisResult['riskLevel'] = 'none';
  const riskOrder: Record<string, number> = { none: 0, low: 1, medium: 2, high: 3 };

  for (const r of results) {
    if (riskOrder[r.riskLevel] > riskOrder[highestRisk]) {
      highestRisk = r.riskLevel;
    }
  }

  const totalReasons = results.flatMap((r) => r.reasons);

  return {
    urls: results,
    highestRisk,
    totalReasons: Array.from(new Set(totalReasons)),
  };
}

/**
 * Analyze a single URL structurally.
 */
function analyzeSingleURL(url: string): URLAnalysisResult {
  const result: URLAnalysisResult = {
    url,
    hostname: '',
    protocol: '',
    isIPBased: false,
    isShortener: false,
    isOfficialGovDomain: false,
    isReservedTLD: false,
    hasSuspiciousSubdomain: false,
    hasLookalikeDomain: false,
    hasMisleadingKeywords: false,
    riskLevel: 'none',
    reasons: [],
  };

  try {
    const cleanUrl = url.startsWith('http') ? url : `http://${url}`;
    const parsed = new URL(cleanUrl);
    result.hostname = parsed.hostname.toLowerCase();
    result.protocol = parsed.protocol;
  } catch {
    // Unparseable URL — treat as suspicious but don't over-claim
    result.riskLevel = 'medium';
    result.reasons.push('Unable to parse URL structure');
    return result;
  }

  const { hostname } = result;

  // Check official government domains first — never flag these
  if (isOfficialGovDomain(hostname)) {
    result.isOfficialGovDomain = true;
    result.riskLevel = 'none';
    return result;
  }

  result.isIPBased = isIPBased(hostname);
  result.isShortener = isShortener(hostname);
  result.isReservedTLD = isReservedTLD(hostname);
  result.hasSuspiciousSubdomain = hasSuspiciousSubdomain(hostname);
  result.hasLookalikeDomain = hasLookalikeDomain(hostname);
  result.hasMisleadingKeywords = hasMisleadingKeywords(hostname);

  // Build reasons
  if (result.isIPBased) {
    result.reasons.push('URL uses an IP address instead of a domain name');
  }
  if (result.isShortener) {
    result.reasons.push('URL uses a link shortener that conceals the destination');
  }
  if (result.isReservedTLD) {
    result.reasons.push('URL uses a reserved, non-resolving domain extension');
  }
  if (result.hasSuspiciousSubdomain) {
    result.reasons.push('Domain has suspicious subdomain structure');
  }
  if (result.hasLookalikeDomain) {
    result.reasons.push('Domain resembles a known brand or government scheme');
  }
  if (result.hasMisleadingKeywords && !result.isOfficialGovDomain) {
    result.reasons.push('Domain contains government/bank keywords on an unofficial domain');
  }

  // Determine risk level
  let riskScore = 0;
  if (result.isIPBased) riskScore += 5;
  if (result.isShortener) riskScore += 3;
  if (result.isReservedTLD) riskScore += 5;
  if (result.hasSuspiciousSubdomain) riskScore += 1;
  if (result.hasLookalikeDomain) riskScore += 5;
  if (result.hasMisleadingKeywords) riskScore += 3;

  if (riskScore >= 5) result.riskLevel = 'high';
  else if (riskScore >= 3) result.riskLevel = 'medium';
  else if (riskScore >= 1) result.riskLevel = 'low';
  else result.riskLevel = 'none';

  return result;
}

/**
 * Check if a scheme's official URL is safe to display.
 * Reuses the allowlist logic from schemes-service but standalone here.
 */
export function isSafeOfficialURL(url: string | undefined): boolean {
  if (!url || typeof url !== 'string' || url.length === 0) return false;

  try {
    const parsed = new URL(url);
    const allowed = new Set(['http:', 'https:']);
    if (!allowed.has(parsed.protocol)) return false;

    const host = parsed.hostname.toLowerCase();
    const reserved = ['.invalid', '.test', '.example', '.localhost'];
    if (reserved.some((tld) => host.endsWith(tld))) return false;

    return true;
  } catch {
    return false;
  }
}
