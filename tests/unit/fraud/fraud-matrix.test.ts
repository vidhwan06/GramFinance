import { describe, it, expect } from 'vitest';
import { runFraudEngine } from '@/lib/fraud/fraud-engine';
import { detectOtpRequest } from '@/lib/fraud/rules/otp-request';
import { detectAccountAccessRequest } from '@/lib/fraud/rules/account-access-request';
import { detectUrgentAccountAction } from '@/lib/fraud/rules/urgent-account-action';
import { detectUrgentPayment } from '@/lib/fraud/rules/urgent-payment';
import { detectUnofficialFee } from '@/lib/fraud/rules/unofficial-fee';
import { detectPersonalUPI } from '@/lib/fraud/rules/personal-upi';
import { detectSuspiciousLink } from '@/lib/fraud/rules/suspicious-link';
import { detectFakeGovernmentClaim } from '@/lib/fraud/rules/fake-government-claim';
import { recognizeSchemes } from '@/lib/fraud/scheme-recognition';
import { analyzeSchemeClaims } from '@/lib/fraud/scheme-claim-analyzer';
import type { SchemeListItem } from '@/features/schemes/schemes-service';

const mockSchemes: SchemeListItem[] = [
  {
    id: 'pm-kisan-id',
    nameEn: 'PM-KISAN',
    nameKn: 'ಪಿಎಂ-ಕಿಸಾನ್',
    descriptionEn: 'Pradhan Mantri Kisan Samman Nidhi provides income support of ₹6,000 per year to all landholding farmer families.',
    descriptionKn: 'ಪ್ರಧಾನ ಮಂತ್ರಿ ಕಿಸಾನ್ ಸಮ್ಮಾನ್ ನಿಧಿ ಯೋಜನೆಯು ಎಲ್ಲಾ ಭೂಹಿಡುವಳಿ ರೈತ ಕುಟುಂಬಗಳಿಗೆ ವರ್ಷಕ್ಕೆ ₹6,000 ಆದಾಯ ಬೆಂಬಲ ನೀಡುತ್ತದೆ.',
    targetGroups: ['farmer'],
    states: ['ALL'],
    lastVerified: '2026-09-30',
    status: 'active',
    officialUrl: 'https://pmkisan.gov.in',
  },
  {
    id: 'pmuy-id',
    nameEn: 'PMUY',
    nameKn: 'ಪ್ರಧಾನ ಮಂತ್ರಿ ಉಜ್ವಲ ಯೋಜನೆ',
    descriptionEn: 'Pradhan Mantri Ujjwala Yojana provides clean LPG cooking fuel connections to poor rural households.',
    descriptionKn: 'ಬಡ ಗ್ರಾಮೀಣ ಕುಟುಂಬಗಳಿಗೆ ಉಚಿತ ಎಲ್‌ಪಿಜಿ ಅಡುಗೆ ಅನಿಲ ಸಂಪರ್ಕ ಒದಗಿಸುವ ಯೋಜನೆ.',
    targetGroups: ['women', 'bpl'],
    states: ['ALL'],
    lastVerified: '2026-09-30',
    status: 'active',
    officialUrl: 'https://pmuy.gov.in',
  },
];

