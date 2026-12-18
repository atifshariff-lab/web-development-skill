import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Send,
} from 'lucide-react';
import {
  addJournalEntry,
  computeReviewStreak,
  saveGoal,
} from '../lib/dataService';
import {
  calculateProductivityScore,
  formatShortDate,
  formatWeekRange,
  getDaysInWeek,
  getLocalDateTimeParts,
  getWeekBoundsForDate,
} from '../shared/weekUtils';
import type {
  AchievementBadge,
  AiWeeklyInsight,
  Goal,
  Habit,
  HabitLog,
  JournalEntry,
  UserProfile,
  WeeklyReview,
} from '../shared/types';
import type { NavSection } from './AppShell';

interface DashboardViewProps {
  uid: string;
  profile: UserProfile;
  reviews: WeeklyReview[];
  goals: Goal[];
  habits: Habit[];
  habitLogs: HabitLog[];
  insights: AiWeeklyInsight[];
  journalEntries: JournalEntry[];
  badges: AchievementBadge[];
  onNavigate: (section: NavSection, weekStart?: string) => void;
  onRefresh: () => Promise<void>;
}

export function DashboardView({
  uid,
  profile,
  reviews,
  goals,
  habits,
  habitLogs,
  insights,
  journalEntries,
  badges,
  onNavigate,
  onRefresh,
}: DashboardViewProps) {
  const tz = profile.timezone || 'UTC';
  const now = new Date();
  const localParts = getLocalDateTimeParts(now, tz);
  const { weekStart, weekEnd, prevWeekStart } = getWeekBoundsForDate(now, tz);
  const weekDays = getDaysInWeek(weekStart);

  const [journalText, setJournalText] = useState('');
  const [savingJournal, setSavingJournal] = useState(false);

  const greeting =
    localParts.hour < 12 ? 'Good morning' : localParts.hour < 17 ? 'Good afternoon' : 'Good evening';

  const currentReview = reviews.find((r) => r.weekStart === weekStart);
  const previousReview = reviews.find((r) => r.weekStart === prevWeekStart);
  const latestInsight = insights[0];

  const activeHabits = habits.filter((h) => !h.archived);
  const weekHabitLogs = habitLogs.filter((l) => l.completed && weekDays.includes(l.date));
  const habitTargetTotal = activeHabits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);
  const habitPct =
    habitTargetTotal > 0 ? Math.min(100, Math.round((weekHabitLogs.length / habitTargetTotal) * 100)) : 0;

  const currentWeekGoals = goals.filter((g) => g.weekStart === weekStart);
  const completedWeekGoals = currentWeekGoals.filter((g) => g.status === 'completed');
  const inProgressWeekGoals = currentWeekGoals.filter((g) => g.status === 'in_progress');
  const pendingGoals = goals.filter((g) => g.status === 'pending' || g.status === 'in_progress');

  const liveProductivityScore = calculateProductivityScore({
    weeklyRating: currentReview?.weeklyRating ?? previousReview?.weeklyRating ?? 7,
    completedGoals: completedWeekGoals.length,
    inProgressGoals: inProgressWeekGoals.length,
    totalGoals: currentWeekGoals.length,
    habitCompletions: weekHabitLogs.length,
    habitTargetTotal,
  });

  const { currentStreak, longestStreak } = useMemo(
    () => computeReviewStreak(reviews, tz),
    [reviews, tz],
  );

  const chartData = useMemo(() => {
    const sorted = [...reviews]
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      .slice(-8);
    return sorted.map((r) => ({
      week: formatShortDate(r.weekStart),
      productivity: r.productivityScore,
      rating: r.weeklyRating * 10,
    }));
  }, [reviews]);

  const recentAchievements = useMemo(() => {
    const items: Array<{ text: string; week: string }> = [];
    for (const r of reviews) {
      for (const ach of r.achievements || []) {
        items.push({ text: ach, week: r.weekStart });
      }
      if (r.biggestAchievement) {
        items.push({ text: r.biggestAchievement, week: r.weekStart });
      }
    }
    return items.slice(0, 5);
  }, [reviews]);

  const handleToggleGoal = async (goal: Goal) => {
    const nextStatus = goal.status === 'completed' ? 'pending' : 'completed';
    await saveGoal(uid, {
      ...goal,
      status: nextStatus,
      progress: nextStatus === 'completed' ? 100 : goal.progress === 100 ? 50 : goal.progress,
    });
    await onRefresh();
  };

  const handleQuickJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!journalText.trim()) return;
    setSavingJournal(true);
    try {
      await addJournalEntry(uid, weekStart, journalText.trim(), 'Mid-Week Note');
      setJournalText('');
      await onRefresh();
    } finally {
      setSavingJournal(false);
    }
  };

  const reviewStatusLabel =
    currentReview?.status === 'completed'
      ? 'Completed'
      : currentReview?.status === 'skipped'
        ? 'Skipped'
        : currentReview?.status === 'draft'
          ? 'Draft Saved'
          : 'Not Started';

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: tz,
  }).format(now);

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {formattedDate} · Week of {formatWeekRange(weekStart, weekEnd)}
          </div>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {greeting}, {profile.displayName}.
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {currentReview?.status === 'completed'
              ? 'This week’s reflection is logged. Track your top three priorities and daily habits below.'
              : `Your ${profile.reminderDay} check-in takes 5–10 minutes and turns this week’s lessons into Monday’s focus.`}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('review', weekStart)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <span>
              {currentReview?.status === 'completed'
                ? 'Edit Weekly Review'
                : currentReview?.status === 'draft'
                  ? 'Continue Draft Review'
                  : 'Start Weekly Review'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Weekly Overview KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Current Week Review</div>
          <div className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            {reviewStatusLabel}
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Streak: {currentStreak} wk · Best: {longestStreak} wk
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">This Week&apos;s Goals</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {completedWeekGoals.length} / {currentWeekGoals.length}
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {currentWeekGoals.length - completedWeekGoals.length} remaining this week
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Habit Completion</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {habitPct}%
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {weekHabitLogs.length} / {habitTargetTotal || 0} weekly target logs
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Productivity Score</div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {liveProductivityScore}
            <span className="text-sm font-normal text-slate-400"> / 100</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Rating 40% · Goals 35% · Habits 25%
          </div>
        </div>
      </section>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Columns: Top 3 Goals + Productivity Graph + Quick Note */}
        <div className="lg:col-span-7 space-y-6">
          {/* Top Three Goals */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold">This Week&apos;s Top Goals</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatWeekRange(weekStart, weekEnd)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Manage All Goals
              </button>
            </div>

            {currentWeekGoals.length === 0 ? (
              <div className="mt-5 p-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No goals set for this week yet. Add up to three focused priorities.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('review', weekStart)}
                  className="mt-3 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
                >
                  Set Top 3 Goals
                </button>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {currentWeekGoals.slice(0, 5).map((goal) => (
                  <div key={goal.id} className="py-3 flex items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => handleToggleGoal(goal)}
                      className="flex items-start gap-3 text-left flex-1 min-w-0"
                    >
                      {goal.status === 'completed' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium ${
                            goal.status === 'completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {goal.title}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {goal.priority} priority · {goal.category}
                          {goal.measurableTarget ? ` · Target: ${goal.measurableTarget}` : ''}
                        </div>
                      </div>
                    </button>
                    <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                      {goal.progress}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Productivity Trend Graph */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold">Productivity Trend</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Calculated from saved reviews, goals, and habits
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Full Analytics
              </button>
            </div>

            {chartData.length === 0 ? (
              <div className="mt-5 h-52 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center p-6 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Complete your first weekly review to plot real productivity trends over time.
                </p>
              </div>
            ) : (
              <div className="mt-4 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="week" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="productivity"
                      name="Productivity Score"
                      stroke="#2563eb"
                      fill="#2563eb"
                      fillOpacity={0.12}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Mid-Week Capture Note */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold">Mid-Week Quick Notes</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Capture wins or blockers during the week so Sunday takes half the time.
            </p>
            <form onSubmit={handleQuickJournal} className="mt-4 flex gap-2">
              <input
                type="text"
                value={journalText}
                onChange={(e) => setJournalText(e.target.value)}
                placeholder="Note a win, distraction, or lesson from today..."
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={savingJournal || !journalText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </form>
            {journalEntries.length > 0 && (
              <div className="mt-4 space-y-2">
                {journalEntries.slice(0, 3).map((entry) => (
                  <div
                    key={entry.id}
                    className="text-xs text-slate-700 dark:text-slate-300 py-2 border-t border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3"
                  >
                    <span>{entry.content}</span>
                    <span className="font-mono text-slate-400 shrink-0">{entry.weekStart}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Columns: 3 Questions Shortcut, AI Insights, Previous Summary, Reminders, Badges */}
        <div className="lg:col-span-5 space-y-6">
          {/* Three Weekly Questions Card */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold">Three Reflection Questions</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-mono text-slate-500">01. What went well?</div>
                <p className="mt-1 text-slate-700 dark:text-slate-300 line-clamp-2">
                  {currentReview?.wentWell || 'Not answered yet for this week.'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-mono text-slate-500">02. What slipped?</div>
                <p className="mt-1 text-slate-700 dark:text-slate-300 line-clamp-2">
                  {currentReview?.slipped || 'Not answered yet for this week.'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-mono text-slate-500">03. Top 3 goals for next week</div>
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {goals.filter((g) => g.weekStart > weekStart).length > 0
                    ? `${goals.filter((g) => g.weekStart > weekStart).length} goal(s) queued for upcoming weeks.`
                    : 'Set your three priorities in Weekly Review.'}
                </p>
              </div>
            </div>
          </section>

          {/* Latest AI Insights */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold">Latest AI Insights</h2>
              <button
                type="button"
                onClick={() => onNavigate('coach')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Ask AI Coach
              </button>
            </div>
            {latestInsight ? (
              <div className="mt-4 space-y-3 text-sm">
                <div className="text-xs font-mono text-slate-500">
                  Analysis for week of {latestInsight.weekStart}
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {latestInsight.weeklySummary}
                </p>
                {latestInsight.recommendations.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Top Recommendation
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {latestInsight.recommendations[0]}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                Complete a weekly review and run AI analysis to unlock grounded observations and next-week strategy.
              </p>
            )}
          </section>

          {/* Upcoming Reminder & Pending Goals */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-lg font-semibold">Schedule & Pending Items</h2>
            <div className="mt-3 flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
              <Clock className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                Next prompt: {profile.reminderDay} at {profile.reminderTime} ({profile.timezone})
              </span>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500 mb-2">
                Recent Achievements ({recentAchievements.length})
              </div>
              {recentAchievements.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Achievements logged during weekly reviews will appear here.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {recentAchievements.map((item, i) => (
                    <li key={`${item.week}-${i}`} className="flex items-start justify-between gap-2">
                      <span>{item.text}</span>
                      <span className="font-mono text-slate-400 shrink-0">{item.week}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {badges.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-500 mb-2">
                  Milestones Earned ({badges.length})
                </div>
                <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {badges.slice(0, 3).map((b) => (
                    <div key={b.id}>
                      <span className="font-semibold">{b.title}</span> — {b.description}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {pendingGoals.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500">{pendingGoals.length} active/pending goal(s)</span>
                <button
                  type="button"
                  onClick={() => onNavigate('goals')}
                  className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> View Goals
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
