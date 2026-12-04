/**
 * Unit tests for the hybrid fraud detection engine.
 *
 * Tests the blending of deterministic signals with AI analysis,
 * URL analysis, and scheme-aware checking. Uses mocked AI responses
 * for deterministic, repeatable testing.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  runHybridFraudEngine,
  hybridToFraudCheckResult,
} from '@/lib/fraud/hybrid-engine';
import { analyzeWithAI } from '@/lib/fraud/ai-analyzer';
import type { AIFraudAnalysis } from '@/lib/fraud/ai-types';
import type { SchemeListItem } from '@/features/schemes/schemes-service';

// Mock the AI analyzer
vi.mock('@/lib/fraud/ai-analyzer', () => ({
  analyzeWithAI: vi.fn(),
}));

const mockSchemes: SchemeListItem[] = [
  {
    id: 'pm-kisan-id',
    nameEn: 'PM-KISAN',
    nameKn: 'ಪಿಎಂ-ಕಿಸಾನ್',
    descriptionEn: 'Income support of ₹6,000 per year to farmer families.',
    descriptionKn: 'ವರ್ಷಕ್ಕೆ ₹6,000 ಆದಾಯ ಬೆಂಬಲ.',
    targetGroups: ['farmer'],
    states: ['ALL'],
    lastVerified: '2026-09-30',
    status: 'active',
    officialUrl: 'https://pmkisan.gov.in',
  },
];

const mockAnalyzeWithAI = vi.mocked(analyzeWithAI);

/**
 * Default AI analysis supported by concrete evidence, so tests exercise the
 * credibility rules rather than accidentally passing on an empty object.
 */
function makeAIAnalysis(overrides: Partial<AIFraudAnalysis> = {}): AIFraudAnalysis {
  return {
    classification: 'HIGH_RISK',
    riskScore: 80,
    confidence: 85,
    summary: 'Potential fraud indicators found',
    techniques: [
      {
        technique: 'Impersonation',
        confidence: 85,
        evidence: 'The sender claims to represent an official body without verification.',
      },
    ],
    suspiciousExcerpts: [],
    recommendedActions: ['Verify through official channels'],
    missingInformation: [],
    externalVerificationNeeded: true,
    language: 'en',
    isUnsupportedLanguage: false,
    ...overrides,
  };
}

/** Text that no deterministic rule matches. */
const AI_ONLY_TEXT = 'Please confirm the meeting time for Tuesday.';

beforeEach(() => {
  vi.resetAllMocks();
});