describe('Comprehensive Fraud Matrix — Rules, Edge Cases & Localization', () => {
  // ── 1. OTP REQUEST RULE ────────────────────────────────────────────────
  describe('Rule 1: OTP_REQUEST', () => {
    it('detects English OTP requests with diverse verbs (send, share, forward, submit, verify)', () => {
      expect(detectOtpRequest('please forward the otp received on your phone')).not.toBeNull();
      expect(detectOtpRequest('submit your otp to claim refund')).not.toBeNull();
      expect(detectOtpRequest('confirm your otp immediately')).not.toBeNull();
      expect(detectOtpRequest('share your verification code with our agent')).not.toBeNull();
      expect(detectOtpRequest('tell me your one-time password')).not.toBeNull();
    });

    it('detects Kannada OTP requests (positive)', () => {
      expect(detectOtpRequest('ನಿಮ್ಮ ಒಟಿಪಿ ಸಂಖ್ಯೆಯನ್ನು ತಕ್ಷಣ ಕಳುಹಿಸಿ')).not.toBeNull();
      expect(detectOtpRequest('ಮೊಬೈಲ್‌ಗೆ ಬಂದಿರುವ ಒಟಿಪಿ ಹಂಚಿಕೊಳ್ಳಿ')).not.toBeNull();
      expect(detectOtpRequest('ದೃಢೀಕರಣ ಕೋಡ್ ನಮೂದಿಸಿ')).not.toBeNull();
      expect(detectOtpRequest('ನಿಮ್ಮ aadhaar otp ಅನ್ನು 9800000000 ಗೆ ಕಳುಹಿಸಿ')).not.toBeNull();
    });

    it('guards against negative/educational patterns in English and Kannada', () => {
      expect(detectOtpRequest('Never share your OTP with anyone, even bank staff.')).toBeNull();
      expect(detectOtpRequest('Do not disclose your verification code.')).toBeNull();
      expect(detectOtpRequest('ಯಾರಿಗೂ ನಿಮ್ಮ ಒಟಿಪಿ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ')).toBeNull();
      expect(detectOtpRequest('ಬ್ಯಾಂಕ್ ಅಧಿಕಾರಿಗಳು ಎಂದಿಗೂ ಒಟಿಪಿ ಕೇಳುವುದಿಲ್ಲ, ಯಾರಿಗೂ ನೀಡಬೇಡಿ')).toBeNull();
    });
  });

  // ── 2. ACCOUNT ACCESS REQUEST RULE ─────────────────────────────────────
  describe('Rule 2: ACCOUNT_ACCESS_REQUEST', () => {
    it('detects requests for PIN, password, CVV, MPIN, and card details', () => {
      expect(detectAccountAccessRequest('send your atm pin to unblock card')).not.toBeNull();
      expect(detectAccountAccessRequest('share your banking password to verify account')).not.toBeNull();
      expect(detectAccountAccessRequest('provide your debit card number and cvv2 to claim reward')).not.toBeNull();
      expect(detectAccountAccessRequest('enter your mpin to receive payment in your account')).not.toBeNull();
      expect(detectAccountAccessRequest('enter your upi pin to accept ₹2000 cash')).not.toBeNull();
    });

    it('detects Kannada account credential requests', () => {
      expect(detectAccountAccessRequest('ನಿಮ್ಮ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್ ಕಳುಹಿಸಿ')).not.toBeNull();
      expect(detectAccountAccessRequest('ಎಟಿಎಂ ಪಿನ್ ನೀಡಿ')).not.toBeNull();
      expect(detectAccountAccessRequest('ನಿಮ್ಮ ಸಿವಿವಿ ಮತ್ತು ಕಾರ್ಡ್ ಸಂಖ್ಯೆ ಹಂಚಿಕೊಳ್ಳಿ')).not.toBeNull();
    });

    it('guards against negative advice for credentials in English and Kannada', () => {
      expect(detectAccountAccessRequest('Never share your PIN or password with any caller.')).toBeNull();
      expect(detectAccountAccessRequest('Keep your password and PIN private.')).toBeNull();
      expect(detectAccountAccessRequest('ಯಾರಿಗೂ ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ನೀಡಬೇಡಿ')).toBeNull();
      expect(detectAccountAccessRequest('ಪಿನ್ ಅಥವಾ ಸಿವಿವಿ ಯಾರೊಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ')).toBeNull();
    });
  });

  // ── 3. URGENT ACCOUNT ACTION RULE ──────────────────────────────────────
  describe('Rule 3: URGENT_ACCOUNT_ACTION', () => {
    it('detects threat of account closure or disconnection without payment language', () => {
      const match = detectUrgentAccountAction(
        'URGENT: Your bank account has been blocked due to pending KYC. Update immediately to prevent account suspension.'
      );
      expect(match).not.toBeNull();
      expect(match?.code).toBe('URGENT_ACCOUNT_ACTION');
    });

    it('detects power-cut and SIM block threats (English & Kannada)', () => {
      expect(
        detectUrgentAccountAction(
          'URGENT NOTICE: Your electricity connection will be disconnected tonight because your bill was not updated. Call officer immediately.'
        )
      ).not.toBeNull();
      expect(
        detectUrgentAccountAction(
          'ತುರ್ತು ಸೂಚನೆ: ನಿಮ್ಮ ವಿದ್ಯುತ್ ಸಂಪರ್ಕ ಕಡಿತ ತಪ್ಪಿಸಲು ತಕ್ಷಣ ಕರೆ ಮಾಡಿ'
        )
      ).not.toBeNull();
      expect(
        detectUrgentAccountAction(
          'ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆ ಬ್ಲಾಕ್ ಆಗಿದೆ. ಕೆವೈಸಿ ತಕ್ಷಣ ಪೂರ್ಣಗೊಳಿಸಿ'
        )
      ).not.toBeNull();
    });
  });

  // ── 4. URGENT PAYMENT RULE ─────────────────────────────────────────────
  describe('Rule 4: URGENT_PAYMENT', () => {
    it('detects urgent payment language (English & Kannada)', () => {
      expect(detectUrgentPayment('Pay your pending bill immediately or face disconnection.')).not.toBeNull();
      expect(detectUrgentPayment('Transfer money right now before tonight.')).not.toBeNull();
      expect(detectUrgentPayment('ತಕ್ಷಣ ಹಣ ಪಾವತಿಸಿ ಇಲ್ಲದಿದ್ದರೆ ಸೇವೆ ರದ್ದಾಗುತ್ತದೆ')).not.toBeNull();
      expect(detectUrgentPayment('ಈಗಲೇ ₹500 ಠೇವಣಿ ಮಾಡಿ')).not.toBeNull();
    });

    it('does not trigger on payment without urgency or urgency without payment', () => {
      expect(detectUrgentPayment('Your monthly electricity bill is ₹350 due on 25th of this month.')).toBeNull();
      expect(detectUrgentPayment('Please call us right now for any questions.')).toBeNull();
    });
  });

  // ── 5. UNOFFICIAL FEE RULE ─────────────────────────────────────────────
  describe('Rule 5: UNOFFICIAL_FEE', () => {
    it('detects fee demands for schemes, loans, and subsidies with diverse currency styles', () => {
      expect(detectUnofficialFee('Pay ₹500 registration fee to receive your government benefit')).not.toBeNull();
      expect(detectUnofficialFee('Pay Rs 299 as a verification charge for PM-KISAN installment')).not.toBeNull();
      expect(detectUnofficialFee('Pay handling fee of 1200 to claim your award')).not.toBeNull();
      expect(detectUnofficialFee('Pay processing fee to get loan sanctioned')).not.toBeNull();
    });

    it('detects Kannada fee requests', () => {
      expect(detectUnofficialFee('ಪಿಎಂ-ಕಿಸಾನ್ ಹಣ ಪಡೆಯಲು ₹500 ನೋಂದಣಿ ಶುಲ್ಕ ಪಾವತಿಸಿ')).not.toBeNull();
      expect(detectUnofficialFee('ಸಾಲ ಮಂಜೂರಾತಿಗೆ ಪ್ರೊಸೆಸಿಂಗ್ ಶುಲ್ಕ ಕಳುಹಿಸಿ')).not.toBeNull();
      expect(detectUnofficialFee('ಸಬ್ಸಿಡಿ ಬಿಡುಗಡೆಗೆ ಶುಲ್ಕ ಪಾವತಿಸಿ')).not.toBeNull();
    });

    it('extracts concise matched text rather than whole text', () => {
      const match = detectUnofficialFee(
        'Dear Sir, we are writing from the rural development committee. Pay ₹500 registration fee to receive your government benefit before the scheme closes.'
      );
      expect(match).not.toBeNull();
      expect(match?.matchedText.length).toBeLessThan(120);
      expect(match?.matchedText).toContain('fee');
    });

    it('guards against warning context against paying fees in English & Kannada', () => {
      expect(detectUnofficialFee('Never pay any fee to receive government benefits; official schemes are free.')).toBeNull();
      expect(detectUnofficialFee('Do not pay processing fee to any third-party agent.')).toBeNull();
      expect(detectUnofficialFee('ಯಾವುದೇ ಸರ್ಕಾರಿ ಯೋಜನೆಗೆ ಶುಲ್ಕ ನೀಡಬೇಡಿ')).toBeNull();
    });
  });

  // ── 6. PERSONAL UPI RULE ───────────────────────────────────────────────
  describe('Rule 6: PERSONAL_UPI', () => {
    it('detects real UPI IDs (phone@bank, user@vpa, upi phrases)', () => {
      expect(detectPersonalUPI('Pay your fee to 9876543210@paytm')).not.toBeNull();
      expect(detectPersonalUPI('Send payment to officer.claim@okhdfcbank')).not.toBeNull();
      expect(detectPersonalUPI('Transfer via UPI to rajesh@ybl')).not.toBeNull();
      expect(detectPersonalUPI('Pay via UPI to 9845000000@upi')).not.toBeNull();
    });

    it('does NOT flag legitimate email addresses as UPI IDs (false positive prevention)', () => {
      expect(detectPersonalUPI('For grievances contact support@gramfinance.org or helpdesk@pmkisan.gov.in')).toBeNull();
      expect(detectPersonalUPI('Send email inquiries to officer@karnataka.gov.in')).toBeNull();
      expect(detectPersonalUPI('Reach us at help@nic.in or info@scholarships.gov.in')).toBeNull();
    });

    it('detects Kannada UPI requests', () => {
      expect(detectPersonalUPI('ಯುಪಿಐ ಮೂಲಕ ತಕ್ಷಣ ಹಣ ಪಾವತಿಸಿ')).not.toBeNull();
      expect(detectPersonalUPI('ಯುಪಿಐ ಐಡಿ 9876543210@paytm ಗೆ ಹಣ ಕಳುಹಿಸಿ')).not.toBeNull();
    });
  });

  // ── 7. SUSPICIOUS LINK RULE ────────────────────────────────────────────
  describe('Rule 7: SUSPICIOUS_LINK', () => {
    it('detects IP addresses, suspicious domains, shorteners, and fake portals', () => {
      expect(detectSuspiciousLink('Update your KYC at http://192.168.1.1/update')).not.toBeNull();
      expect(detectSuspiciousLink('Download update app at http://bill-update.xyz')).not.toBeNull();
      expect(detectSuspiciousLink('Click bit.ly/pmkisan-subsidy to claim benefit')).not.toBeNull();
      expect(detectSuspiciousLink('Visit pmkisan-portal.xyz immediately')).not.toBeNull();
      expect(detectSuspiciousLink('Log in to sbi-netbanking-verify.com')).not.toBeNull();
    });

    it('NEVER flags official Indian government domains (.gov.in, .nic.in) as suspicious', () => {
      expect(detectSuspiciousLink('Check PM-KISAN beneficiary status at https://pmkisan.gov.in')).toBeNull();
      expect(detectSuspiciousLink('Apply for LPG subsidy at https://pmuy.gov.in/ujjwala.html')).toBeNull();
      expect(detectSuspiciousLink('Verify at https://karnataka.gov.in/service/login')).toBeNull();
      expect(detectSuspiciousLink('Official details at http://myscheme.gov.in/schemes')).toBeNull();
    });
  });

  // ── 8. FAKE GOVERNMENT CLAIM RULE ──────────────────────────────────────
  describe('Rule 8: FAKE_GOVERNMENT_CLAIM', () => {
    it('detects guaranteed loan and fake subsidy claims (English & Kannada)', () => {
      expect(detectFakeGovernmentClaim('Congratulations! You have been selected for a government scheme')).not.toBeNull();
      expect(detectFakeGovernmentClaim('Pre-approved loan of ₹5,00,000 without documents and 0% interest')).not.toBeNull();
      expect(detectFakeGovernmentClaim('Free gas cylinder subsidy approved under PMUY')).not.toBeNull();
      expect(detectFakeGovernmentClaim('Your PM-KISAN installment has been credited, click to claim')).not.toBeNull();
      expect(detectFakeGovernmentClaim('ಅಭಿನಂದನೆಗಳು! ನಿಮಗೆ ₹5,00,000 ಬಹುಮಾನ ಮತ್ತು ಸಾಲ ಮಂಜೂರಾಗಿದೆ')).not.toBeNull();
      expect(detectFakeGovernmentClaim('ದಾಖಲೆಗಳಿಲ್ಲದೆ ತ್ವರಿತ ಸಾಲ ಮಂಜೂರು')).not.toBeNull();
    });
  });

  // ── 9. SCHEME RECOGNITION (ENGLISH & KANNADA) ──────────────────────────
  describe('Scheme Recognition', () => {
    it('recognizes PM-KISAN in English (exact, alias, full name)', () => {
      expect(recognizeSchemes('Your PM-KISAN installment', mockSchemes)).toHaveLength(1);
      expect(recognizeSchemes('Pradhan Mantri Kisan Samman Nidhi', mockSchemes)).toHaveLength(1);
      expect(recognizeSchemes('PM KISAN status check', mockSchemes)).toHaveLength(1);
    });

    it('recognizes schemes written in Kannada', () => {
      const resultsKn = recognizeSchemes('ನಿಮ್ಮ ಪಿಎಂ ಕಿಸಾನ್ ಕಂತು ತಡೆಹಿಡಿಯಲಾಗಿದೆ', mockSchemes);
      expect(resultsKn.length).toBeGreaterThanOrEqual(1);
      expect(resultsKn.some((r) => r.schemeCode === 'PM-KISAN')).toBe(true);

      const resultsUjjwala = recognizeSchemes('ಪ್ರಧಾನ ಮಂತ್ರಿ ಉಜ್ವಲ ಯೋಜನೆ ಅಡಿಯಲ್ಲಿ ಸಬ್ಸಿಡಿ', mockSchemes);
      expect(resultsUjjwala.length).toBeGreaterThanOrEqual(1);
      expect(resultsUjjwala.some((r) => r.schemeCode === 'PMUY')).toBe(true);
    });

    it('propagates officialUrl into RecognizedScheme', () => {
      const results = recognizeSchemes('PM-KISAN', mockSchemes);
      expect(results[0].officialUrl).toBe('https://pmkisan.gov.in');
    });
  });

  // ── 10. SCHEME CLAIM ANALYZER ──────────────────────────────────────────
  describe('Scheme Claim Analyzer', () => {
    it('evaluates fee claims against recognized schemes and sets officialUrl', () => {
      const recognized = recognizeSchemes('PM-KISAN', mockSchemes);
      const findings = analyzeSchemeClaims(
        'Pay ₹500 registration fee to receive your PM-KISAN money',
        recognized,
        mockSchemes
      );
      expect(findings.length).toBeGreaterThanOrEqual(1);
      const feeFinding = findings.find((f) => f.claimType === 'payment_requirement');
      expect(feeFinding).toBeDefined();
      expect(feeFinding?.officialUrl).toBe('https://pmkisan.gov.in');
    });
  });

  // ── 11. END-TO-END ENGINE WITH PRESET EXAMPLES ─────────────────────────
  describe('UI Preset Examples Evaluation', () => {
    it('Preset 1 (Kannada): Scheme fee & OTP scam is detected as HIGH risk', () => {
      const text =
        'ಪ್ರಿಯ ಫಲಾನುಭವಿ, ನಿಮ್ಮ PM-KISAN ಕಂತು KYC ಪೂರ್ಣವಾಗದಕಾರಣ ತಡೆಹಿಡಿಯಲಾಗಿದೆ. 2 ಗಂಟೆಯೊಳಗೆ ನಿಮ್ಮ 6 ಅಂಕಿಯ Aadhaar OTP ಅನ್ನು +91-98000-XXXXX ಗೆ ಕಳುಹಿಸಿ ಮತ್ತು ₹499 ಪರಿಶೀಲನಾ ಶುಲ್ಕ ಪಾವತಿಸಿ, ಇಲ್ಲದಿದ್ದರೆ ನಿಮ್ಮ DBT ಖಾತೆ ನಿರ್ಬಂಧಿಸಲ್ಪಡುತ್ತದೆ.';
      const result = runFraudEngine({ inputType: 'message', text }, { activeSchemes: mockSchemes });

      expect(result.signals.length).toBeGreaterThanOrEqual(2);
      const codes = result.signals.map((s) => s.code);
      expect(codes).toContain('OTP_REQUEST');
      expect(codes).toContain('UNOFFICIAL_FEE');
      expect(result.riskScore).toBeGreaterThanOrEqual(60);
      expect(result.riskLevel).toBe('high');
      expect(result.recognizedSchemes.length).toBeGreaterThanOrEqual(1);
    });

    it('Preset 2 (Kannada): Power cut threat with fake link is detected', () => {
      const text =
        'ತುರ್ತು ಸೂಚನೆ: ಕಳೆದ ಬಿಲ್ ನವೀಕರಣವಾಗದ ಕಾರಣ ನಿಮ್ಮ ವಿದ್ಯುತ್ ಸಂಪರ್ಕವು ಇಂದು ರಾತ್ರಿ ಕಡಿತಗೊಳ್ಳುತ್ತದೆ. ನವೀಕರಣ ಆಪ್ ಅನ್ನು http://bill-update.xyz ನಿಂದ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಈಗಲೇ ಅಧಿಕಾರಿಗೆ 9845000000 ಗೆ ಕರೆ ಮಾಡಿ.';
      const result = runFraudEngine({ inputType: 'message', text }, { activeSchemes: mockSchemes });

      expect(result.signals.length).toBeGreaterThanOrEqual(1);
      const codes = result.signals.map((s) => s.code);
      expect(codes.some((c) => c === 'URGENT_ACCOUNT_ACTION' || c === 'SUSPICIOUS_LINK')).toBe(true);
      expect(result.riskScore).toBeGreaterThan(0);
    });

    it('Preset 3 (Kannada): Prize + fee demand is detected as HIGH risk', () => {
      const text =
        'ಅಭಿನಂದನೆಗಳು! ನಿಮ್ಮ ಸಂಖ್ಯೆಗೆ ₹5,00,000 ಬಹುಮಾನ ದೊರೆತಿದೆ. ಹಣ ಪಡೆಯಲು ಲಿಂಕ್ ತೆರೆದು ಈಗಲೇ ₹1,200 ನಿರ್ವಹಣಾ ಶುಲ್ಕ ಪಾವತಿಸಿ.';
      const result = runFraudEngine({ inputType: 'message', text }, { activeSchemes: mockSchemes });

      const codes = result.signals.map((s) => s.code);
      expect(codes).toContain('FAKE_GOVERNMENT_CLAIM');
      expect(codes).toContain('UNOFFICIAL_FEE');
      expect(result.riskLevel).toBe('high');
    });

    it('Preset 4 (English & Kannada): Legitimate routine bank notice produces 0 signals', () => {
      const textEn =
        'Dear Customer, your account ending 4102 has been credited. Check the updated balance in your bank app. For queries, call the toll-free number printed on your card or passbook.';
      const resultEn = runFraudEngine({ inputType: 'message', text: textEn }, { activeSchemes: mockSchemes });
      expect(resultEn.signals).toHaveLength(0);
      expect(resultEn.riskScore).toBe(0);
      expect(resultEn.riskLevel).toBe('low');

      const textKn =
        'ಪ್ರಿಯ ಗ್ರಾಹಕ, ನಿಮ್ಮ 4102 ಕೊನೆಯ ಖಾತೆಗೆ ಜಮೆಯಾಗಿದೆ. ನವೀಕರಣಗೊಂಡ ಬಾಕಿಯನ್ನು ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಆಪ್‌ನಲ್ಲಿ ನೋಡಿ. ಪ್ರಶ್ನೆಗಳಿಗೆ ನಿಮ್ಮ ಕಾರ್ಡ್ ಅಥವಾ ಪಾಸ್‌ಬುಕ್‌ನಲ್ಲಿ ಮುದ್ರಿಸಿರುವ ಟೋಲ್‌ಫ್ರೀ ಸಂಖ್ಯೆಗೆ ಕರೆ ಮಾಡಿ.';
      const resultKn = runFraudEngine({ inputType: 'message', text: textKn }, { activeSchemes: mockSchemes });
      expect(resultKn.signals).toHaveLength(0);
      expect(resultKn.riskScore).toBe(0);
      expect(resultKn.riskLevel).toBe('low');
    });
  });

  // ── 12. EDGE CASES ─────────────────────────────────────────────────────
  describe('Input Edge Cases', () => {
    it('handles empty string gracefully', () => {
      const result = runFraudEngine({ inputType: 'message', text: '' });
      expect(result.signals).toHaveLength(0);
      expect(result.riskScore).toBe(0);
      expect(result.riskLevel).toBe('low');
    });

    it('handles whitespace-only string', () => {
      const result = runFraudEngine({ inputType: 'message', text: '   \n\t   ' });
      expect(result.signals).toHaveLength(0);
      expect(result.riskScore).toBe(0);
    });

    it('handles very long inputs without crashing or exceeding risk bounds', () => {
      const spam = 'Please pay ₹500 fee to receive benefit. '.repeat(200);
      const result = runFraudEngine({ inputType: 'message', text: spam });
      expect(result.riskScore).toBeLessThanOrEqual(100);
      expect(result.riskScore).toBeGreaterThanOrEqual(0);
    });

    it('handles unicode special characters and mixed Kannada-English scripts', () => {
      const text = '★ URGENT alert: ನಿಮ್ಮ PM-KISAN ಕಂತುಗಾಗಿ Send your OTP to +91-9999999999 ★';
      const result = runFraudEngine({ inputType: 'message', text }, { activeSchemes: mockSchemes });
      expect(result.signals.length).toBeGreaterThan(0);
      expect(result.riskScore).toBeGreaterThanOrEqual(40);
    });
  });
});

