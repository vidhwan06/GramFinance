/**
 * Scheme Recognition
 *
 * Deterministic identification of government schemes mentioned in user input.
 *
 * Uses the existing GramFinance scheme catalogue (active schemes only).
 * Matching is deterministic: exact name matching with normalization.
 * No fuzzy/AI matching is used.
 *
 * If the system is uncertain, it returns no scheme match.
 */

import type { RecognizedScheme } from './types';
import type { SchemeListItem } from '@/features/schemes/schemes-service';

const MAX_NAME_LENGTH = 200;

/** Common aliases/abbreviations mapped to canonical scheme names */
const SCHEME_ALIASES: Record<string, string[]> = {
  'PM-KISAN': [
    'PM KISAN',
    'Pradhan Mantri Kisan Samman Nidhi',
    'Pm Kisan',
    'Pradhan Mantri Kisan',
    'ಪಿಎಂ ಕಿಸಾನ್',
    'ಪಿಎಂ-ಕಿಸಾನ್',
    'ಪ್ರಧಾನ ಮಂತ್ರಿ ಕಿಸಾನ್ ಸಮ್ಮಾನ್ ನಿಧಿ',
    'ಪಿಎಂ ಕಿಸಾನ್ ಸಮ್ಮಾನ್ ನಿಧಿ',
  ],
  'PMUY': [
    'Pradhan Mantri Ujjwala Yojana',
    'Pm Ujjwala',
    'Ujjwala Yojana',
    'ಪಿಎಂ ಉಜ್ವಲ',
    'ಉಜ್ವಲ ಯೋಜನೆ',
    'ಪ್ರಧಾನ ಮಂತ್ರಿ ಉಜ್ವಲ ಯೋಜನೆ',
  ],
  'PM-VISHWAKARMA': [
    'Pradhan Mantri Vishwakarma',
    'Pm Vishwakarma',
    'Pm Vishwa Karma',
    'ಪಿಎಂ ವಿಶ್ವಕರ್ಮ',
    'ವಿಶ್ವಕರ್ಮ ಯೋಜನೆ',
    'ಪ್ರಧಾನ ಮಂತ್ರಿ ವಿಶ್ವಕರ್ಮ ಯೋಜನೆ',
  ],
  'GANGA KALYAN': [
    'Ganga Kalyan Yojana',
    'Ganga Kalyan Scheme',
    'ಗಂಗಾ ಕಲ್ಯಾಣ',
    'ಗಂಗಾ ಕಲ್ಯಾಣ ಯೋಜನೆ',
  ],
};

/**
 * Normalizes a scheme name for deterministic matching.
 * Preserves alphanumeric characters and Kannada script (U+0C80 to U+0CFF).
 */
function normalizeSchemeName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/[_\-\s]+/g, ' ')
    .replace(/[^a-z0-9\s\u0C80-\u0CFF]/g, '')
    .trim();
}

/**
 * Build a lookup map from normalized name to scheme data.
 */
function buildSchemeLookup(schemes: SchemeListItem[]): Map<string, SchemeListItem> {
  const lookup = new Map<string, SchemeListItem>();

  for (const scheme of schemes) {
    const normalizedEn = normalizeSchemeName(scheme.nameEn);
    if (normalizedEn.length > 0 && normalizedEn.length <= MAX_NAME_LENGTH) {
      if (!lookup.has(normalizedEn)) {
        lookup.set(normalizedEn, scheme);
      }
    }

    if (scheme.nameKn) {
      const normalizedKn = normalizeSchemeName(scheme.nameKn);
      if (normalizedKn.length > 0 && normalizedKn.length <= MAX_NAME_LENGTH) {
        if (!lookup.has(normalizedKn)) {
          lookup.set(normalizedKn, scheme);
        }
      }
    }
  }

  return lookup;
}

/**
 * Try to match a candidate word/token against known schemes.
 */
