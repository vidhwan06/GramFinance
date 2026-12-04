/**
 * Hybrid fraud detection engine (Layer 3).
 *
 * Combines results from:
 *   - Layer 1: Deterministic detection rules (existing, unchanged)
 *   - Layer 2: AI-powered contextual analysis (new)
 *   - URL analysis (Phase 5)
 *
 * Implements an evidence-based risk aggregation strategy that:
 *   - Does not simply add AI scores to deterministic scores
 *   - Considers evidence strength, independence, severity, context
 *   - Avoids double-counting the same underlying signal
 *   - Never lets AI output override strong contradictory evidence
 *   - Provides graceful degradation when AI is unavailable
 */

import { runFraudEngine } from '@/lib/fraud/fraud-engine';
import { analyzeWithAI } from '@/lib/fraud/ai-analyzer';
import { analyzeURLs } from '@/lib/fraud/url-analyzer';
import { recognizeSchemes } from '@/lib/fraud/scheme-recognition';
import { analyzeSchemeClaims } from '@/lib/fraud/scheme-claim-analyzer';
import type {
  FraudCheckRequest,
  FraudCheckResult,
  RecognizedScheme,
  SchemeClaimFinding,
} from '@/lib/fraud/types';
import type {
  HybridFraudResult,
  AIFraudAnalysis,
  AILayerResult,
} from '@/lib/fraud/ai-types';
import type { SchemeListItem } from '@/features/schemes/schemes-service';

/**
 * Minimum AI confidence before an AI-only concern may move the verdict at all.
 * Below this the model's own confidence is too low to contradict the absence
 * of deterministic evidence.
 */
const AI_ONLY_MIN_CONFIDENCE = 75;

/**
 * Score floor for a credible AI-only concern. Exactly the lower edge of the
 * SUSPICIOUS band (30-59): enough to stop the result being reported as low
 * risk, but never enough for the AI alone to reach HIGH_RISK (60+).
 */
const AI_ONLY_SUSPICION_FLOOR = 30;

/**
 * A concern the AI must actually substantiate. A bare classification label
 * is not evidence; at least one technique or excerpt must carry text.
 */
function hasConcreteAIEvidence(ai: AIFraudAnalysis): boolean {
  const hasTechniqueEvidence = ai.techniques.some(
    (tech) => tech.evidence.trim().length > 0 || (tech.excerpt?.trim().length ?? 0) > 0
  );
  return hasTechniqueEvidence || ai.suspiciousExcerpts.some((excerpt) => excerpt.trim().length > 0);
}

/**
 * Credible AI-only concern: the AI flags risk at high confidence and backs it
 * with concrete evidence, in a language it claims to support.
 *
 * Deliberately excludes LOW_RISK and INSUFFICIENT_EVIDENCE: the AI may not
 * lower a verdict on its own, and "cannot tell" is not a finding.
 */
function isCredibleAIOnlyConcern(ai: AIFraudAnalysis): boolean {
  if (ai.classification !== 'HIGH_RISK' && ai.classification !== 'SUSPICIOUS') return false;
  if (ai.isUnsupportedLanguage) return false;
  if (ai.confidence < AI_ONLY_MIN_CONFIDENCE) return false;
  return hasConcreteAIEvidence(ai);
}

/**
 * Blend deterministic and AI evidence into a single risk score (0-100).
 *
 * Strategy:
 *   1. Start with deterministic score (capped at 100).
 *   2. If AI is available and confident, adjust based on AI confidence:
 *      - AI HIGH_RISK + high confidence → nudge up (but not beyond deterministic max)
 *      - AI LOW_RISK + high confidence → nudge down (but not below 0)
 *      - AI INSUFFICIENT_EVIDENCE → keep deterministic, lower confidence
 *   3. If deterministic already at maximum (100), AI cannot push higher.
 *   4. If deterministic is 0 and AI is LOW_RISK with high confidence, stay low.
 *   5. If deterministic found nothing but the AI raises a credible,
 *      evidence-backed concern, floor the score at the SUSPICIOUS band and
 *      flag `aiOnlyConcern`. The AI alone never produces a HIGH_RISK verdict.
 *
 * This avoids double-counting: if both layers detect the same thing
 * (e.g., OTP request), the deterministic weight already captures it,
 * and the AI contribution is weighted by confidence and independence.
 */
