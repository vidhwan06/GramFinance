'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '@/features/language/hooks/useLanguage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Alert';
import { categoryTotals, EXPENSE_CATEGORIES, FinanceEntry, getMonthlyEntries, INCOME_CATEGORIES, MAX_ENTRIES, summarize, toPaise, validateEntry } from '../finance-utils';

const STORAGE_KEY = 'gramfinance_household_ledger_v1';
const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);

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

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) setEntries(parsed.filter(validateEntry));
      const savedBudget = localStorage.getItem(`${STORAGE_KEY}_budget`);
      if (savedBudget && /^\d{1,8}(?:\.\d{1,2})?$/.test(savedBudget)) setBudget(savedBudget);
      setStorageUsable(true);
    } catch { setMessage(copy.loadError); }
    setReady(true);
  }, [copy.loadError]);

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
  const labels = (kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((key) => [key, copy.categories[key as keyof typeof copy.categories]] as const);
  const money = (paise: number) => new Intl.NumberFormat(language === 'kn' ? 'kn-IN' : 'en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);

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
