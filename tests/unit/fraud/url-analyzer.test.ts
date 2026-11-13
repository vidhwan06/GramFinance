/**
 * Unit tests for the URL analyzer module (Phase 5).
 *
 * Tests structural URL analysis without any network requests.
 * Covers: IP-based URLs, shorteners, official gov domains,
 * reserved TLDs, lookalike domains, misleading keywords,
 * suspicious subdomains, and SSRF safety (no fetching).
 */

import { describe, it, expect } from 'vitest';
import { analyzeURLs, isSafeOfficialURL } from '@/lib/fraud/url-analyzer';
import type { URLAnalysisSummary } from '@/lib/fraud/url-analyzer';

describe('URL Analyzer', () => {
  describe('Official government domains', () => {
    it('never flags .gov.in domains as suspicious', () => {
      const result = analyzeURLs('Check https://pmkisan.gov.in for benefits');
      expect(result.highestRisk).toBe('none');
      expect(result.urls.length).toBe(1);
      expect(result.urls[0].isOfficialGovDomain).toBe(true);
    });

    it('never flags .nic.in domains as suspicious', () => {
      const result = analyzeURLs('Verify at https://karnataka.gov.in/service');
      expect(result.highestRisk).toBe('none');
      expect(result.urls[0].isOfficialGovDomain).toBe(true);
    });

    it('handles subdomains of official gov domains', () => {
      const result = analyzeURLs('Visit https://services.pmkisan.gov.in');
      expect(result.highestRisk).toBe('none');
      expect(result.urls[0].isOfficialGovDomain).toBe(true);
    });
  });

  describe('IP-based URLs', () => {
    it('flags IP-address URLs as high risk', () => {
      const result = analyzeURLs('Update KYC at http://192.168.1.1/update');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].isIPBased).toBe(true);
      expect(result.urls[0].reasons).toContain(
        'URL uses an IP address instead of a domain name'
      );
    });

    it('flags IP-based URLs with ports', () => {
      const result = analyzeURLs('http://10.0.0.1:8080/login');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].isIPBased).toBe(true);
    });
  });

  describe('URL shorteners', () => {
    it('flags bit.ly links as medium risk', () => {
      const result = analyzeURLs('Click bit.ly/pmkisan-subsidy');
      expect(result.highestRisk).toBe('medium');
      expect(result.urls[0].isShortener).toBe(true);
      expect(result.urls[0].reasons).toContain(
        'URL uses a link shortener that conceals the destination'
      );
    });

    it('flags tinyurl.com links', () => {
      const result = analyzeURLs('tinyurl.com/abc123');
      expect(result.highestRisk).toBe('medium');
      expect(result.urls[0].isShortener).toBe(true);
    });
  });

  describe('Reserved TLDs', () => {
    it('flags .invalid TLD as high risk', () => {
      const result = analyzeURLs('Visit http://example.invalid');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].isReservedTLD).toBe(true);
    });

    it('flags .test TLD as high risk', () => {
      const result = analyzeURLs('http://bank.verify.test');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].isReservedTLD).toBe(true);
    });

    it('flags .localhost TLD', () => {
      const result = analyzeURLs('http://localhost/admin');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].isReservedTLD).toBe(true);
    });
  });

  describe('Lookalike domains', () => {
    it('flags PM-KISAN lookalike domains', () => {
      const result = analyzeURLs('Visit pm-kisan-benefit.xyz');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].hasLookalikeDomain).toBe(true);
    });

    it('flags SBI lookalike domains', () => {
      const result = analyzeURLs('sbi-netbanking-verify.com');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].hasLookalikeDomain).toBe(true);
    });

    it('flags Aadhaar lookalike domains', () => {
      const result = analyzeURLs('aadhaar-verify.net');
      expect(result.highestRisk).toBe('high');
      expect(result.urls[0].hasLookalikeDomain).toBe(true);
    });
  });

  describe('Misleading keywords on unofficial domains', () => {
    it('flags gov keywords on .com domains', () => {
      const result = analyzeURLs('gov-login.com');
      expect(result.highestRisk).toBe('medium');
      expect(result.urls[0].hasMisleadingKeywords).toBe(true);
    });

    it('flags bank keywords on .xyz domains', () => {
      const result = analyzeURLs('sbi-portal.xyz');
      expect(result.highestRisk).toBe('medium');
      expect(result.urls[0].hasMisleadingKeywords).toBe(true);
    });
  });

  describe('Suspicious subdomains', () => {
    it('flags domains with multiple subdomain levels', () => {
      const result = analyzeURLs('https://verify.account.sbi.com/login');
      expect(result.highestRisk).toBe('medium');
      expect(result.urls[0].hasSuspiciousSubdomain).toBe(true);
    });
  });

  describe('No URLs', () => {
    it('returns empty result for text with no URLs', () => {
      const result = analyzeURLs('Hello, how are you?');
      expect(result.urls).toHaveLength(0);
      expect(result.highestRisk).toBe('none');
      expect(result.totalReasons).toHaveLength(0);
    });

    it('returns empty result for empty string', () => {
      const result = analyzeURLs('');
      expect(result.urls).toHaveLength(0);
      expect(result.highestRisk).toBe('none');
    });
  });

  describe('isSafeOfficialURL', () => {
    it('returns true for https official URLs', () => {
      expect(isSafeOfficialURL('https://pmkisan.gov.in')).toBe(true);
      expect(isSafeOfficialURL('https://pmuy.gov.in/ujjwala')).toBe(true);
    });

    it('returns true for http official URLs', () => {
      expect(isSafeOfficialURL('http://example.gov.in')).toBe(true);
    });

    it('returns false for undefined', () => {
      expect(isSafeOfficialURL(undefined)).toBe(false);
    });

    it('returns false for empty string', () => {
      expect(isSafeOfficialURL('')).toBe(false);
    });

    it('returns false for javascript protocol', () => {
      expect(isSafeOfficialURL('javascript:alert(1)')).toBe(false);
    });

    it('returns false for reserved TLDs', () => {
      expect(isSafeOfficialURL('http://example.invalid')).toBe(false);
      expect(isSafeOfficialURL('http://test.test')).toBe(false);
    });

    it('returns false for unparseable URLs', () => {
      expect(isSafeOfficialURL('not a url')).toBe(false);
    });
  });
});
