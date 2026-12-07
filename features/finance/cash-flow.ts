export type CashFlowEvent = { id: string; label: string; kind: 'income' | 'expense'; amountPaise: number; date: string };
export type CashFlowInput = { openingPaise: number; monthlyIncomePaise: number; monthlyExpensePaise: number; months: 3 | 6 | 12; reservePaise: number; startMonth: string; events: CashFlowEvent[] };
export type CashFlowMonth = { month: string; openingPaise: number; incomePaise: number; expensesPaise: number; netPaise: number; closingPaise: number };
export type CashFlowResult = { rows: CashFlowMonth[]; firstShortageMonth: string | null; firstDepletionMonth: string | null; firstNegativeMonth: string | null; lowestBalancePaise: number; additionalReservePaise: number; recoveryMonth: string | null };
export const MAX_PLAN_PAISE = 100_000_000_000;
const safeAmount = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_PLAN_PAISE;
const validMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const validDate = (s: string) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export function shiftEventDate(dateText: string, months: number): string {
  if (!validDate(dateText) || !Number.isInteger(months) || months < 1 || months > 3) throw new Error('Invalid date shift');
  const date = new Date(`${dateText}T00:00:00Z`);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  target.setUTCDate(Math.min(date.getUTCDate(), new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()));
  return target.toISOString().slice(0, 10);
}

export function validateSavedPlan(value: unknown): value is { plan: { opening: string; income: string; expenses: string; reserve: string; months: 3 | 6 | 12 }; events: CashFlowEvent[] } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { plan?: unknown; events?: unknown };
  if (!candidate.plan || typeof candidate.plan !== 'object' || !Array.isArray(candidate.events) || candidate.events.length > 100) return false;
  const p = candidate.plan as Record<string, unknown>;
  if (![p.opening, p.income, p.expenses, p.reserve].every((v) => typeof v === 'string' && (v === '' || /^\d{1,9}(?:\.\d{1,2})?$/.test(v))) || (p.months !== 3 && p.months !== 6 && p.months !== 12)) return false;
  const ids = new Set<string>();
  for (const raw of candidate.events) {
    if (!raw || typeof raw !== 'object') return false;
    const e = raw as Partial<CashFlowEvent>;
    if (typeof e.id !== 'string' || e.id.length < 1 || e.id.length > 80 || ids.has(e.id) || typeof e.label !== 'string' || !e.label.trim() || e.label.length > 80 || (e.kind !== 'income' && e.kind !== 'expense') || !Number.isSafeInteger(e.amountPaise) || (e.amountPaise ?? 0) <= 0 || (e.amountPaise ?? 0) > MAX_PLAN_PAISE || typeof e.date !== 'string' || !validDate(e.date)) return false;
    ids.add(e.id);
  }
  return true;
}