describe('Hybrid Fraud Engine', () => {
  describe('Deterministic-only fallback (AI unavailable)', () => {
    it('uses deterministic results when AI is unavailable', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
        error: 'AI service not configured',
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'send me your otp now' },
        { activeSchemes: mockSchemes }
      );

      expect(result.aiAvailable).toBe(false);
      expect(result.aiAnalysis).toBeNull();
      expect(result.deterministicSignals.some((s) => s.code === 'OTP_REQUEST')).toBe(true);
      expect(result.hybridRiskScore).toBeGreaterThan(0);
      expect(result.hybridClassification).toBeDefined();
    });

    it('handles empty text with no signals', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: '' }
      );

      expect(result.deterministicRiskScore).toBe(0);
      expect(result.hybridRiskScore).toBe(0);
      expect(result.hybridClassification).toBe('INSUFFICIENT_EVIDENCE');
    });
  });

  describe('AI blending', () => {
    it('blends AI HIGH_RISK with deterministic signals', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: {
          classification: 'HIGH_RISK',
          riskScore: 80,
          confidence: 85,
          summary: 'Strong fraud indicators detected',
          techniques: [],
          suspiciousExcerpts: [],
          recommendedActions: ['Do not send money'],
          missingInformation: [],
          externalVerificationNeeded: true,
          language: 'en',
          isUnsupportedLanguage: false,
        },
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'send me your otp now' },
        { activeSchemes: mockSchemes }
      );

      expect(result.aiAvailable).toBe(true);
      expect(result.aiAnalysis?.classification).toBe('HIGH_RISK');
      expect(result.hybridRiskScore).toBeGreaterThanOrEqual(result.deterministicRiskScore);
      expect(result.hybridClassification).toBe('HIGH_RISK');
    });

    it('AI LOW_RISK does not override strong deterministic evidence', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: {
          classification: 'LOW_RISK',
          riskScore: 10,
          confidence: 90,
          summary: 'No fraud indicators',
          techniques: [],
          suspiciousExcerpts: [],
          recommendedActions: [],
          missingInformation: [],
          externalVerificationNeeded: false,
          language: 'en',
          isUnsupportedLanguage: false,
        },
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'send me your otp and pay ₹500 fee immediately' },
        { activeSchemes: mockSchemes }
      );

      // Deterministic: OTP_REQUEST(40) + UNOFFICIAL_FEE(35) + URGENT_PAYMENT(15) = 90
      expect(result.deterministicRiskScore).toBeGreaterThanOrEqual(60);
      // AI says low risk but deterministic is strong — hybrid should not drop below deterministic
      expect(result.hybridRiskScore).toBeGreaterThanOrEqual(60);
      expect(result.hybridClassification).toBe('HIGH_RISK');
    });

    it('AI INSUFFICIENT_EVIDENCE lowers confidence', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: {
          classification: 'INSUFFICIENT_EVIDENCE',
          riskScore: 30,
          confidence: 40,
          summary: 'Cannot determine',
          techniques: [],
          suspiciousExcerpts: [],
          recommendedActions: [],
          missingInformation: ['More context needed'],
          externalVerificationNeeded: true,
          language: 'en',
          isUnsupportedLanguage: false,
        },
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'Hello, how are you?' },
        { activeSchemes: mockSchemes }
      );

      expect(result.deterministicRiskScore).toBe(0);
      expect(result.hybridRiskScore).toBe(0);
      expect(result.hybridClassification).toBe('INSUFFICIENT_EVIDENCE');
    });
  });

  describe('AI-only credible concern', () => {
    it('floors a credible AI-only HIGH_RISK at SUSPICIOUS, never HIGH_RISK', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: makeAIAnalysis(),
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: AI_ONLY_TEXT },
        { activeSchemes: mockSchemes }
      );

      expect(result.deterministicRiskScore).toBe(0);
      expect(result.aiOnlyConcern).toBe(true);
      expect(result.hybridRiskScore).toBe(30);
      expect(result.hybridRiskScore).toBeLessThan(60);
      expect(result.hybridClassification).toBe('SUSPICIOUS');

      const api = hybridToFraudCheckResult(result);
      expect(api.riskLevel).toBe('medium');
      expect(api.riskScore).toBe(30);
      expect(api.aiOnlyConcern).toBe(true);
      // No deterministic signal is invented to justify the verdict.
      expect(api.signals).toHaveLength(0);
    });

    it('floors a credible AI-only SUSPICIOUS classification the same way', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: makeAIAnalysis({ classification: 'SUSPICIOUS', confidence: 90 }),
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: AI_ONLY_TEXT }
      );

      expect(result.aiOnlyConcern).toBe(true);
      expect(result.hybridRiskScore).toBe(30);
      expect(result.hybridClassification).toBe('SUSPICIOUS');
    });

    it('does not escalate below the confidence threshold', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: makeAIAnalysis({ confidence: 74 }),
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: AI_ONLY_TEXT }
      );

      expect(result.aiOnlyConcern).toBe(false);
      expect(result.hybridRiskScore).toBeLessThan(30);
      expect(result.hybridClassification).toBe('LOW_RISK');
    });

    it('requires concrete evidence, not just a classification label', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: makeAIAnalysis({ techniques: [], suspiciousExcerpts: [] }),
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: AI_ONLY_TEXT }
      );

      expect(result.aiOnlyConcern).toBe(false);
      expect(result.hybridRiskScore).toBeLessThan(30);
    });

    it('ignores a concern the AI marks as an unsupported language', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: makeAIAnalysis({ isUnsupportedLanguage: true }),
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: AI_ONLY_TEXT }
      );

      expect(result.aiOnlyConcern).toBe(false);
      expect(result.hybridRiskScore).toBeLessThan(30);
    });

    it('is not AI-only when deterministic evidence already exists', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: makeAIAnalysis(),
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'send me your otp now' }
      );

      expect(result.deterministicRiskScore).toBeGreaterThan(0);
      expect(result.aiOnlyConcern).toBe(false);
      expect(result.hybridRiskScore).toBeGreaterThanOrEqual(30);
    });
  });

  describe('URL analysis integration', () => {
    it('nudges score up for high-risk URLs', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'Update KYC at http://192.168.1.1/update' },
        { activeSchemes: mockSchemes }
      );

      expect(result.hybridRiskScore).toBeGreaterThan(0);
      // URL analysis should add to the score
    });

    it('does not flag official gov URLs', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'Check https://pmkisan.gov.in' },
        { activeSchemes: mockSchemes }
      );

      expect(result.deterministicRiskScore).toBe(0);
      expect(result.hybridRiskScore).toBe(0);
    });
  });

  describe('Scheme-aware detection', () => {
    it('recognizes PM-KISAN in messages', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'Your PM-KISAN installment is on hold' },
        { activeSchemes: mockSchemes }
      );

      expect(result.recognizedSchemes.length).toBeGreaterThanOrEqual(1);
      expect(result.recognizedSchemes[0].schemeName).toBe('PM-KISAN');
    });

    it('does not flag legitimate scheme mentions as fraud', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'What is PM-KISAN?' },
        { activeSchemes: mockSchemes }
      );

      expect(result.deterministicRiskScore).toBe(0);
      expect(result.hybridRiskScore).toBe(0);
    });
  });

  describe('Hybrid to FraudCheckResult conversion', () => {
    it('converts hybrid result to API-compatible shape', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: null,
        available: false,
      });

      const hybrid = await runHybridFraudEngine(
        { inputType: 'message', text: 'send me your otp' },
        { activeSchemes: mockSchemes }
      );

      const result = hybridToFraudCheckResult(hybrid);

      expect(result.riskLevel).toBeDefined();
      expect(result.riskScore).toBeDefined();
      expect(result.signals).toBeDefined();
      expect(result.recommendations).toBeDefined();
      expect(result.aiAvailable).toBe(false);
      expect(result.hybridClassification).toBeDefined();
      expect(result.hybridRiskScore).toBeDefined();
      expect(result.hybridConfidence).toBeDefined();
      expect(result.hybridExplanation).toBeDefined();
      expect(result.inputLanguage).toBeDefined();
      expect(result.processingTimeMs).toBeDefined();
    });
  });

  describe('Risk score boundaries', () => {
    it('clamps hybrid risk score to 100', async () => {
      mockAnalyzeWithAI.mockResolvedValue({
        analysis: {
          classification: 'HIGH_RISK',
          riskScore: 100,
          confidence: 95,
          summary: 'Multiple fraud indicators',
          techniques: [],
          suspiciousExcerpts: [],
          recommendedActions: [],
          missingInformation: [],
          externalVerificationNeeded: true,
          language: 'en',
          isUnsupportedLanguage: false,
        },
        available: true,
      });

      const result = await runHybridFraudEngine(
        { inputType: 'message', text: 'send me your otp and pay ₹500 fee immediately to release your government benefit' },
        { activeSchemes: mockSchemes }
      );

      expect(result.hybridRiskScore).toBeLessThanOrEqual(100);
      expect(result.hybridRiskScore).toBeGreaterThanOrEqual(0);
    });
  });
});
