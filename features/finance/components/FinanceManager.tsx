'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '@/features/language/hooks/useLanguage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Alert';
import { categoryTotals, EXPENSE_CATEGORIES, FinanceEntry, getMonthlyEntries, INCOME_CATEGORIES, MAX_ENTRIES, recurringExpenseEstimate, summarize, toPaise, validateEntry } from '../finance-utils';
import { CashFlowEvent, projectCashFlow, shiftEventDate, simulateCashFlow, validateSavedPlan } from '../cash-flow';
import { calculateSavingsGoal, MAX_GOAL_AMOUNT_PAISE, MAX_SAVINGS_GOALS, SavingsGoal, validateSavingsGoals } from '../savings-goals';

const STORAGE_KEY = 'gramfinance_household_ledger_v1';
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);
const PLAN_KEY = 'gramfinance_cash_plan_v1';
const GOALS_KEY = 'gramfinance_savings_goals_v1';

export function FinanceManager() {
  const { t, language } = useLanguage();
  const copy = t.finance;
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [month, setMonth] = useState(thisMonth());
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>('food');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [budget, setBudget] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [storageUsable, setStorageUsable] = useState(false);
  const [message, setMessage] = useState('');
  const [planReady, setPlanReady] = useState(false);
  const [planUsable, setPlanUsable] = useState(true);
  const [plan, setPlan] = useState({ opening: '', income: '', expenses: '', reserve: '', months: 6 as 3 | 6 | 12 });
  const [events, setEvents] = useState<CashFlowEvent[]>([]);
  const [eventLabel, setEventLabel] = useState('');
  const [eventKind, setEventKind] = useState<'income' | 'expense'>('income');
  const [eventAmount, setEventAmount] = useState('');
  const [eventDate, setEventDate] = useState(`${thisMonth()}-15`);
  const [scenarioType, setScenarioType] = useState('medical');
  const [emergency, setEmergency] = useState('');
  const [incomeLoss, setIncomeLoss] = useState('');
  const [extraExpense, setExtraExpense] = useState('');
  const [disruption, setDisruption] = useState(1);
  const [affectedId, setAffectedId] = useState('');
  const [delayMonths, setDelayMonths] = useState(1);
  const [scenarioRun, setScenarioRun] = useState(false);
  const [estimateApplied, setEstimateApplied] = useState(false);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [goalsReady, setGoalsReady] = useState(false);
  const [goalsUsable, setGoalsUsable] = useState(true);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalSaved, setGoalSaved] = useState('0');
  const [goalDate, setGoalDate] = useState('');
  const [goalMessage, setGoalMessage] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (raw && (!Array.isArray(parsed) || parsed.some((item) => !validateEntry(item)))) { setStorageUsable(false); setMessage(copy.loadError); }
      else { setEntries(Array.isArray(parsed) ? parsed : []); setStorageUsable(true); }
      const savedBudget = localStorage.getItem(`${STORAGE_KEY}_budget`);
      if (savedBudget && /^\d{1,8}(?:\.\d{1,2})?$/.test(savedBudget)) setBudget(savedBudget);
    } catch { setMessage(copy.loadError); }
    setReady(true);
  }, [copy.loadError]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PLAN_KEY);
      if (raw) {
        const value: unknown = JSON.parse(raw);
        if (!validateSavedPlan(value)) throw new Error('invalid');
        const saved = value;
        setPlan(saved.plan); setEvents(saved.events);
      }
      setPlanUsable(true);
    } catch { setPlanUsable(false); setMessage(copy.storagePlanError); }
    setPlanReady(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!planReady || !planUsable) return;
    try { localStorage.setItem(PLAN_KEY, JSON.stringify({ plan, events })); }
    catch { setPlanUsable(false); setMessage(copy.saveError); }
  }, [plan, events, planReady, planUsable, copy.saveError]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(GOALS_KEY);
      if (raw !== null) {
        const stored: unknown = JSON.parse(raw);
        if (!validateSavingsGoals(stored)) throw new Error('invalid');
        setGoals(stored);
      }
      setGoalsUsable(true);
    } catch { setGoalsUsable(false); setGoalMessage(copy.goalStorageError); }
    setGoalsReady(true);
  }, [copy.goalStorageError]);
  useEffect(() => {
    if (!goalsReady || !goalsUsable) return;
    try { localStorage.setItem(GOALS_KEY, JSON.stringify(goals)); }
    catch { setGoalsUsable(false); setGoalMessage(copy.goalStorageError); }
  }, [goals, goalsReady, goalsUsable, copy.goalStorageError]);

  useEffect(() => {
    if (!ready || !storageUsable) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); }
    catch { setStorageUsable(false); setMessage(copy.saveError); }
  }, [entries, ready, storageUsable, copy.saveError]);
  useEffect(() => {
    if (ready && storageUsable) try { if (budget) localStorage.setItem(`${STORAGE_KEY}_budget`, budget); else localStorage.removeItem(`${STORAGE_KEY}_budget`); }
    catch { setStorageUsable(false); setMessage(copy.saveError); }
  }, [budget, ready, storageUsable, copy.saveError]);

  const visible = useMemo(() => getMonthlyEntries(entries, month).sort((a, b) => b.date.localeCompare(a.date)), [entries, month]);
  const totals = summarize(visible);
  const breakdown = categoryTotals(visible);
  const budgetPaise = toPaise(budget);
  const remaining = budgetPaise === null ? null : budgetPaise - totals.expensesPaise;
  const expenseEstimate = useMemo(() => recurringExpenseEstimate(entries, thisMonth()), [entries]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const amountPaise = toPaise(amount);
    if (amountPaise === null || !date || date > today() || note.length > 100) { setMessage(copy.invalid); return; }
    if (!editing && entries.length >= MAX_ENTRIES) { setMessage(copy.limitReached); return; }
    const entry: FinanceEntry = { id: editing ?? crypto.randomUUID(), kind, amountPaise, category, date, note: note.trim() };
    setEntries((current) => editing ? current.map((item) => item.id === editing ? entry : item) : [entry, ...current]);
    setEditing(null); setAmount(''); setNote(''); setDate(today()); setMessage(copy.saved);
  }
  function edit(entry: FinanceEntry) {
    setEditing(entry.id); setKind(entry.kind); setAmount((entry.amountPaise / 100).toFixed(2)); setCategory(entry.category); setDate(entry.date); setNote(entry.note);
    document.getElementById('finance-entry-form')?.scrollIntoView({ behavior: 'smooth' });
  }
  function saveGoal(event: FormEvent) {
    event.preventDefault();
    const targetPaise = parsePlanAmount(goalTarget, false);
    const savedPaise = parsePlanAmount(goalSaved);
    const validDate = !goalDate || (/^\d{4}-\d{2}-\d{2}$/.test(goalDate) && new Date(`${goalDate}T00:00:00.000Z`).toISOString().slice(0, 10) === goalDate);
    if (!goalName.trim() || goalName.trim().length > 60 || targetPaise === null || targetPaise > MAX_GOAL_AMOUNT_PAISE || savedPaise === null || savedPaise > MAX_GOAL_AMOUNT_PAISE || !validDate || (!goalId && goals.length >= MAX_SAVINGS_GOALS)) { setGoalMessage(copy.goalInvalid); return; }
    const id = goalId ?? crypto.randomUUID();
    if (!goalId && goals.some((item) => item.id === id)) { setGoalMessage(copy.goalInvalid); return; }
    const goal: SavingsGoal = { id, name: goalName.trim(), targetPaise, savedPaise, targetDate: goalDate || null };
    setGoals((current) => goalId ? current.map((item) => item.id === goalId ? goal : item) : [...current, goal]);
    setGoalId(null); setGoalName(''); setGoalTarget(''); setGoalSaved('0'); setGoalDate(''); setGoalMessage(copy.goalSaved);
  }
  const labels = (kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((key) => [key, copy.categories[key as keyof typeof copy.categories]] as const);
  const money = (paise: number) => new Intl.NumberFormat(language === 'kn' ? 'kn-IN' : 'en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);
  const parsePlanAmount = (raw: string, allowZero = true) => {
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw)) return null;
    const [whole, fraction = ''] = raw.split('.'); const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return Number.isSafeInteger(result) && result <= 100_000_000_000 && (allowZero || result > 0) ? result : null;
  };
  let cashInput = null as ReturnType<typeof buildInput>;
  function buildInput() {
    const openingPaise = parsePlanAmount(plan.opening), monthlyIncomePaise = parsePlanAmount(plan.income), monthlyExpensePaise = parsePlanAmount(plan.expenses), reservePaise = plan.reserve ? parsePlanAmount(plan.reserve) : 0;
    if (openingPaise === null || monthlyIncomePaise === null || monthlyExpensePaise === null || reservePaise === null) return null;
    return { openingPaise, monthlyIncomePaise, monthlyExpensePaise, reservePaise, months: plan.months, startMonth: thisMonth(), events };
  }
  cashInput = buildInput();
  const selectedEvent = events.find((event) => event.id === affectedId && event.kind === 'income');
  const delayedDate = scenarioType === 'delay' && selectedEvent ? shiftEventDate(selectedEvent.date, delayMonths) : null;
  let projected = null as ReturnType<typeof projectCashFlow> | null;
  let simulated = null as ReturnType<typeof simulateCashFlow> | null;
  const scenario = scenarioType === 'medical'
    ? { expensePaise: parsePlanAmount(emergency) ?? 0, incomeReductionPaise: 0, extraMonthlyExpensePaise: 0, durationMonths: 1 }
    : scenarioType === 'job'
      ? { expensePaise: 0, incomeReductionPaise: parsePlanAmount(incomeLoss) ?? 0, extraMonthlyExpensePaise: 0, durationMonths: disruption }
      : scenarioType === 'crop'
        ? { expensePaise: 0, incomeReductionPaise: parsePlanAmount(incomeLoss) ?? 0, extraMonthlyExpensePaise: 0, durationMonths: disruption, ...(affectedId ? { affectedEventId: affectedId } : {}) }
        : scenarioType === 'delay'
          ? { expensePaise: 0, incomeReductionPaise: 0, extraMonthlyExpensePaise: 0, durationMonths: 1, ...(affectedId ? { affectedEventId: affectedId, delayMonths } : {}) }
          : scenarioType === 'costs'
            ? { expensePaise: 0, incomeReductionPaise: 0, extraMonthlyExpensePaise: parsePlanAmount(extraExpense) ?? 0, durationMonths: disruption }
            : { expensePaise: parsePlanAmount(emergency) ?? 0, incomeReductionPaise: parsePlanAmount(incomeLoss) ?? 0, extraMonthlyExpensePaise: parsePlanAmount(extraExpense) ?? 0, durationMonths: disruption };
  try { if (cashInput) projected = projectCashFlow(cashInput); if (scenarioRun && cashInput && (scenarioType !== 'crop' && scenarioType !== 'delay' || Boolean(affectedId))) simulated = simulateCashFlow(cashInput, scenario); }
  catch { projected = null; simulated = null; }

  if (!ready) return <p role="status" className="p-8 text-center">{copy.loading}</p>;
  return <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 pb-24">
    <header><h1 className="text-3xl font-bold">{copy.title}</h1><p className="mt-2 text-muted-ink">{copy.intro}</p></header>
    <Alert variant="info"><strong>{copy.localTitle}</strong> {copy.localWarning}</Alert>
    {!storageUsable && <Alert variant="danger">{copy.storageUnavailable}</Alert>}
    {message && <p role="status" aria-live="polite" className="text-sm text-primary">{message}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3"><label className="font-semibold">{copy.month}<input aria-label={copy.month} type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="ml-3 rounded border p-2" /></label>
      <label>{copy.budget}<span className="sr-only"> ({copy.rupees})</span><input type="number" min="0.01" step="0.01" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="0.00" className="ml-2 w-32 rounded border p-2" /></label></div>
    <section aria-label={copy.summary} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[[copy.income, totals.incomePaise], [copy.expenses, totals.expensesPaise], [copy.balance, totals.balancePaise]].map(([label, value]) => <Card key={label as string} className="p-4"><p className="text-sm text-muted-ink">{label}</p><p className="mt-1 text-2xl font-bold">{money(value as number)}</p></Card>)}
      <Card className="p-4"><p className="text-sm text-muted-ink">{copy.savingsRate}</p><p className="mt-1 text-2xl font-bold">{totals.savingsRate === null ? copy.noIncome : `${totals.savingsRate}%`}</p></Card>
    </section>
    {budgetPaise !== null && <Card className="p-4"><p>{copy.budgetUsed}: {money(totals.expensesPaise)} / {money(budgetPaise)}</p><progress className="mt-2 h-3 w-full accent-primary" value={Math.min(totals.expensesPaise, budgetPaise)} max={budgetPaise} aria-label={copy.budgetUsed} /><p className={remaining !== null && remaining < 0 ? 'mt-2 font-semibold text-red-700' : 'mt-2'}>{remaining !== null && remaining < 0 ? copy.overBudget : copy.left}: {money(Math.abs(remaining ?? 0))}</p></Card>}
    <section id="financial-planning" className="space-y-4" aria-labelledby="planning-heading">
      <Card className="space-y-4 p-5"><h2 id="planning-heading" className="text-2xl font-bold">{copy.planning}</h2><p className="text-lg font-semibold">{copy.planningQuestion}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{([[copy.openingFunds, 'opening'], [copy.regularIncome, 'income'], [copy.regularExpenses, 'expenses']] as const).map(([label, key]) => <label key={key} className="grid gap-1">{label}<input inputMode="decimal" type="number" min="0" step="0.01" value={plan[key]} disabled={!planUsable} onChange={(e) => setPlan((p) => ({ ...p, [key]: e.target.value }))} className="rounded border p-2" /></label>)}
          <label className="grid gap-1">{copy.duration}<select value={plan.months} onChange={(e) => setPlan((p) => ({ ...p, months: Number(e.target.value) as 3 | 6 | 12 }))} className="rounded border p-2"><option value={3}>3 {copy.months}</option><option value={6}>6 {copy.months}</option><option value={12}>12 {copy.months}</option></select></label>
          <label className="grid gap-1">{copy.reserve}<input inputMode="decimal" type="number" min="0" step="0.01" value={plan.reserve} disabled={!planUsable} onChange={(e) => setPlan((p) => ({ ...p, reserve: e.target.value }))} className="rounded border p-2" /></label></div>
        {expenseEstimate && <p className="rounded bg-gray-50 p-3 text-sm">{copy.estimate} ({expenseEstimate.months} {copy.months}): {money(expenseEstimate.amountPaise)} <Button type="button" variant="secondary" disabled={!planUsable} onClick={() => { setPlan((p) => ({ ...p, expenses: (expenseEstimate.amountPaise / 100).toFixed(2) })); setEstimateApplied(true); }}>{copy.useEstimate}</Button>{estimateApplied && <span className="ml-2">{copy.estimateApplied}</span>}</p>}
        {!planUsable && <Alert variant="danger">{copy.storageUnavailable}</Alert>}
        <details><summary className="cursor-pointer font-semibold">{copy.addEvent}</summary><form className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); const amountPaise = parsePlanAmount(eventAmount, false); if (!eventLabel.trim() || eventLabel.length > 80 || amountPaise === null || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || Number.isNaN(Date.parse(`${eventDate}T00:00:00Z`)) || events.length >= 100) { setMessage(copy.planningValidation); return; } setEvents((old) => [...old, { id: crypto.randomUUID(), label: eventLabel.trim(), kind: eventKind, amountPaise, date: eventDate }]); setEventLabel(''); setEventAmount(''); }}>
          <label className="grid gap-1">{copy.eventName}<input required maxLength={80} value={eventLabel} onChange={(e) => setEventLabel(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.eventKind}<select value={eventKind} onChange={(e) => setEventKind(e.target.value as 'income' | 'expense')} className="rounded border p-2"><option value="income">{copy.income}</option><option value="expense">{copy.expenses}</option></select></label>
          <label className="grid gap-1">{copy.eventAmount}<input required inputMode="decimal" type="number" min="0.01" step="0.01" value={eventAmount} onChange={(e) => setEventAmount(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.eventDate}<input required type="date" min={`${thisMonth()}-01`} value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="rounded border p-2" /></label><Button type="submit" disabled={!planUsable}>{copy.saveEvent}</Button>
        </form></details>
        {events.length ? <ul className="space-y-2">{events.map((ev) => <li key={ev.id} className="flex flex-wrap justify-between gap-2 rounded border p-3"><span>{ev.label} · {ev.date} · {ev.kind === 'income' ? copy.income : copy.expenses}</span><span className="flex items-center gap-3"><strong>{money(ev.amountPaise)}</strong><Button variant="secondary" disabled={!planUsable} onClick={() => setEvents((old) => old.filter((x) => x.id !== ev.id))}>{copy.deleteEvent}</Button></span></li>)}</ul> : <p className="text-muted-ink">{copy.eventsEmpty}</p>}
        {!cashInput && <p role="alert" className="text-red-700">{copy.planningValidation}</p>}{cashInput && !projected && <p role="alert" className="text-red-700">{copy.forecastError}</p>}
        {projected && cashInput && <><h3 className="text-xl font-bold">{copy.projection}</h3><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{projected.rows.map((r) => <div key={r.month} className="rounded border p-3"><div className="flex justify-between"><strong>{r.month}</strong><strong>{money(r.closingPaise)}</strong></div><p className="text-sm text-muted-ink">{copy.income}: {money(r.incomePaise)} · {copy.expenses}: {money(r.expensesPaise)}</p><div className="mt-2 h-2 rounded bg-gray-200" role="img" aria-label={`${r.month}: ${money(r.closingPaise)}`}><div className={`h-2 rounded ${r.closingPaise < 0 ? 'bg-red-600' : r.closingPaise === 0 ? 'bg-amber-500' : 'bg-green-700'}`} style={{ width: `${r.closingPaise === 0 ? 0 : Math.min(100, Math.abs(r.closingPaise) / Math.max(1, cashInput.openingPaise, ...projected.rows.map((x) => Math.abs(x.closingPaise))) * 100)}%` }} /></div></div>)}</div>
          <p>{projected.firstShortageMonth ? `${copy.reserveWarningLabel}: ${projected.firstShortageMonth}` : copy.noShortage}</p><p>{projected.firstDepletionMonth ? `${copy.depletion}: ${projected.firstDepletionMonth}` : copy.noDepletion}</p><p>{projected.firstNegativeMonth ? `${copy.insufficientFundsLabel}: ${projected.firstNegativeMonth}` : copy.noNegative}</p><p>{copy.reserveNeeded}: <strong>{money(projected.additionalReservePaise)}</strong></p>{projected.recoveryMonth ? <p>{copy.recovery}: {projected.recoveryMonth}</p> : projected.firstNegativeMonth ? <p>{copy.noRecovery}</p> : null}
          {(projected.firstNegativeMonth || projected.firstShortageMonth) && <p className="flex flex-wrap gap-4"><a className="text-primary underline" href="/learn">{copy.learningLink}</a><a className="text-primary underline" href="/schemes">{copy.schemesLink}</a></p>}
          <p className="text-sm text-muted-ink">{copy.assumptions}</p>
          <details><summary className="cursor-pointer text-lg font-semibold">{copy.simulator}</summary><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid gap-1">{copy.scenarioType}<select value={scenarioType} onChange={(e) => { setScenarioType(e.target.value); setScenarioRun(false); }} className="rounded border p-2"><option value="medical">{copy.scenarioMedical}</option><option value="crop">{copy.scenarioCrop}</option><option value="job">{copy.scenarioJob}</option><option value="delay">{copy.scenarioDelay}</option><option value="costs">{copy.scenarioCosts}</option><option value="custom">{copy.scenarioCustom}</option></select></label>
            {(scenarioType === 'delay' || scenarioType === 'crop') && <><label className="grid gap-1">{scenarioType === 'delay' ? copy.eventToDelay : copy.incomeSource}<select value={affectedId} onChange={(e) => setAffectedId(e.target.value)} className="rounded border p-2"><option value="">—</option>{events.filter((e) => e.kind === 'income').map((e) => <option key={e.id} value={e.id}>{e.label} ({e.date})</option>)}</select></label>{scenarioType === 'delay' && <label className="grid gap-1">{copy.delay}<select value={delayMonths} onChange={(e) => setDelayMonths(Number(e.target.value))} className="rounded border p-2"><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>}{scenarioType === 'crop' && <><p className="sm:col-span-2 text-sm text-muted-ink">{copy.cropScenarioHelp}</p><label className="grid gap-1">{copy.incomeLoss}<input type="number" min="0" step="0.01" value={incomeLoss} onChange={(e) => setIncomeLoss(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.disruption}<select value={disruption} onChange={(e) => setDisruption(Number(e.target.value))} className="rounded border p-2">{[1, 2, 3, 6, 12].filter((n) => n <= plan.months).map((n) => <option key={n} value={n}>{n}</option>)}</select></label></>}</>}
            {scenarioType === 'medical' && <label className="grid gap-1">{copy.emergency}<input type="number" min="0" step="0.01" value={emergency} onChange={(e) => setEmergency(e.target.value)} className="rounded border p-2" /></label>}
            {scenarioType === 'job' && <><p className="sm:col-span-2 text-sm text-muted-ink">{copy.jobScenarioHelp}</p><label className="grid gap-1">{copy.incomeLoss}<input type="number" min="0" step="0.01" value={incomeLoss} onChange={(e) => setIncomeLoss(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.disruption}<select value={disruption} onChange={(e) => setDisruption(Number(e.target.value))} className="rounded border p-2">{[1, 2, 3, 6, 12].filter((n) => n <= plan.months).map((n) => <option key={n} value={n}>{n}</option>)}</select></label></>}
            {scenarioType === 'costs' && <><label className="grid gap-1">{copy.extraExpense}<input type="number" min="0" step="0.01" value={extraExpense} onChange={(e) => setExtraExpense(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.disruption}<select value={disruption} onChange={(e) => setDisruption(Number(e.target.value))} className="rounded border p-2">{[1, 2, 3, 6, 12].filter((n) => n <= plan.months).map((n) => <option key={n} value={n}>{n}</option>)}</select></label></>}
            {scenarioType === 'custom' && <><label className="grid gap-1">{copy.emergency}<input type="number" min="0" step="0.01" value={emergency} onChange={(e) => setEmergency(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.incomeLoss}<input type="number" min="0" step="0.01" value={incomeLoss} onChange={(e) => setIncomeLoss(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.extraExpense}<input type="number" min="0" step="0.01" value={extraExpense} onChange={(e) => setExtraExpense(e.target.value)} className="rounded border p-2" /></label><label className="grid gap-1">{copy.disruption}<select value={disruption} onChange={(e) => setDisruption(Number(e.target.value))} className="rounded border p-2">{[1, 2, 3, 6, 12].filter((n) => n <= plan.months).map((n) => <option key={n} value={n}>{n}</option>)}</select></label></>}
            {scenarioType === 'delay' && <p className="sm:col-span-2 text-sm text-muted-ink">{copy.delayScenarioHelp}</p>}
            <Button type="button" disabled={(scenarioType === 'crop' || scenarioType === 'delay') && !affectedId} onClick={() => setScenarioRun(true)}>{copy.runScenario}</Button></div>
            {scenarioRun && simulated && projected && cashInput && <div className="mt-4 space-y-3"><h4 className="font-bold">{copy.simulated}</h4>{scenarioType === 'medical' && (parsePlanAmount(emergency) ?? 0) > cashInput.openingPaise && <p role="alert" className="text-red-700">{copy.immediateShortage}</p>}<p>{simulated.firstDepletionMonth ? `${copy.availableDuration}: ${simulated.firstDepletionMonth}` : copy.noDepletion}</p><p>{simulated.firstNegativeMonth ? `${copy.insufficientFundsLabel}: ${simulated.firstNegativeMonth}` : copy.noNegative}</p><p>{copy.reserveNeeded}: {money(simulated.additionalReservePaise)}</p><div className="grid gap-2 sm:grid-cols-2">{simulated.rows.map((r, i) => { const baselineRow = projected.rows[i]; return <p key={r.month} className="rounded border p-2">{r.month}: {money(r.closingPaise)} <span className="text-muted-ink">({copy.baseline}: {baselineRow ? money(baselineRow.closingPaise) : '—'})</span></p>; })}</div>{delayedDate && <p>{copy.delayRevisedDate}: {selectedEvent?.date} → {delayedDate.slice(0, 7)}{projected.rows.at(-1)?.month && delayedDate.slice(0, 7) > (projected.rows.at(-1)?.month ?? '') ? ` (${copy.outsideForecast})` : ''}</p>}</div>}</details>
        </>}
      </Card>
    </section>
    <section aria-labelledby="savings-goals-heading">
      <Card className="space-y-4 p-5"><div><h2 id="savings-goals-heading" className="text-2xl font-bold">{copy.goalsTitle}</h2><p className="mt-1 text-sm text-muted-ink">{copy.goalsPrivacy}</p></div>
        {!goalsUsable && <Alert variant="danger">{copy.goalStorageError}</Alert>}{goalMessage && <p role="status" aria-live="polite">{goalMessage}</p>}
        <p className="text-sm text-muted-ink">{copy.goalMonthRule}</p>
        <form onSubmit={saveGoal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1">{copy.goalName}<input required maxLength={60} value={goalName} disabled={!goalsUsable} onChange={(e) => setGoalName(e.target.value)} className="rounded border p-2" placeholder={copy.goalExamples} /></label>
          <label className="grid gap-1">{copy.goalTarget}<input required inputMode="decimal" type="number" min="0.01" step="0.01" value={goalTarget} disabled={!goalsUsable} onChange={(e) => setGoalTarget(e.target.value)} className="rounded border p-2" /></label>
          <label className="grid gap-1">{copy.goalSavedAmount}<input required inputMode="decimal" type="number" min="0" step="0.01" value={goalSaved} disabled={!goalsUsable} onChange={(e) => setGoalSaved(e.target.value)} className="rounded border p-2" /></label>
          <label className="grid gap-1">{copy.goalDate}<input type="date" value={goalDate} disabled={!goalsUsable} onChange={(e) => setGoalDate(e.target.value)} className="rounded border p-2" /></label>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={!goalsUsable}>{goalId ? copy.goalUpdate : copy.goalAdd}</Button>{goalId && <Button type="button" variant="secondary" onClick={() => { setGoalId(null); setGoalName(''); setGoalTarget(''); setGoalSaved('0'); setGoalDate(''); }}>{copy.cancel}</Button>}</div>
        </form>
        {!goalsReady ? <p role="status">{copy.loading}</p> : goals.length === 0 ? <p className="rounded border p-4 text-muted-ink">{copy.goalsEmpty}</p> : <ul className="grid gap-3 md:grid-cols-2">{goals.map((goal) => { const metrics = calculateSavingsGoal(goal, thisMonth()); return <li key={goal.id} className="rounded border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{goal.name}</h3><p className="text-sm text-muted-ink">{metrics.completed ? copy.goalComplete : `${copy.goalLeft}: ${money(metrics.remainingPaise)}`}</p></div><strong>{metrics.progressPercent}%</strong></div><progress className="mt-2 h-3 w-full accent-primary" value={metrics.progressPercent} max={100} aria-label={`${goal.name}: ${metrics.progressPercent}%`} /><p className="mt-2 text-sm">{copy.goalSavedAmount}: {money(goal.savedPaise)} / {money(goal.targetPaise)}</p>{goal.targetDate && <p className="text-sm">{copy.goalDate}: {goal.targetDate}{metrics.expired && ` · ${copy.goalExpired}`}</p>}{metrics.requiredMonthlyPaise !== null && !metrics.completed && !metrics.expired && <p className="text-sm">{copy.goalMonthly}: {money(metrics.requiredMonthlyPaise)}</p>}<div className="mt-3 flex gap-2"><Button type="button" variant="secondary" disabled={!goalsUsable} onClick={() => { setGoalId(goal.id); setGoalName(goal.name); setGoalTarget((goal.targetPaise / 100).toFixed(2)); setGoalSaved((goal.savedPaise / 100).toFixed(2)); setGoalDate(goal.targetDate ?? ''); }}>{copy.edit}</Button><Button type="button" variant="secondary" disabled={!goalsUsable} onClick={() => { if (window.confirm(copy.goalDeleteConfirm)) setGoals((current) => current.filter((item) => item.id !== goal.id)); }}>{copy.delete}</Button></div></li>; })}</ul>}
      </Card>
    </section>
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-5"><h2 className="mb-4 text-xl font-bold">{editing ? copy.edit : copy.add}</h2><form id="finance-entry-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">{copy.type}<select value={kind} onChange={(e) => { const next = e.target.value as 'income' | 'expense'; setKind(next); setCategory(next === 'income' ? 'crop' : 'food'); }} className="rounded border p-2"><option value="income">{copy.income}</option><option value="expense">{copy.expenses}</option></select></label>
        <label className="grid gap-1">{copy.amount}<input required inputMode="decimal" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="rounded border p-2" placeholder="0.00" /></label>
        <label className="grid gap-1">{copy.category}<select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded border p-2">{labels.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="grid gap-1">{copy.date}<input required type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} className="rounded border p-2" /></label>
        <label className="grid gap-1 sm:col-span-2">{copy.note}<input maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} className="rounded border p-2" /></label>
        <div className="flex gap-2"><Button type="submit" disabled={!storageUsable}>{editing ? copy.update : copy.save}</Button>{editing && <Button type="button" variant="secondary" onClick={() => { setEditing(null); setAmount(''); setNote(''); }}>{copy.cancel}</Button>}</div>
      </form></Card>
      <Card className="p-5"><h2 className="mb-4 text-xl font-bold">{copy.breakdown}</h2>{breakdown.length ? <ul className="space-y-3">{breakdown.map(([key, amount]) => <li key={key} className="flex justify-between gap-2"><span>{copy.categories[key as keyof typeof copy.categories]}</span><strong>{money(amount)} <span className="text-sm font-normal text-muted-ink">({totals.expensesPaise ? Math.round(amount / totals.expensesPaise * 100) : 0}%)</span></strong></li>)}</ul> : <p className="text-muted-ink">{copy.noBreakdown}</p>}
        <div className="mt-5 border-t pt-4"><h3 className="font-semibold">{copy.insights}</h3><p className="mt-2 text-muted-ink">{totals.incomePaise === 0 ? copy.insightNoIncome : totals.balancePaise < 0 ? copy.insightNegative : totals.balancePaise === 0 ? copy.insightEven : copy.insightPositive}</p></div></Card>
    </div>
    <section><h2 className="mb-3 text-xl font-bold">{copy.history} ({visible.length})</h2>{visible.length === 0 ? <Card className="p-8 text-center text-muted-ink">{copy.empty}</Card> : <div className="space-y-2">{visible.map((entry) => <Card key={entry.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-semibold">{copy.categories[entry.category as keyof typeof copy.categories]}{entry.note && ` · ${entry.note}`}</p><p className="text-sm text-muted-ink">{entry.date} · {entry.kind === 'income' ? copy.income : copy.expenses}</p></div><div className="flex items-center gap-3"><strong className={entry.kind === 'income' ? 'text-green-800' : 'text-ink'}>{entry.kind === 'income' ? '+' : '−'}{money(entry.amountPaise)}</strong><Button variant="secondary" onClick={() => edit(entry)}>{copy.edit}</Button><Button variant="secondary" onClick={() => { if (window.confirm(copy.confirmDelete)) { setEntries((items) => items.filter((item) => item.id !== entry.id)); setMessage(copy.deleted); } }}>{copy.delete}</Button></div></Card>)}</div>}</section>
  </div>;
}