function matchToken(
  token: string,
  lookup: Map<string, SchemeListItem>
): SchemeListItem | null {
  const cleaned = token.replace(/[^a-z0-9\s\u0C80-\u0CFF]/g, '').toLowerCase().trim();
  if (cleaned.length < 2) return null;

  // Direct normalized match
  if (lookup.has(cleaned)) {
    return lookup.get(cleaned)!;
  }

  // Check alias matches
  for (const aliases of Object.values(SCHEME_ALIASES)) {
    for (const alias of aliases) {
      if (normalizeSchemeName(alias) === cleaned) {
        for (const [, scheme] of lookup) {
          if (
            normalizeSchemeName(scheme.nameEn) === normalizeSchemeName(alias) ||
            (scheme.nameKn && normalizeSchemeName(scheme.nameKn) === normalizeSchemeName(alias))
          ) {
            return scheme;
          }
        }
      }
    }
  }

  return null;
}

/**
 * Recognize schemes mentioned in user input text.
 *
 * Uses the existing GramFinance active scheme catalogue.
 * Only matches when confident — returns empty array for uncertain input.
 *
 * @param text The user input text (already normalized)
 * @param activeSchemes The list of active schemes from the database
 * @returns Array of recognized schemes, deduplicated by schemeId
 */
export function recognizeSchemes(
  text: string,
  activeSchemes: SchemeListItem[]
): RecognizedScheme[] {
  if (!text || activeSchemes.length === 0) return [];

  const lookup = buildSchemeLookup(activeSchemes);
  const seen = new Set<string>();
  const results: RecognizedScheme[] = [];

  // Match individual tokens (alphanumeric + Kannada)
  const tokens = text.split(/[^a-zA-Z0-9\u0C80-\u0CFF]+/).filter((w) => w.length >= 2);
  for (const token of tokens) {
    const scheme = matchToken(token, lookup);
    if (scheme && !seen.has(scheme.id)) {
      seen.add(scheme.id);
      results.push({
        schemeId: scheme.id,
        schemeCode: scheme.nameEn.replace(/\s+/g, '-').toUpperCase(),
        schemeName: scheme.nameEn,
        officialUrl: scheme.officialUrl,
        matchedText: scheme.nameEn,
      });
    }
  }

  // Also try matching full scheme names as substrings
  const normalizedText = text.toLowerCase().replace(/[_\-\s]+/g, ' ');
  for (const scheme of activeSchemes) {
    const normalizedName = normalizeSchemeName(scheme.nameEn);
    if (normalizedName.length >= 3 && normalizedText.includes(normalizedName)) {
      if (!seen.has(scheme.id)) {
        seen.add(scheme.id);
        results.push({
          schemeId: scheme.id,
          schemeCode: scheme.nameEn.replace(/\s+/g, '-').toUpperCase(),
          schemeName: scheme.nameEn,
          officialUrl: scheme.officialUrl,
          matchedText: scheme.nameEn,
        });
      }
    }

    if (scheme.nameKn) {
      const normalizedNameKn = normalizeSchemeName(scheme.nameKn);
      if (normalizedNameKn.length >= 3 && normalizedText.includes(normalizedNameKn)) {
        if (!seen.has(scheme.id)) {
          seen.add(scheme.id);
          results.push({
            schemeId: scheme.id,
            schemeCode: scheme.nameEn.replace(/\s+/g, '-').toUpperCase(),
            schemeName: scheme.nameEn,
            officialUrl: scheme.officialUrl,
            matchedText: scheme.nameKn,
          });
        }
      }
    }
  }

  // Match multi-word aliases (English and Kannada)
  const cleanedTextNoSpaces = normalizedText.replace(/\s+/g, '');
  for (const [canonical, aliases] of Object.entries(SCHEME_ALIASES)) {
    for (const alias of aliases) {
      const normalizedAlias = normalizeSchemeName(alias).replace(/\s/g, '');
      if (normalizedAlias.length >= 3 && cleanedTextNoSpaces.includes(normalizedAlias)) {
        // Look up the canonical name in the lookup
        const canonicalNormalized = normalizeSchemeName(canonical);
        const scheme = lookup.get(canonicalNormalized) ?? activeSchemes.find(
          (s) => normalizeSchemeName(s.nameEn) === canonicalNormalized ||
                 (s.nameKn && normalizeSchemeName(s.nameKn) === canonicalNormalized)
        );
        if (scheme && !seen.has(scheme.id)) {
          seen.add(scheme.id);
          results.push({
            schemeId: scheme.id,
            schemeCode: scheme.nameEn.replace(/\s+/g, '-').toUpperCase(),
            schemeName: scheme.nameEn,
            officialUrl: scheme.officialUrl,
            matchedText: alias,
          });
        }
      }
    }
  }

  return results;
}
