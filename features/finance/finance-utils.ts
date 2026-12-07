export type EntryKind = 'income' | 'expense';
export type FinanceEntry = {
  id: string;
  kind: EntryKind;
  amountPaise: number;
  category: string;
  date: string;
  note: string;
};

export const INCOME_CATEGORIES = ['crop', 'wages', 'livestock', 'business', 'scheme', 'other'] as const;
export const EXPENSE_CATEGORIES = ['food', 'farm', 'health', 'education', 'transport', 'home', 'debt', 'other'] as const;
export const MAX_ENTRY_AMOUNT_PAISE = 9_999_999_999;
export const MAX_ENTRIES = 5_000;

export function toPaise(rupees: string): number | null {
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(rupees)) return null;
  const [whole, fraction = ''] = rupees.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

export function summarize(entries: FinanceEntry[]) {
  const incomePaise = entries.filter((e) => e.kind === 'income').reduce((n, e) => n + e.amountPaise, 0);
  const expensesPaise = entries.filter((e) => e.kind === 'expense').reduce((n, e) => n + e.amountPaise, 0);
  return { incomePaise, expensesPaise, balancePaise: incomePaise - expensesPaise,
    savingsRate: incomePaise > 0 ? Math.round(((incomePaise - expensesPaise) / incomePaise) * 100) : null };
}

export function validateEntry(value: unknown): value is FinanceEntry {
  if (!value || typeof value !== 'object') return false;
  const e = value as Partial<FinanceEntry>;
  const categories: readonly string[] = e.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const date = typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? new Date(`${e.date}T00:00:00.000Z`) : null;
  const validDate = date !== null && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === e.date;
  return typeof e.id === 'string' && e.id.length <= 80 &&
    (e.kind === 'income' || e.kind === 'expense') && Number.isSafeInteger(e.amountPaise) &&
    (e.amountPaise ?? 0) > 0 && (e.amountPaise ?? 0) <= MAX_ENTRY_AMOUNT_PAISE && categories.includes(e.category ?? '') &&
    validDate &&
    typeof e.note === 'string' && e.note.length <= 100;
}

export function getMonthlyEntries(entries: FinanceEntry[], month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  return entries.filter((entry) => entry.date.startsWith(month));
}

export function categoryTotals(entries: FinanceEntry[]) {
  const totals = new Map<string, number>();
  for (const entry of entries) if (entry.kind === 'expense') {
    totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.amountPaise);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}

/** Average recorded expenses over up to three completed months with ledger activity. */
export function recurringExpenseEstimate(entries: FinanceEntry[], currentMonth: string): { amountPaise: number; months: number } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(currentMonth)) return null;
  const monthKeys: string[] = [];
  const current = new Date(`${currentMonth}-01T00:00:00Z`);
  for (let i = 1; i <= 3; i++) { const d = new Date(current); d.setUTCMonth(d.getUTCMonth() - i); monthKeys.push(d.toISOString().slice(0, 7)); }
  const monthly = new Map(monthKeys.map((m) => [m, 0]));
  for (const entry of entries) {
    if (entry.kind !== 'expense' || !monthly.has(entry.date.slice(0, 7))) continue;
    if (/\b(one[- ]?time|emergency|unexpected|repair)\b/i.test(entry.note)) continue;
    monthly.set(entry.date.slice(0, 7), monthly.get(entry.date.slice(0, 7))! + entry.amountPaise);
  }
  const activityMonths = monthKeys.filter((m) => entries.some((e) => e.date.startsWith(m)));
  if (activityMonths.length < 2) return null;
  const total = activityMonths.reduce((sum, m) => sum + (monthly.get(m) ?? 0), 0);
  const average = Math.round(total / activityMonths.length);
  return Number.isSafeInteger(average) ? { amountPaise: average, months: activityMonths.length } : null;
}
