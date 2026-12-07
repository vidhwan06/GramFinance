import { describe, expect, it } from 'vitest';
import { categoryTotals, FinanceEntry, getMonthlyEntries, MAX_ENTRY_AMOUNT_PAISE, recurringExpenseEstimate, summarize, toPaise, validateEntry } from '@/features/finance/finance-utils';

const entry = (id: string, kind: 'income' | 'expense', amountPaise: number, date = '2026-12-01', category = kind === 'income' ? 'crop' : 'food'): FinanceEntry => ({ id, kind, amountPaise, date, category, note: '' });

describe('household finance calculations', () => {
  it('converts rupees to integer paise without accepting malformed values', () => {
    expect(toPaise('1200.05')).toBe(120005);
    expect(toPaise('0.01')).toBe(1);
    for (const invalid of ['0', '-1', '1.001', '1e4', '1,000', '']) expect(toPaise(invalid)).toBeNull();
  });
  it('handles zero income and negative monthly balance', () => {
    expect(summarize([])).toEqual({ incomePaise: 0, expensesPaise: 0, balancePaise: 0, savingsRate: null });
    expect(summarize([entry('e', 'expense', 12500)])).toEqual({ incomePaise: 0, expensesPaise: 12500, balancePaise: -12500, savingsRate: null });
  });
  it('filters a month and summarizes category proportions inputs', () => {
    const rows = [entry('i', 'income', 100000), entry('a', 'expense', 25000), entry('b', 'expense', 25000), entry('old', 'expense', 80000, '2026-11-30')];
    const month = getMonthlyEntries(rows, '2026-12');
    expect(summarize(month)).toMatchObject({ incomePaise: 100000, expensesPaise: 50000, balancePaise: 50000, savingsRate: 50 });
    expect(categoryTotals(month)).toEqual([['food', 50000]]);
  });
  it('validates persisted records and supports edit/delete through immutable list operations', () => {
    const old = entry('one', 'expense', 1500);
    expect(validateEntry(old)).toBe(true);
    expect(validateEntry({ ...old, amountPaise: -1 })).toBe(false);
    expect(validateEntry({ ...old, amountPaise: Number.MAX_SAFE_INTEGER })).toBe(false);
    expect(validateEntry({ ...old, amountPaise: MAX_ENTRY_AMOUNT_PAISE + 1 })).toBe(false);
    expect(validateEntry({ ...old, date: '2026-02-30' })).toBe(false);
    const edited = { ...old, amountPaise: 2000 };
    expect([old].map((item) => item.id === edited.id ? edited : item)[0].amountPaise).toBe(2000);
    expect([old].filter((item) => item.id !== old.id)).toEqual([]);
  });
  it('counts expenses exactly at, below, and above a budget boundary', () => {
    const budget = 50000;
    expect(budget - summarize([entry('x', 'expense', budget - 1)]).expensesPaise).toBe(1);
    expect(budget - summarize([entry('x', 'expense', budget)]).expensesPaise).toBe(0);
    expect(budget - summarize([entry('x', 'expense', budget + 1)]).expensesPaise).toBe(-1);
  });
  it('rejects malformed month filters instead of matching unrelated records', () => {
    expect(getMonthlyEntries([entry('x', 'expense', 1)], '2026-99')).toEqual([]);
    expect(getMonthlyEntries([entry('x', 'expense', 1)], '2026')).toEqual([]);
  });
  it('estimates expenses only from complete prior months, excludes marked one-offs and never infers income', () => {
    const rows = [
      entry('a', 'expense', 10000, '2026-10-05'), entry('b', 'expense', 20000, '2026-11-05'),
      { ...entry('once', 'expense', 50000, '2026-11-06'), note: 'one-time repair' },
      entry('income', 'income', 90000, '2026-11-10'),
    ];
    expect(recurringExpenseEstimate(rows, '2026-12')).toEqual({ amountPaise: 15000, months: 2 });
    expect(recurringExpenseEstimate(rows.slice(0, 1), '2026-12')).toBeNull();
  });
});