function blendRiskScore(
  deterministicScore: number,
  aiAnalysis: AIFraudAnalysis | null,
  aiAvailable: boolean
): { score: number; confidence: number; explanation: string; aiOnlyConcern: boolean } {
  let score = deterministicScore;
  let confidence = deterministicScore > 0 ? 75 : 50;
  const parts: string[] = [];

  // Base: deterministic evidence
  if (deterministicScore > 0) {
    parts.push(`deterministic rules detected ${deterministicScore} points of risk`);
  } else {
    parts.push('no deterministic fraud indicators found');
  }

  if (!aiAvailable || !aiAnalysis) {
    parts.push('AI analysis unavailable — result based on deterministic rules only');
    return {
      score,
      confidence: deterministicScore > 0 ? 70 : 40,
      explanation: parts.join('. ') + '.',
      aiOnlyConcern: false,
    };
  }

  // AI is available — blend
  const aiConf = aiAnalysis.confidence;

  // Weight AI by its own confidence — low-confidence AI has minimal impact
  const aiWeight = aiConf / 100;

  if (aiAnalysis.classification === 'HIGH_RISK' && aiConf >= 70) {
    // Strong AI signal — nudge upward, but deterministic evidence is the anchor
    const nudge = Math.min(15, (100 - score) * aiWeight * 0.5);
    score = Math.min(100, score + Math.round(nudge));
    parts.push(`AI analysis flags high risk with ${aiConf}% confidence`);
    confidence = Math.min(90, confidence + 10);
  } else if (aiAnalysis.classification === 'SUSPICIOUS' && aiConf >= 60) {
    const nudge = Math.min(10, (100 - score) * aiWeight * 0.4);
    score = Math.min(100, score + Math.round(nudge));
    parts.push(`AI analysis finds suspicious indicators with ${aiConf}% confidence`);
    confidence = Math.min(85, confidence + 5);
  } else if (aiAnalysis.classification === 'LOW_RISK' && aiConf >= 75 && deterministicScore === 0) {
    // AI says low risk AND deterministic found nothing — stay low, higher confidence
    score = Math.max(0, score - 5);
    parts.push('AI analysis finds no suspicious indicators');
    confidence = Math.min(80, confidence + 10);
  } else if (aiAnalysis.classification === 'INSUFFICIENT_EVIDENCE') {
    parts.push('AI analysis could not reach a confident determination');
    confidence = Math.max(30, confidence - 10);
  }

  // Never let AI override strong deterministic evidence
  if (deterministicScore >= 60 && aiAnalysis.classification === 'LOW_RISK') {
    parts.push('AI low-risk assessment does not override strong deterministic evidence');
    confidence = Math.min(confidence, 60);
  }

  // AI-only concern: no rule matched, but the AI's finding is credible enough
  // that reporting low risk would be misleading. Caught at the SUSPICIOUS
  // floor, never escalated to HIGH_RISK on model output alone.
  const aiOnlyConcern = deterministicScore === 0 && isCredibleAIOnlyConcern(aiAnalysis);
  if (aiOnlyConcern) {
    score = Math.max(score, AI_ONLY_SUSPICION_FLOOR);
    confidence = Math.min(confidence, 60);
    parts.push(
      'AI analysis raised a concern that no deterministic rule matched — reported as unconfirmed and requires verification'
    );
  }

  return {
    score: Math.min(100, Math.max(0, score)),
    confidence: Math.min(100, Math.max(10, confidence)),
    explanation: parts.join('. ') + '.',
    aiOnlyConcern,
  };
}

/**
 * Map hybrid score to classification.
 */
function scoreToClassification(score: number): HybridFraudResult['hybridClassification'] {
  if (score >= 60) return 'HIGH_RISK';
  if (score >= 30) return 'SUSPICIOUS';
  if (score > 0) return 'LOW_RISK';
  return 'INSUFFICIENT_EVIDENCE';
}

/**
 * Merge recommendations from deterministic and AI layers, deduplicating.
 */
function mergeRecommendations(
  deterministic: Array<{ text: string; source: string }>,
  ai: AIFraudAnalysis | null
): Array<{ text: string; source: 'deterministic' | 'ai' | 'both' }> {
  const seen = new Set<string>();
  const result: Array<{ text: string; source: 'deterministic' | 'ai' | 'both' }> = [];

  for (const rec of deterministic) {
    if (!seen.has(rec.text)) {
      seen.add(rec.text);
      result.push({ text: rec.text, source: rec.source as 'deterministic' | 'ai' | 'both' });
    }
  }

  if (ai) {
    for (const rec of ai.recommendedActions) {
      if (!seen.has(rec)) {
        seen.add(rec);
        result.push({ text: rec, source: 'ai' });
      }
    }
  }

  return result;
}

/**
 * Run the complete hybrid fraud detection pipeline.
 *
 * Steps:
 *   1. Run deterministic engine (existing rules)
 *   2. Run AI analysis (Layer 2)
 *   3. Run URL analysis (Phase 5)
 *   4. Run scheme recognition and claim analysis
 *   5. Blend into hybrid assessment (Layer 3)
 */
