'use client';

import React from 'react';
import { useLanguage } from '@/features/language/hooks/useLanguage';
import { FraudRiskSummary, FraudExplanation, FraudSignalList, SchemeFindings, FraudRecommendations, EmptyResult } from './';
import { copy } from '@/features/fraud/presentation/copy';
import type { FraudCheckResult } from '@/lib/fraud/types';
import { Headset, RefreshCw, AlertTriangle, Info, ShieldAlert } from 'lucide-react';

/**
 * Result section shown after a successful fraud check.
 *
 * Stitch composition — asymmetric 8/4 inspection breakdown:
 *   - Risk summary banner (verdict + seal), low / medium / high
 *   - Left column: message summary, scheme findings, warning signals, AI analysis
 *   - Right column: action checklist, "test another message", human-help tile
 *   - Limitation disclaimer footer
 *
 * When there are no warning signs at all, the calm EmptyResult state renders
 * instead.
 */
export function FraudResult({
  result,
  isLoading,
  onRetry,
}: {
  result: FraudCheckResult;
  isLoading: boolean;
  onRetry: () => void;
}) {
  const { t, language } = useLanguage();
  const c = copy[language === 'kn' ? 'kn' : 'en'];

  const hasNoSignals =
    result.signals.length === 0 &&
    !result.schemeFindings.some((f) => f.status !== 'unknown') &&
    // A credible AI-only finding must never be replaced by the calm empty
    // state — that would hide the very warning the AI raised.
    !result.aiOnlyConcern;

  const hasSchemeBlock = result.recognizedSchemes.length > 0;

  const hasAIAnalysis = !!result.aiAnalysis && result.aiAvailable;
  const hybridClass = result.hybridClassification;
  const hybridConfidence = result.hybridConfidence;

  // Render empty state when there are no warning signs
  if (hasNoSignals && !hasSchemeBlock && !isLoading) {
    return (
      <div aria-live="polite" aria-busy={isLoading}>
        <EmptyResult onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div className="space-y-space-lg" aria-live="polite" aria-busy={isLoading}>
      {/* Verdict banner */}
      <FraudRiskSummary
        riskLevel={result.riskLevel}
        riskScore={result.riskScore}
        hybridClassification={hybridClass}
        hybridConfidence={hybridConfidence}
        aiAvailable={result.aiAvailable}
      />

      {/* Asymmetric inspection breakdown: 8 cols findings, 4 cols action guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        {/* Left anchor: findings */}
        <div className="lg:col-span-8 space-y-space-md">
          <FraudExplanation result={result} />

          {hasSchemeBlock && (
            <SchemeFindings
              schemeFindings={result.schemeFindings}
              recognizedSchemes={result.recognizedSchemes}
            />
          )}

          {result.signals.length > 0 ? (
            <FraudSignalList signals={result.signals} />
          ) : (
            <section
              aria-labelledby="no-warning-heading"
              className="rounded-xl bg-surface-container-lowest shadow-sm border border-outline-variant/50 p-space-md lg:p-space-lg"
            >
              <h3
                id="no-warning-heading"
                className="font-title-md text-title-md text-on-surface mb-space-sm"
              >
                {t.fraud.explanationNoWarning}
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed">
                {t.fraud.explanationNoWarningDesc}
              </p>
            </section>
          )}

          {/* AI-powered contextual analysis */}
          {hasAIAnalysis && result.aiAnalysis && (
            <AIPoweredAnalysis analysis={result.aiAnalysis} t={t} />
          )}

          {/* AI unavailable notice */}
          {result.aiAvailable === false && (
            <section
              aria-labelledby="ai-unavailable-heading"
              className="rounded-xl bg-surface-container-low shadow-sm border border-outline-variant/50 p-space-md lg:p-space-lg"
            >
              <h3
                id="ai-unavailable-heading"
                className="font-title-md text-title-md text-on-surface mb-space-sm"
              >
                {t.fraud.aiUnavailableTitle}
              </h3>
              <p className="font-body-md text-body-md text-on-surface-variant leading-relaxed">
                {t.fraud.aiUnavailableDesc}
              </p>
            </section>
          )}
        </div>

        {/* Right column: action guide */}
        <div className="lg:col-span-4 space-y-space-md">
          <FraudRecommendations recommendations={result.recommendations} />

          {/* Test another message */}
          <button
            type="button"
            onClick={onRetry}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-surface-container-lowest text-on-surface border border-outline-variant/60 font-label-md text-label-md hover:bg-surface-container transition-colors min-h-[44px] shadow-sm"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{c.testAnother}</span>
          </button>

          {/* Human-help tile */}
          <div className="rounded-xl bg-surface-container-low shadow-sm border border-outline-variant/50 p-space-md space-y-space-sm">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider font-semibold">
              {c.assistanceEyebrow}
            </span>
            <p className="font-body-sm text-body-sm text-on-surface leading-snug">
              {c.assistanceBody}
            </p>
            <div className="pt-1 flex items-center gap-2 text-secondary font-label-md text-label-md font-semibold">
              <Headset className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.fraud.helpline}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Limitation disclaimer */}
      <div className="border-t border-outline-variant/60 pt-space-sm">
        <p className="font-label-sm text-label-sm text-on-surface-variant leading-relaxed">
          {t.fraud.disclaimer}
        </p>
        {result.signals.length > 0 && (
          <p className="font-label-sm text-label-sm text-on-surface-variant leading-relaxed mt-1">
            {t.fraud.explanationAdditionalDisclaimer}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * AI-powered contextual analysis display.
 * Shows the AI's classification, confidence, detected techniques,
 * suspicious excerpts, and recommended actions.
 */
function AIPoweredAnalysis({
  analysis,
  t,
}: {
  analysis: NonNullable<FraudCheckResult['aiAnalysis']>;
  t: ReturnType<typeof useLanguage>['t'];
}) {
  const classificationLabels: Record<string, string> = {
    HIGH_RISK: t.fraud.aiHighRisk,
    SUSPICIOUS: t.fraud.aiSuspicious,
    LOW_RISK: t.fraud.aiLowRisk,
    INSUFFICIENT_EVIDENCE: t.fraud.aiInsufficientEvidence,
  };

  const classificationTones: Record<string, string> = {
    HIGH_RISK: 'bg-error-container text-on-error-container',
    SUSPICIOUS: 'bg-warning-500/15 text-warning-700',
    LOW_RISK: 'bg-secondary-container text-on-secondary-container',
    INSUFFICIENT_EVIDENCE: 'bg-surface-container-highest text-on-surface',
  };

  return (
    <section
      aria-labelledby="ai-analysis-heading"
      className="rounded-xl bg-surface-container-lowest shadow-sm border border-outline-variant/50 p-space-md lg:p-space-lg space-y-space-md"
    >
      <div className="flex items-start gap-space-sm">
        <ShieldAlert className="h-5 w-5 text-secondary shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3
            id="ai-analysis-heading"
            className="font-title-md text-title-md text-on-surface mb-space-sm"
          >
            {t.fraud.aiAnalysisTitle}
          </h3>
          <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
            {analysis.summary}
          </p>
        </div>
      </div>

      {/* Classification badge */}
      <div className={`flex items-center gap-2 ${classificationTones[analysis.classification]}`}>
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="font-label-md text-label-md font-semibold">
          {classificationLabels[analysis.classification]}
        </span>
        <span className="ml-auto font-label-sm text-label-sm font-normal">
          {t.fraud.aiConfidence}: {analysis.confidence}%
        </span>
      </div>

      {/* Detected techniques */}
      {analysis.techniques.length > 0 && (
        <div>
          <h4 className="font-label-sm text-label-sm text-secondary font-semibold uppercase tracking-wider mb-space-sm block">
            {t.fraud.aiTechniques}
          </h4>
          <ul className="space-y-space-sm" role="list">
            {analysis.techniques.map((tech, idx) => (
              <li key={idx} className="flex items-start gap-2 p-space-sm rounded-lg bg-surface-container-low border border-outline-variant/40">
                <span className="font-label-sm text-label-sm text-on-surface-variant shrink-0 mt-0.5">
                  {idx + 1}.
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-body-sm text-body-sm text-on-surface leading-relaxed">
                    {tech.technique}
                  </p>
                  {tech.evidence && (
                    <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                      {tech.evidence}
                    </p>
                  )}
                  {tech.excerpt && (
                    <p className="font-body-sm text-body-sm text-on-surface-variant italic mt-1">
                      "{tech.excerpt}"
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Suspicious excerpts */}
      {analysis.suspiciousExcerpts.length > 0 && (
        <div>
          <h4 className="font-label-sm text-label-sm text-secondary font-semibold uppercase tracking-wider mb-space-sm block">
            {t.fraud.aiExcerpts}
          </h4>
          <ul className="space-y-space-sm" role="list">
            {analysis.suspiciousExcerpts.map((excerpt, idx) => (
              <li key={idx} className="p-space-sm rounded-lg bg-surface-container-low border border-outline-variant/40">
                <p className="font-body-sm text-body-sm text-on-surface-variant italic leading-relaxed">
                  "{excerpt}"
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Missing information */}
      {analysis.missingInformation.length > 0 && (
        <div>
          <h4 className="font-label-sm text-label-sm text-secondary font-semibold uppercase tracking-wider mb-space-sm block">
            {t.fraud.aiMissingInfo}
          </h4>
          <ul className="space-y-space-sm" role="list">
            {analysis.missingInformation.map((info, idx) => (
              <li key={idx} className="flex items-start gap-2 p-space-sm rounded-lg bg-surface-container-low border border-outline-variant/40">
                <Info className="h-4 w-4 text-secondary shrink-0 mt-0.5" aria-hidden="true" />
                <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
                  {info}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* External verification */}
      {analysis.externalVerificationNeeded && (
        <div className="p-space-sm rounded-lg bg-warning-500/10 border border-warning-500/20">
          <p className="font-body-sm text-body-sm text-warning-700 leading-relaxed">
            {t.fraud.aiVerifyExternally}
          </p>
        </div>
      )}
    </section>
  );
}

/** displayName for dev tools. */
FraudResult.displayName = 'FraudResult';
