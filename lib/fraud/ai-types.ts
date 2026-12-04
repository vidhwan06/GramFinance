/**
 * Types and Zod schemas for the AI-powered fraud analysis layer (Layer 2).
 *
 * The AI analysis returns a strict, validated contract so the hybrid engine
 * can combine deterministic signals with AI findings deterministically.
 */

import { z } from 'zod';

/**
 * Risk classifications used by both the AI analysis and the hybrid engine.
 * These are distinct from the deterministic FraudRiskLevel:
 *   - HIGH RISK      → strong evidence of fraud
 *   - SUSPICIOUS     → concerning indicators, not conclusive
 *   - LOW RISK       → no suspicious indicators found
 *   - INSUFFICIENT EVIDENCE → cannot determine either way
 */
export type AIRiskClassification =
  | 'HIGH_RISK'
  | 'SUSPICIOUS'
  | 'LOW_RISK'
  | 'INSUFFICIENT_EVIDENCE';

/**
 * A single fraud technique detected by the AI, with supporting evidence.
 */
export const AIFraudTechniqueSchema = z.object({
  technique: z.string().describe('Name of the fraud technique (e.g., advance-fee fraud, impersonation)'),
  confidence: z.number().min(0).max(100).describe('Confidence 0-100 in this detection'),
  evidence: z.string().describe('Specific evidence from the message supporting this finding'),
  excerpt: z.string().optional().describe('Suspicious text excerpt from the message'),
});

export type AIFraudTechnique = z.infer<typeof AIFraudTechniqueSchema>;

/**
 * The complete structured AI analysis response.
 */
export const AIFraudAnalysisSchema = z.object({
  classification: z.enum([
    'HIGH_RISK',
    'SUSPICIOUS',
    'LOW_RISK',
    'INSUFFICIENT_EVIDENCE',
  ]).describe('Overall risk classification'),
  riskScore: z.number().min(0).max(100).describe('AI-assigned risk score 0-100'),
  confidence: z.number().min(0).max(100).describe('AI confidence in its own assessment 0-100'),
  summary: z.string().describe('Plain-language summary of the analysis'),
  techniques: z.array(AIFraudTechniqueSchema).describe('Detected fraud techniques with evidence'),
  suspiciousExcerpts: z.array(z.string()).describe('Specific suspicious text excerpts'),
  recommendedActions: z.array(z.string()).describe('Actionable recommendations for the user'),
  missingInformation: z.array(z.string()).describe('Information needed to make a more confident determination'),
  externalVerificationNeeded: z.boolean().describe('Whether the user should verify through official channels'),
  language: z.enum(['en', 'kn', 'hi', 'mixed', 'unknown']).describe('Detected language of the input'),
  isUnsupportedLanguage: z.boolean().describe('Whether the language is not supported for reliable analysis'),
});

export type AIFraudAnalysis = z.infer<typeof AIFraudAnalysisSchema>;

/**
 * Result of the AI analysis layer, including whether it was available.
 */
export interface AILayerResult {
  analysis: AIFraudAnalysis | null;
  available: boolean;
  error?: string;
}

/**
 * Combined result from deterministic + AI layers.
 */
export interface HybridFraudResult {
  // Deterministic layer results
  deterministicSignals: Array<{
    code: string;
    name: string;
    severity: 'low' | 'medium' | 'high';
    weight: number;
    explanation: string;
    matchedText: string;
  }>;
  deterministicRiskScore: number;
  deterministicRiskLevel: 'low' | 'medium' | 'high';

  // AI layer results
  aiAnalysis: AIFraudAnalysis | null;
  aiAvailable: boolean;

  // Hybrid assessment
  hybridClassification: 'HIGH_RISK' | 'SUSPICIOUS' | 'LOW_RISK' | 'INSUFFICIENT_EVIDENCE';
  hybridRiskScore: number;
  hybridConfidence: number;
  hybridExplanation: string;
  /**
   * True when the verdict was floored to the SUSPICIOUS band because a
   * credible AI-only finding had no deterministic rule match. Lets the UI
   * show that concern instead of the "no warning signs" empty state.
   */
  aiOnlyConcern: boolean;
  hybridRecommendations: Array<{ text: string; source: 'deterministic' | 'ai' | 'both' }>;

  // Scheme awareness
  recognizedSchemes: Array<{
    schemeId: string;
    schemeCode: string;
    schemeName: string;
    officialUrl?: string;
    matchedText: string;
  }>;
  schemeFindings: Array<{
    schemeId: string;
    schemeCode: string;
    schemeName: string;
    claimType: string;
    status: 'supported' | 'contradicted' | 'unknown';
    explanation: string;
    officialUrl?: string;
  }>;

  // Metadata
  inputLanguage: string;
  processingTimeMs: number;
}
