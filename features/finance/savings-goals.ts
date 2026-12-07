export type SavingsGoal = {
  id: string;
  name: string;
  targetPaise: number;
  savedPaise: number;
  targetDate: string | null;
};

export const MAX_SAVINGS_GOALS = 50;
export const MAX_GOAL_AMOUNT_PAISE = 100_000_000_000;

function validDate(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) &&
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

export function validateSavingsGoal(value: unknown): value is SavingsGoal {
  if (!value || typeof value !== 'object') return false;
  const goal = value as Partial<SavingsGoal>;
  return typeof goal.id === 'string' && goal.id.length > 0 && goal.id.length <= 80 &&
    typeof goal.name === 'string' && goal.name.trim().length > 0 && goal.name.length <= 60 &&
    Number.isSafeInteger(goal.targetPaise) && (goal.targetPaise ?? 0) > 0 && (goal.targetPaise ?? 0) <= MAX_GOAL_AMOUNT_PAISE &&
    Number.isSafeInteger(goal.savedPaise) && (goal.savedPaise ?? -1) >= 0 && (goal.savedPaise ?? 0) <= MAX_GOAL_AMOUNT_PAISE &&
    (goal.targetDate === null || (typeof goal.targetDate === 'string' && validDate(goal.targetDate)));
}

export function validateSavingsGoals(value: unknown): value is SavingsGoal[] {
  if (!Array.isArray(value) || value.length > MAX_SAVINGS_GOALS || !value.every(validateSavingsGoal)) return false;
  return new Set(value.map((goal) => goal.id)).size === value.length;
}

/** Deadline-month convention: count the current month as month 1, through the target month inclusive. */
export function calculateSavingsGoal(goal: SavingsGoal, currentMonth: string) {
  const remainingPaise = Math.max(0, goal.targetPaise - goal.savedPaise);
  const completed = goal.savedPaise >= goal.targetPaise;
  const current = /^\d{4}-(0[1-9]|1[0-2])$/.test(currentMonth) ? currentMonth : '';
  const deadlineMonth = goal.targetDate?.slice(0, 7) ?? null;
  const expired = Boolean(deadlineMonth && current && deadlineMonth < current && !completed);
  let requiredMonthlyPaise: number | null = null;
  if (completed) requiredMonthlyPaise = 0;
  else if (deadlineMonth && current && !expired) {
    const [year, month] = current.split('-').map(Number);
    const [targetYear, targetMonth] = deadlineMonth.split('-').map(Number);
    const months = (targetYear - year) * 12 + targetMonth - month + 1;
    requiredMonthlyPaise = Math.ceil(remainingPaise / months);
  }
  return {
    remainingPaise,
    progressPercent: Math.min(100, Math.round((goal.savedPaise / goal.targetPaise) * 100)),
    completed,
    expired,
    requiredMonthlyPaise,
  };
}
