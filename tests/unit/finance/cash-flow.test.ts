import { describe, expect, it } from 'vitest';
import { projectCashFlow, simulateCashFlow, CashFlowInput, validateSavedPlan } from '@/features/finance/cash-flow';

const base = (overrides: Partial<CashFlowInput> = {}): CashFlowInput => ({ openingPaise: 10000, monthlyIncomePaise: 5000, monthlyExpensePaise: 4000, months: 3, reservePaise: 0, startMonth: '2026-12', events: [], ...overrides });
describe('seasonal cash-flow engine', () => {
  it('handles zero opening funds/income and positive or negative flow in paise', () => {
    expect(projectCashFlow(base({ openingPaise: 0, monthlyIncomePaise: 0 })).rows[0].closingPaise).toBe(-4000);
    expect(projectCashFlow(base()).rows[0].closingPaise).toBe(11000);
    expect(projectCashFlow(base({ monthlyExpensePaise: 7000 })).rows[0].closingPaise).toBe(8000);
  });
  it('counts planned income and expenses in their event month only', () => {
    const result = projectCashFlow(base({ events: [{ id: 'crop', label: 'Crop', kind: 'income', amountPaise: 20000, date: '2027-01-12' }, { id: 'fees', label: 'Fees', kind: 'expense', amountPaise: 1000, date: '2026-12-20' }] }));
    expect(result.rows.map((r) => r.incomePaise)).toEqual([5000, 25000, 5000]);
    expect(result.rows[0].expensesPaise).toBe(5000);
  });
  it('measures reserve boundaries, shortages, low point and recovery', () => {
    const result = projectCashFlow(base({ openingPaise: 5000, monthlyIncomePaise: 0, monthlyExpensePaise: 3000, reservePaise: 2000 }));
    expect(result.firstShortageMonth).toBe('2026-12'); expect(result.firstNegativeMonth).toBe('2027-01');
    expect(result.firstDepletionMonth).toBe('2027-01');
    expect(result.additionalReservePaise).toBe(6000); expect(result.recoveryMonth).toBeNull();
    expect(projectCashFlow(base({ openingPaise: 1000, reservePaise: 1000 })).firstShortageMonth).toBeNull();
    const exactReserve = projectCashFlow(base({ openingPaise: 8000, monthlyIncomePaise: 0, monthlyExpensePaise: 4000, reservePaise: 4000 }));
    expect(exactReserve.firstShortageMonth).toBe('2026-12');
    expect(exactReserve.firstDepletionMonth).toBe('2027-01');
    expect(exactReserve.firstNegativeMonth).toBe('2027-02');
    expect(projectCashFlow(base({ openingPaise: 0, monthlyIncomePaise: 0, monthlyExpensePaise: 0 })).firstDepletionMonth).toBe('2026-12');
    const recovery = projectCashFlow(base({ openingPaise: 0, monthlyIncomePaise: 5000, monthlyExpensePaise: 4000, events: [{ id: 'emergency', label: 'Emergency', kind: 'expense', amountPaise: 2000, date: '2026-12-01' }] }));
    expect(recovery.firstNegativeMonth).toBe('2026-12'); expect(recovery.recoveryMonth).toBe('2027-01');
  });
  it('simulates emergency costs, temporary reductions, and income recovery month by month', () => {
    const input = base({ monthlyIncomePaise: 6000, monthlyExpensePaise: 5000 });
    const sim = simulateCashFlow(input, { expensePaise: 20000, incomeReductionPaise: 3000, extraMonthlyExpensePaise: 0, durationMonths: 1 });
    expect(sim.rows[0].closingPaise).toBe(-12000); expect(sim.rows[1].netPaise).toBe(1000); expect(sim.firstNegativeMonth).toBe('2026-12');
  });
  it('moves delayed planned income without duplicating it and targets only the selected event', () => {
    const input = base({ events: [{ id: 'crop', label: 'Crop sale', kind: 'income', amountPaise: 9000, date: '2026-12-10' }, { id: 'wage', label: 'Wages', kind: 'income', amountPaise: 3000, date: '2026-12-11' }] });
    const delayed = simulateCashFlow(input, { expensePaise: 0, incomeReductionPaise: 0, extraMonthlyExpensePaise: 0, durationMonths: 1, affectedEventId: 'crop', delayMonths: 1 });
    expect(delayed.rows[0].incomePaise).toBe(8000); expect(delayed.rows[1].incomePaise).toBe(14000);
    const cropLoss = simulateCashFlow(input, { expensePaise: 0, incomeReductionPaise: 9000, extraMonthlyExpensePaise: 0, durationMonths: 1, affectedEventId: 'crop' });
    expect(cropLoss.rows[0].incomePaise).toBe(8000);
  });
  it('reports no depletion within the period and rejects bad dates, amounts and overflow', () => {
    expect(projectCashFlow(base()).firstNegativeMonth).toBeNull(); expect(projectCashFlow(base()).firstDepletionMonth).toBeNull();
    expect(() => projectCashFlow(base({ events: [{ id: 'bad', label: 'Bad', kind: 'expense', amountPaise: 1, date: '2027-02-30' }] }))).toThrow();
    expect(() => projectCashFlow(base({ openingPaise: -1 }))).toThrow();
    expect(() => projectCashFlow(base({ openingPaise: Number.MAX_SAFE_INTEGER }))).toThrow();
  });
  it('rejects malformed or duplicate persisted planner events without accepting unsafe fields', () => {
    const plan = { opening: '100', income: '0', expenses: '20', reserve: '', months: 6 as const };
    const event = { id: 'event-1', label: 'School', kind: 'expense' as const, amountPaise: 100, date: '2027-01-05' };
    expect(validateSavedPlan({ plan, events: [event] })).toBe(true);
    expect(validateSavedPlan({ plan, events: [{ ...event, date: '2027-02-30' }] })).toBe(false);
    expect(validateSavedPlan({ plan, events: [event, event] })).toBe(false);
    expect(validateSavedPlan({ plan: { ...plan, months: 4 }, events: [] })).toBe(false);
    expect(validateSavedPlan('{ broken')).toBe(false);
  });
});
