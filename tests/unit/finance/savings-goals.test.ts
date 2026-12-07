import { describe, expect, it } from 'vitest';
import { calculateSavingsGoal, SavingsGoal, validateSavingsGoals } from '@/features/finance/savings-goals';

const goal = (overrides: Partial<SavingsGoal> = {}): SavingsGoal => ({ id: 'goal-1', name: 'Emergency fund', targetPaise: 100_000, savedPaise: 0, targetDate: null, ...overrides });

describe('savings goal calculations and validation', () => {
  it('calculates progress and remaining target using integer paise', () => {
    expect(calculateSavingsGoal(goal(), '2026-12')).toMatchObject({ remainingPaise: 100_000, progressPercent: 0, completed: false });
    expect(calculateSavingsGoal(goal({ savedPaise: 25_000 }), '2026-12')).toMatchObject({ remainingPaise: 75_000, progressPercent: 25, completed: false, requiredMonthlyPaise: null });
  });

  it('counts the current month through the deadline month inclusively', () => {
    const currentMonthDeadline = calculateSavingsGoal(goal({ savedPaise: 1, targetDate: '2026-12-31' }), '2026-12');
    const nextMonthDeadline = calculateSavingsGoal(goal({ savedPaise: 1, targetDate: '2027-01-15' }), '2026-12');
    expect(currentMonthDeadline.requiredMonthlyPaise).toBe(99_999);
    expect(nextMonthDeadline.requiredMonthlyPaise).toBe(50_000);
  });

  it('handles completed and overfunded goals without negative remaining balances', () => {
    expect(calculateSavingsGoal(goal({ savedPaise: 100_000, targetDate: '2026-12-01' }), '2026-12')).toMatchObject({ remainingPaise: 0, progressPercent: 100, completed: true, requiredMonthlyPaise: 0, expired: false });
    expect(calculateSavingsGoal(goal({ savedPaise: 120_000 }), '2026-12')).toMatchObject({ remainingPaise: 0, progressPercent: 100, completed: true });
  });

  it('does not invent a monthly amount for missing or expired deadlines', () => {
    expect(calculateSavingsGoal(goal(), '2026-12').requiredMonthlyPaise).toBeNull();
    expect(calculateSavingsGoal(goal({ targetDate: '2026-11-30' }), '2026-12')).toMatchObject({ expired: true, requiredMonthlyPaise: null });
  });

  it('rejects invalid amounts, dates, names, ids and goal collections', () => {
    expect(validateSavingsGoals([goal()])).toBe(true);
    expect(validateSavingsGoals([goal({ targetPaise: 0 })])).toBe(false);
    expect(validateSavingsGoals([goal({ savedPaise: -1 })])).toBe(false);
    expect(validateSavingsGoals([goal({ targetPaise: Number.MAX_SAFE_INTEGER })])).toBe(false);
    expect(validateSavingsGoals([goal({ targetDate: '2026-02-30' })])).toBe(false);
    expect(validateSavingsGoals([goal({ name: '  ' })])).toBe(false);
    expect(validateSavingsGoals([goal({ id: '' })])).toBe(false);
    expect(validateSavingsGoals([goal(), goal()])).toBe(false);
    expect(validateSavingsGoals({ ledger: [], planner: {} })).toBe(false);
  });
});
