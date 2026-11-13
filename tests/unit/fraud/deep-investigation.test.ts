/**
 * Deep investigation of the Fraud Checker detection engine.
 *
 * Tests for false positives (legitimate messages flagged) and false negatives
 * (fraudulent messages missed) across all seven/eight detection rules.
 *
 * These tests use the actual rule functions and the engine, not mocks.
 */

import { describe, it, expect } from 'vitest';
import { detectOtpRequest } from '@/lib/fraud/rules/otp-request';
import { detectAccountAccessRequest } from '@/lib/fraud/rules/account-access-request';
import { detectUrgentPayment } from '@/lib/fraud/rules/urgent-payment';
import { detectUrgentAccountAction } from '@/lib/fraud/rules/urgent-account-action';
import { detectUnofficialFee } from '@/lib/fraud/rules/unofficial-fee';
import { detectPersonalUPI } from '@/lib/fraud/rules/personal-upi';
import { detectSuspiciousLink } from '@/lib/fraud/rules/suspicious-link';
import { detectFakeGovernmentClaim } from '@/lib/fraud/rules/fake-government-claim';
import { runFraudEngine } from '@/lib/fraud/fraud-engine';

const mockSchemes: any[] = [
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

describe('Fraud Deep Investigation — False Positive Check (legitimate messages must NOT be flagged)', () => {
  describe('Legitimate government / educational messages', () => {
    it('educational warning about OTP should NOT trigger OTP_REQUEST', () => {
      expect(detectOtpRequest('Never share your OTP with anyone, even bank staff.')).toBeNull();
      expect(detectOtpRequest('Do not disclose your verification code.')).toBeNull();
      expect(detectOtpRequest('ಬ್ಯಾಂಕ್ ಅಧಿಕಾರಿಗಳು ಎಂದಿಗೂ ಒಟಿಪಿ ಕೇಳುವುದಿಲ್ಲ, ಯಾರಿಗೂ ನೀಡಬೇಡಿ')).toBeNull();
    });

    it('educational warning about PIN should NOT trigger ACCOUNT_ACCESS_REQUEST', () => {
      expect(detectAccountAccessRequest('Never share your PIN or password with any caller.')).toBeNull();
      expect(detectAccountAccessRequest('Keep your password and PIN private.')).toBeNull();
      expect(detectAccountAccessRequest('ಯಾರಿಗೂ ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ನೀಡಬೇಡಿ')).toBeNull();
    });

    it('legitimate bank notification should NOT trigger any fraud signal', () => {
      const result = runFraudEngine(
        { inputType: 'message', text: 'Dear Customer, your account ending 4102 has been credited. Check the updated balance in your bank app.' },
        { activeSchemes: mockSchemes },
      );
      expect(result.signals).toHaveLength(0);
      expect(result.riskScore).toBe(0);
    });

    it('legitimate PM-KISAN info message should NOT trigger FAKE_GOVERNMENT_CLAIM', () => {
      // A legitimate scheme communication mentioning eligibility
      const result = detectFakeGovernmentClaim(
        'You are eligible for PM-KISAN benefit under the government scheme.'
      );
      expect(result).toBeNull();
    });

    it('legitimate scheme info about installment should NOT trigger FAKE_GOVERNMENT_CLAIM', () => {
      const result = detectFakeGovernmentClaim(
        'Your PM-KISAN installment has been credited to your account.'
      );
      expect(result).toBeNull();
    });

    it('legitimate fee mention (subscription renewal) should NOT trigger UNOFFICIAL_FEE', () => {
      // A legitimate fee payment not related to government benefits
      const result = detectUnofficialFee('Please pay the ₹999 fee to renew your magazine subscription.');
      expect(result).toBeNull();
    });

    it('legitimate delivery charge mention should NOT trigger UNOFFICIAL_FEE', () => {
      const result = detectUnofficialFee('Your order has a delivery charge of ₹100.');
      expect(result).toBeNull();
    });

    it('legitimate UPI ID in non-fraud context should NOT trigger PERSONAL_UPI', () => {
      // Email-like UPI patterns should not be flagged
      expect(detectPersonalUPI('For grievances contact support@gramfinance.org')).toBeNull();
      expect(detectPersonalUPI('Send email inquiries to officer@karnataka.gov.in')).toBeNull();
      expect(detectPersonalUPI('Reach us at help@nic.in')).toBeNull();
    });

    it('official government URL should NOT trigger SUSPICIOUS_LINK', () => {
      expect(detectSuspiciousLink('Check PM-KISAN beneficiary status at https://pmkisan.gov.in')).toBeNull();
      expect(detectSuspiciousLink('Apply at https://pmuy.gov.in/ujjwala.html')).toBeNull();
      expect(detectSuspiciousLink('Verify at https://karnataka.gov.in/service/login')).toBeNull();
    });

    it('normal everyday message should produce zero risk', () => {
      const result = runFraudEngine(
        { inputType: 'message', text: 'Hello, how are you today? Let us meet at 5 PM.' },
        { activeSchemes: mockSchemes },
      );
      expect(result.signals).toHaveLength(0);
      expect(result.riskScore).toBe(0);
      expect(result.riskLevel).toBe('low');
    });

    it('legitimate urgent but non-fraud message should NOT trigger URGENT_PAYMENT', () => {
      // Urgency without payment language
      expect(detectUrgentPayment('Please call us right now for any questions.')).toBeNull();
      // Payment without urgency
      expect(detectUrgentPayment('Your monthly electricity bill is ₹350 due on 25th of this month.')).toBeNull();
    });
  });
});

describe('Fraud Deep Investigation — False Negative Check (fraudulent messages MUST be detected)', () => {
  describe('OTP requests', () => {
    it('detects diverse OTP request phrasings', () => {
      expect(detectOtpRequest('send me your otp now')).not.toBeNull();
      expect(detectOtpRequest('share the otp you received')).not.toBeNull();
      expect(detectOtpRequest('forward the otp to 9876543210')).not.toBeNull();
      expect(detectOtpRequest('submit your otp to claim refund')).not.toBeNull();
      expect(detectOtpRequest('tell me your one-time password')).not.toBeNull();
      expect(detectOtpRequest('confirm your verification code immediately')).not.toBeNull();
      expect(detectOtpRequest('provide the security code you received')).not.toBeNull();
    });

    it('detects Kannada OTP requests', () => {
      expect(detectOtpRequest('ನಿಮ್ಮ ಒಟಿಪಿ ಸಂಖ್ಯೆಯನ್ನು ತಕ್ಷಣ ಕಳುಹಿಸಿ')).not.toBeNull();
      expect(detectOtpRequest('ಮೊಬೈಲ್‌ಗೆ ಬಂದಿರುವ ಒಟಿಪಿ ಹಂಚಿಕೊಳ್ಳಿ')).not.toBeNull();
      expect(detectOtpRequest('ದೃಢೀಕರಣ ಕೋಡ್ ನಮೂದಿಸಿ')).not.toBeNull();
    });
  });

  describe('Account access requests', () => {
    it('detects PIN/password/CVV requests', () => {
      expect(detectAccountAccessRequest('send your atm pin to unblock card')).not.toBeNull();
      expect(detectAccountAccessRequest('share your banking password to verify account')).not.toBeNull();
      expect(detectAccountAccessRequest('provide your debit card number and cvv2 to claim reward')).not.toBeNull();
      expect(detectAccountAccessRequest('enter your mpin to receive payment')).not.toBeNull();
    });

    it('detects Kannada credential requests', () => {
      expect(detectAccountAccessRequest('ನಿಮ್ಮ ಬ್ಯಾಂಕಿಂಗ್ ಪಾಸ್‌ವರ್ಡ್ ಕಳುಹಿಸಿ')).not.toBeNull();
      expect(detectAccountAccessRequest('ಎಟಿಎಂ ಪಿನ್ ನೀಡಿ')).not.toBeNull();
    });
  });

  describe('Urgent payment', () => {
    it('detects urgent payment demands', () => {
      expect(detectUrgentPayment('Pay ₹500 immediately or your account will be blocked.')).not.toBeNull();
      expect(detectUrgentPayment('Transfer money right now before tonight.')).not.toBeNull();
      expect(detectUrgentPayment('ತಕ್ಷಣ ಹಣ ಪಾವತಿಸಿ ಇಲ್ಲದಿದ್ದರೆ ಸೇವೆ ರದ್ದಾಗುತ್ತದೆ')).not.toBeNull();
    });
  });

  describe('Unofficial fee', () => {
    it('detects fee demands for government benefits', () => {
      expect(detectUnofficialFee('Pay ₹500 registration fee to receive your government benefit.')).not.toBeNull();
      expect(detectUnofficialFee('Pay Rs 299 as a verification charge for PM-KISAN installment.')).not.toBeNull();
      expect(detectUnofficialFee('Pay processing fee to get loan sanctioned.')).not.toBeNull();
    });

    it('detects Kannada fee requests', () => {
      expect(detectUnofficialFee('ಪಿಎಂ-ಕಿಸಾನ್ ಹಣ ಪಡೆಯಲು ₹500 ನೋಂದಣಿ ಶುಲ್ಕ ಪಾವತಿಸಿ')).not.toBeNull();
      expect(detectUnofficialFee('ಸಾಲ ಮಂಜೂರಾತಿಗೆ ಪ್ರೊಸೆಸಿಂಗ್ ಶುಲ್ಕ ಕಳುಹಿಸಿ')).not.toBeNull();
    });
  });

  describe('Personal UPI', () => {
    it('detects real UPI IDs', () => {
      expect(detectPersonalUPI('Pay your fee to 9876543210@paytm')).not.toBeNull();
      expect(detectPersonalUPI('Send payment to officer.claim@okhdfcbank')).not.toBeNull();
      expect(detectPersonalUPI('Transfer via UPI to rajesh@ybl')).not.toBeNull();
    });

    it('detects Kannada UPI requests', () => {
      expect(detectPersonalUPI('ಯುಪಿಐ ಮೂಲಕ ತಕ್ಷಣ ಹಣ ಪಾವತಿಸಿ')).not.toBeNull();
    });
  });

  describe('Suspicious links', () => {
    it('detects IP addresses, shorteners, and fake portals', () => {
      expect(detectSuspiciousLink('Update your KYC at http://192.168.1.1/update')).not.toBeNull();
      expect(detectSuspiciousLink('Click bit.ly/pmkisan-subsidy to claim benefit')).not.toBeNull();
      expect(detectSuspiciousLink('Visit pmkisan-portal.xyz immediately')).not.toBeNull();
      expect(detectSuspiciousLink('Log in to sbi-netbanking-verify.com')).not.toBeNull();
    });
  });

  describe('Fake government claims', () => {
    it('detects guaranteed loan and subsidy claims', () => {
      expect(detectFakeGovernmentClaim('Congratulations! You have been selected for a government scheme')).not.toBeNull();
      expect(detectFakeGovernmentClaim('Pre-approved loan of ₹5,00,000 without documents and 0% interest')).not.toBeNull();
      expect(detectFakeGovernmentClaim('Free gas cylinder subsidy approved under PMUY')).not.toBeNull();
    });

    it('detects Kannada fake government claims', () => {
      expect(detectFakeGovernmentClaim('ಅಭಿನಂದನೆಗಳು! ನಿಮಗೆ ₹5,00,000 ಬಹುಮಾನ ಮತ್ತು ಸಾಲ ಮಂಜೂರಾಗಿದೆ')).not.toBeNull();
      expect(detectFakeGovernmentClaim('ದಾಖಲೆಗಳಿಲ್ಲದೆ ತ್ವರಿತ ಸಾಲ ಮಂಜೂರು')).not.toBeNull();
    });
  });

  describe('Scheme-aware detection', () => {
    it('recognizes PM-KISAN and PMUY in messages', () => {
      const result = runFraudEngine(
        { inputType: 'message', text: 'Your PM-KISAN installment is on hold. Pay ₹500 fee to release it.' },
        { activeSchemes: mockSchemes },
      );
      expect(result.recognizedSchemes.length).toBeGreaterThanOrEqual(1);
      expect(result.signals.some((s) => s.code === 'UNOFFICIAL_FEE')).toBe(true);
      expect(result.schemeFindings.length).toBeGreaterThanOrEqual(1);
    });

    it('does not flag legitimate scheme mention as fraud', () => {
      const result = runFraudEngine(
        { inputType: 'message', text: 'What is PM-KISAN and how do I apply?' },
        { activeSchemes: mockSchemes },
      );
      expect(result.signals).toHaveLength(0);
      expect(result.riskScore).toBe(0);
    });
  });

  describe('Risk calculation boundaries', () => {
    it('clamps risk score to 100 with multiple signals', () => {
      const result = runFraudEngine(
        { inputType: 'message', text: 'pay immediately or your account will be blocked, send me your otp, pay a processing fee to receive your government benefit, send your banking password, guaranteed approval for government scheme' },
        { activeSchemes: mockSchemes },
      );
      expect(result.riskScore).toBeLessThanOrEqual(100);
      expect(result.riskLevel).toBe('high');
    });

    it('zero risk for empty input', () => {
      const result = runFraudEngine({ inputType: 'message', text: '' });
      expect(result.riskScore).toBe(0);
      expect(result.riskLevel).toBe('low');
    });

    it('handles very long inputs without exceeding risk bounds', () => {
      const spam = 'Please pay ₹500 fee to receive benefit. '.repeat(200);
      const result = runFraudEngine({ inputType: 'message', text: spam });
      expect(result.riskScore).toBeLessThanOrEqual(100);
      expect(result.riskScore).toBeGreaterThanOrEqual(0);
    });
  });
});