export function projectCashFlow(input: CashFlowInput): CashFlowResult {
  if (!safeAmount(input.openingPaise) || !safeAmount(input.monthlyIncomePaise) || !safeAmount(input.monthlyExpensePaise) || !safeAmount(input.reservePaise)) throw new Error('Invalid amount');
  if (![3, 6, 12].includes(input.months) || !validMonth(input.startMonth) || !Array.isArray(input.events) || input.events.length > 100) throw new Error('Invalid forecast');
  const eventIds = new Set<string>();
  for (const e of input.events) {
    if (!e.id || e.id.length > 80 || eventIds.has(e.id) || !safeAmount(e.amountPaise) || !validDate(e.date) || !e.label || e.label.length > 80 || !['income', 'expense'].includes(e.kind)) throw new Error('Invalid event');
    eventIds.add(e.id);
  }
  let balance = input.openingPaise;
  const rows: CashFlowMonth[] = [];
  for (let i = 0; i < input.months; i++) {
    const d = new Date(`${input.startMonth}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i);
    const month = d.toISOString().slice(0, 7);
    const events = input.events.filter((e) => e.date.slice(0, 7) === month);
    const incomePaise = input.monthlyIncomePaise + events.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amountPaise, 0);
    const expensesPaise = input.monthlyExpensePaise + events.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amountPaise, 0);
    if (!Number.isSafeInteger(incomePaise) || !Number.isSafeInteger(expensesPaise)) throw new Error('Calculation exceeds safe range');
    const openingPaise = balance; balance += incomePaise - expensesPaise;
    if (!Number.isSafeInteger(balance) || Math.abs(balance) > MAX_PLAN_PAISE * 2) throw new Error('Calculation exceeds safe range');
    rows.push({ month, openingPaise, incomePaise, expensesPaise, netPaise: incomePaise - expensesPaise, closingPaise: balance });
  }
  const balances = [input.openingPaise, ...rows.map((r) => r.closingPaise)];
  const lowestBalancePaise = Math.min(...balances);
  const firstNegative = rows.find((r) => r.closingPaise < 0)?.month ?? null;
  const firstShortage = rows.find((r) => r.closingPaise <= input.reservePaise)?.month ?? null;
  const firstDepletionMonth = rows.find((r) => r.closingPaise <= 0)?.month ?? null;
  const recoveryMonth = firstNegative ? rows.find((r) => r.month > firstNegative && r.closingPaise >= 0)?.month ?? null : null;
  return { rows, firstShortageMonth: firstShortage, firstDepletionMonth, firstNegativeMonth: firstNegative, lowestBalancePaise, additionalReservePaise: Math.max(0, input.reservePaise - lowestBalancePaise), recoveryMonth };
}

export type Scenario = { expensePaise: number; incomeReductionPaise: number; extraMonthlyExpensePaise: number; durationMonths: number; affectedEventId?: string; delayMonths?: number };
export function simulateCashFlow(input: CashFlowInput, scenario: Scenario): CashFlowResult {
  projectCashFlow(input);
  if (!safeAmount(scenario.expensePaise) || !safeAmount(scenario.incomeReductionPaise) || !safeAmount(scenario.extraMonthlyExpensePaise) || ![1, 2, 3, 6, 12].includes(scenario.durationMonths) || (scenario.delayMonths !== undefined && ![1, 2, 3].includes(scenario.delayMonths))) throw new Error('Invalid scenario');
  let events = input.events.map((e) => ({ ...e }));
  if (scenario.affectedEventId && !input.events.some((e) => e.id === scenario.affectedEventId && e.kind === 'income')) throw new Error('Selected income event not found');
  const delayMonths = scenario.delayMonths;
  if (scenario.affectedEventId && delayMonths) events = events.map((e) => {
    if (e.id !== scenario.affectedEventId || e.kind !== 'income') return e;
    return { ...e, date: shiftEventDate(e.date, delayMonths) };
  });
  const months = input.months;
  const rows: CashFlowMonth[] = [];
  let balance = input.openingPaise;
  for (let i = 0; i < months; i++) {
    const d = new Date(`${input.startMonth}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i); const month = d.toISOString().slice(0, 7);
    const disrupted = i < scenario.durationMonths;
    const ev = events.filter((e) => e.date.slice(0, 7) === month);
    const reduction = disrupted && !scenario.affectedEventId ? Math.min(input.monthlyIncomePaise, scenario.incomeReductionPaise) : 0;
    const incomePaise = input.monthlyIncomePaise - reduction + ev.filter((e) => e.kind === 'income').reduce((s, e) => s + (disrupted && e.id === scenario.affectedEventId ? Math.max(0, e.amountPaise - scenario.incomeReductionPaise) : e.amountPaise), 0);
    const expensesPaise = input.monthlyExpensePaise + (disrupted ? scenario.extraMonthlyExpensePaise : 0) + ev.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amountPaise, 0) + (i === 0 ? scenario.expensePaise : 0);
    const openingPaise = balance; balance += incomePaise - expensesPaise;
    if (![incomePaise, expensesPaise, balance].every(Number.isSafeInteger) || Math.abs(balance) > MAX_PLAN_PAISE * 2) throw new Error('Calculation exceeds safe range');
    rows.push({ month, openingPaise, incomePaise, expensesPaise, netPaise: incomePaise - expensesPaise, closingPaise: balance });
  }
  const lowestBalancePaise = Math.min(input.openingPaise, ...rows.map((r) => r.closingPaise));
  const firstNegativeMonth = rows.find((r) => r.closingPaise < 0)?.month ?? null;
  const firstShortageMonth = rows.find((r) => r.closingPaise <= input.reservePaise)?.month ?? null;
  const firstDepletionMonth = rows.find((r) => r.closingPaise <= 0)?.month ?? null;
  const recoveryMonth = firstNegativeMonth ? rows.find((r) => r.month > firstNegativeMonth && r.closingPaise >= 0)?.month ?? null : null;
  return { rows, firstShortageMonth, firstDepletionMonth, firstNegativeMonth, lowestBalancePaise, additionalReservePaise: Math.max(0, input.reservePaise - lowestBalancePaise), recoveryMonth };
}