export async function runHybridFraudEngine(
  request: FraudCheckRequest,
  options?: {
    activeSchemes?: SchemeListItem[];
  }
): Promise<HybridFraudResult> {
  const startTime = Date.now();

  // ── Step 1: Deterministic engine (Layer 1) ──
  const deterministic = runFraudEngine(request, options);

  // ── Step 2: AI analysis (Layer 2) ──
  const aiResult: AILayerResult = await analyzeWithAI(request.text, request.inputType);

  // ── Step 3: URL analysis (Phase 5) ──
  const urlAnalysis = analyzeURLs(request.text);

  // ── Step 4: Scheme recognition ──
  const activeSchemes = options?.activeSchemes ?? [];
  const recognizedSchemes: RecognizedScheme[] = activeSchemes.length > 0
    ? recognizeSchemes(request.text, activeSchemes)
    : [];
  const schemeFindings: SchemeClaimFinding[] = recognizedSchemes.length > 0 && activeSchemes.length > 0
    ? analyzeSchemeClaims(request.text, recognizedSchemes, activeSchemes)
    : [];

  // ── Step 5: Hybrid blending (Layer 3) ──
  const deterministicSignalList = deterministic.signals.map((s) => ({
    code: s.code,
    name: s.name,
    severity: s.severity,
    weight: s.weight,
    explanation: s.explanation,
    matchedText: s.matchedText,
  }));

  const blended = blendRiskScore(
    deterministic.riskScore,
    aiResult.analysis,
    aiResult.available
  );

  // If URL analysis found high-risk URLs, nudge upward
  let finalScore = blended.score;
  if (urlAnalysis.highestRisk === 'high' && finalScore < 100) {
    finalScore = Math.min(100, finalScore + 10);
  } else if (urlAnalysis.highestRisk === 'medium' && finalScore < 100) {
    finalScore = Math.min(100, finalScore + 5);
  }

  const hybridClassification = scoreToClassification(finalScore);

  // Build recommendations
  const detRecommendations = deterministic.recommendations.map((r) => ({
    text: r.text,
    source: 'deterministic' as const,
  }));
  const hybridRecommendations = mergeRecommendations(detRecommendations, aiResult.analysis);

  // Add URL-based recommendations
  if (urlAnalysis.highestRisk !== 'none') {
    const urlRec = 'Do not click on suspicious links in this message. Verify any website through official channels.';
    if (!hybridRecommendations.some((r) => r.text === urlRec)) {
      hybridRecommendations.push({ text: urlRec, source: 'ai' });
    }
  }

  const processingTimeMs = Date.now() - startTime;

  // Determine input language from AI or heuristic
  const inputLanguage = aiResult.analysis?.language ?? 'unknown';

  return {
    deterministicSignals: deterministicSignalList,
    deterministicRiskScore: deterministic.riskScore,
    deterministicRiskLevel: deterministic.riskLevel,
    aiAnalysis: aiResult.analysis,
    aiAvailable: aiResult.available,
    hybridClassification,
    hybridRiskScore: finalScore,
    hybridConfidence: blended.confidence,
    hybridExplanation: blended.explanation,
    aiOnlyConcern: blended.aiOnlyConcern,
    hybridRecommendations,
    recognizedSchemes,
    schemeFindings,
    inputLanguage,
    processingTimeMs,
  };
}

/**
 * Convert a HybridFraudResult into the existing FraudCheckResult shape
 * for API compatibility, plus additional hybrid metadata.
 */
export function hybridToFraudCheckResult(
  hybrid: HybridFraudResult
): FraudCheckResult & {
  aiAnalysis: AIFraudAnalysis | null;
  aiAvailable: boolean;
  hybridClassification: HybridFraudResult['hybridClassification'];
  hybridRiskScore: number;
  hybridConfidence: number;
  hybridExplanation: string;
  aiOnlyConcern: boolean;
  inputLanguage: string;
  processingTimeMs: number;
} {
  // Map hybrid classification to the existing FraudRiskLevel enum
  const riskLevelMap: Record<HybridFraudResult['hybridClassification'], 'low' | 'medium' | 'high'> = {
    HIGH_RISK: 'high',
    SUSPICIOUS: 'medium',
    LOW_RISK: 'low',
    INSUFFICIENT_EVIDENCE: 'low',
  };

  return {
    riskLevel: riskLevelMap[hybrid.hybridClassification],
    riskScore: hybrid.hybridRiskScore,
    signals: hybrid.deterministicSignals,
    recommendations: hybrid.hybridRecommendations,
    recognizedSchemes: hybrid.recognizedSchemes,
    schemeFindings: hybrid.schemeFindings,
    aiAnalysis: hybrid.aiAnalysis,
    aiAvailable: hybrid.aiAvailable,
    hybridClassification: hybrid.hybridClassification,
    hybridRiskScore: hybrid.hybridRiskScore,
    hybridConfidence: hybrid.hybridConfidence,
    hybridExplanation: hybrid.hybridExplanation,
    aiOnlyConcern: hybrid.aiOnlyConcern,
    inputLanguage: hybrid.inputLanguage,
    processingTimeMs: hybrid.processingTimeMs,
  };
}
