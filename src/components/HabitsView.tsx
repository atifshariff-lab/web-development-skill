import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import { deleteHabit, saveHabit, toggleHabitLog } from '../lib/dataService';
import {
  addDaysToIsoDate,
  formatShortDate,
  formatWeekRange,
  getDaysInWeek,
  getLocalDateTimeParts,
  getWeekBoundsForDate,
} from '../shared/weekUtils';
import type { Habit, HabitLog, UserProfile } from '../shared/types';

interface HabitsViewProps {
  uid: string;
  profile: UserProfile;
  habits: Habit[];
  habitLogs: HabitLog[];
  onRefresh: () => Promise<void>;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function computeHabitStreaks(habitId: string, logs: HabitLog[], todayIso: string): {
  current: number;
  longest: number;
} {
  const completedDates = new Set(
    logs.filter((l) => l.habitId === habitId && l.completed).map((l) => l.date),
  );
  if (completedDates.size === 0) return { current: 0, longest: 0 };

  // Current streak ending today or yesterday
  let cursor = completedDates.has(todayIso)
    ? todayIso
    : completedDates.has(addDaysToIsoDate(todayIso, -1))
      ? addDaysToIsoDate(todayIso, -1)
      : '';
  let current = 0;
  while (cursor && completedDates.has(cursor)) {
    current += 1;
    cursor = addDaysToIsoDate(cursor, -1);
  }

  // Longest streak
  const sorted = Array.from(completedDates).sort();
  let longest = 0;
  let run = 0;
  let expectedNext = '';
  for (const d of sorted) {
    if (d === expectedNext) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    expectedNext = addDaysToIsoDate(d, 1);
  }

  return { current, longest };
}

export function HabitsView({ uid, profile, habits, habitLogs, onRefresh }: HabitsViewProps) {
  const tz = profile.timezone || 'UTC';
  const currentBounds = getWeekBoundsForDate(new Date(), tz);
  const todayIso = getLocalDateTimeParts(new Date(), tz).isoDate;

  const [selectedWeekStart, setSelectedWeekStart] = useState(currentBounds.weekStart);
  const [showForm, setShowForm] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Wellness');
  const [targetDaysPerWeek, setTargetDaysPerWeek] = useState(5);
  const [saving, setSaving] = useState(false);

  const weekDays = getDaysInWeek(selectedWeekStart);
  const activeHabits = habits.filter((h) => !h.archived);

  const logLookup = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const l of habitLogs) {
      map.set(`${l.habitId}_${l.date}`, l.completed);
    }
    return map;
  }, [habitLogs]);

  // Last 28 days for compact monthly heatmap
  const last28Days = useMemo(() => {
    return Array.from({ length: 28 }, (_, i) => addDaysToIsoDate(todayIso, i - 27));
  }, [todayIso]);

  const weeklySummary = useMemo(() => {
    const totalTarget = activeHabits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);
    const totalDone = activeHabits.reduce(
      (sum, h) =>
        sum + weekDays.filter((d) => logLookup.get(`${h.id}_${d}`) === true).length,
      0,
    );
    const pct = totalTarget > 0 ? Math.min(100, Math.round((totalDone / totalTarget) * 100)) : 0;
    return { totalTarget, totalDone, pct };
  }, [activeHabits, weekDays, logLookup]);

  const resetForm = () => {
    setEditingHabitId(null);
    setName('');
    setDescription('');
    setCategory('Wellness');
    setTargetDaysPerWeek(5);
    setShowForm(false);
  };

  const handleSaveHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveHabit(uid, {
        id: editingHabitId || '',
        name: name.trim(),
        description,
        category: category || 'Daily',
        targetDaysPerWeek,
        archived: false,
      });
      resetForm();
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDay = async (habitId: string, date: string) => {
    const currentlyDone = logLookup.get(`${habitId}_${date}`) === true;
    await toggleHabitLog(uid, habitId, date, !currentlyDone);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Habit Tracker
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track daily consistency, weekly targets, and streaks across your review cycle.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Habit</span>
        </button>
      </div>

      {/* Week Switcher & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedWeekStart(addDaysToIsoDate(selectedWeekStart, -7))}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold px-2">
            {formatWeekRange(selectedWeekStart)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedWeekStart(addDaysToIsoDate(selectedWeekStart, 7))}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedWeekStart(currentBounds.weekStart)}
            className="ml-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            This Week
          </button>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          Weekly Completion: <span className="font-semibold text-slate-900 dark:text-slate-100">{weeklySummary.pct}%</span> ({weeklySummary.totalDone}/{weeklySummary.totalTarget} logs)
        </div>
      </div>

      {/* Create / Edit Habit Form */}
      {showForm && (
        <form
          onSubmit={handleSaveHabit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold">
            {editingHabitId ? 'Edit Habit' : 'Create Custom Habit'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Habit Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., 30-min Morning Walk"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Wellness, Focus, Learning..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Weekly Target (Days)</label>
              <select
                value={targetDaysPerWeek}
                onChange={(e) => setTargetDaysPerWeek(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} days / week
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description (Optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cue or habit trigger..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white"
            >
              {saving ? 'Saving...' : editingHabitId ? 'Update Habit' : 'Save Habit'}
            </button>
          </div>
        </form>
      )}

      {/* Weekly Habit Matrix */}
      {activeHabits.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No habits created yet. Add your first daily habit to begin tracking weekly consistency.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-3.5 px-4 font-medium">Habit</th>
                {weekDays.map((d, idx) => (
                  <th key={d} className="py-3.5 px-2 text-center font-medium">
                    <div>{DAY_LABELS[idx]}</div>
                    <div className="font-mono text-[10px] text-slate-400">{formatShortDate(d)}</div>
                  </th>
                ))}
                <th className="py-3.5 px-3 text-right font-medium">Week</th>
                <th className="py-3.5 px-3 text-right font-medium">Streaks</th>
                <th className="py-3.5 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {activeHabits.map((h) => {
                const doneThisWeek = weekDays.filter(
                  (d) => logLookup.get(`${h.id}_${d}`) === true,
                ).length;
                const streaks = computeHabitStreaks(h.id, habitLogs, todayIso);
                return (
                  <tr key={h.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{h.name}</div>
                      <div className="text-xs text-slate-500">
                        {h.category} · Target {h.targetDaysPerWeek}d/wk
                      </div>
                    </td>
                    {weekDays.map((d) => {
                      const done = logLookup.get(`${h.id}_${d}`) === true;
                      return (
                        <td key={d} className="py-3.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleDay(h.id, d)}
                            aria-label={`Toggle ${h.name} on ${d}`}
                            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center border transition-colors ${
                              done
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-200 dark:border-slate-700 hover:border-blue-500 text-transparent'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                      {doneThisWeek}/{h.targetDaysPerWeek}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                      {streaks.current}d · Best {streaks.longest}d
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingHabitId(h.id);
                            setName(h.name);
                            setDescription(h.description || '');
                            setCategory(h.category);
                            setTargetDaysPerWeek(h.targetDaysPerWeek);
                            setShowForm(true);
                          }}
                          aria-label="Edit habit"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteHabit(uid, h.id);
                            await onRefresh();
                          }}
                          aria-label="Delete habit"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 28-Day Calendar Visualization */}
      {activeHabits.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="font-display text-lg font-semibold">28-Day Consistency Heatmap</h2>
          <p className="mt-1 text-xs text-slate-500">
            Daily aggregate completion intensity across all active habits.
          </p>
          <div className="mt-4 grid grid-cols-7 sm:grid-cols-14 gap-2">
            {last28Days.map((day) => {
              const count = activeHabits.filter(
                (h) => logLookup.get(`${h.id}_${day}`) === true,
              ).length;
              const ratio = activeHabits.length > 0 ? count / activeHabits.length : 0;
              const shade =
                ratio === 0
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  : ratio < 0.5
                    ? 'bg-emerald-200 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                    : ratio < 1
                      ? 'bg-emerald-400 dark:bg-emerald-700 text-white'
                      : 'bg-emerald-600 dark:bg-emerald-500 text-white';

              return (
                <div
                  key={day}
                  title={`${day}: ${count}/${activeHabits.length} habits`}
                  className={`p-2 rounded-lg text-center ${shade}`}
                >
                  <div className="font-mono text-[10px]">{day.slice(8)}</div>
                  <div className="font-mono tabular-nums text-[11px] font-semibold">
                    {count}/{activeHabits.length}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
