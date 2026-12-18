import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Save,
  CheckCircle2,
  SkipForward,
  Trash2,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  carryForwardGoal,
  saveAiInsight,
  saveGoal,
  saveWeeklyReview,
} from '../lib/dataService';
import {
  addDaysToIsoDate,
  calculateProductivityScore,
  formatWeekRange,
  getDaysInWeek,
  getWeekBoundsForDate,
} from '../shared/weekUtils';
import type {
  AiWeeklyInsight,
  Goal,
  GoalPriority,
  Habit,
  HabitLog,
  MoodOption,
  ReviewStatus,
  UserProfile,
  WeeklyAnalysisOutput,
  WeeklyReview,
} from '../shared/types';

interface WeeklyReviewViewProps {
  uid: string;
  profile: UserProfile;
  selectedWeekStart: string;
  onSelectWeek: (weekStart: string) => void;
  reviews: WeeklyReview[];
  goals: Goal[];
  habits: Habit[];
  habitLogs: HabitLog[];
  insights: AiWeeklyInsight[];
  onRefresh: () => Promise<void>;
}

interface NextGoalSlot {
  id?: string;
  title: string;
  description: string;
  priority: GoalPriority;
  category: string;
  deadline: string;
  measurableTarget: string;
  status: Goal['status'];
}

const ACHIEVEMENT_SUGGESTIONS = [
  'Shipped key project milestone on schedule',
  'Protected deep-work blocks without distraction',
  'Completed scheduled workouts / wellness routine',
  'Cleared inbox and admin backlog',
  'Had a difficult or high-leverage conversation',
];

const MOODS: Array<{ value: MoodOption; label: string }> = [
  { value: 'energized', label: 'Energized' },
  { value: 'focused', label: 'Focused' },
  { value: 'calm', label: 'Calm' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'tired', label: 'Tired' },
  { value: 'stressed', label: 'Stressed' },
];

export function WeeklyReviewView({
  uid,
  profile,
  selectedWeekStart,
  onSelectWeek,
  reviews,
  goals,
  habits,
  habitLogs,
  insights,
  onRefresh,
}: WeeklyReviewViewProps) {
  const tz = profile.timezone || 'UTC';
  const currentBounds = getWeekBoundsForDate(new Date(), tz);
  const weekEnd = addDaysToIsoDate(selectedWeekStart, 6);
  const nextWeekStart = addDaysToIsoDate(selectedWeekStart, 7);
  const nextWeekEnd = addDaysToIsoDate(nextWeekStart, 6);

  const existingReview = reviews.find((r) => r.weekStart === selectedWeekStart);
  const existingInsight = insights.find((i) => i.weekStart === selectedWeekStart);

  // Form states
  const [wentWell, setWentWell] = useState('');
  const [achievements, setAchievements] = useState<string[]>([]);
  const [newAchievement, setNewAchievement] = useState('');
  const [achievementTags, setAchievementTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');

  const [slipped, setSlipped] = useState('');
  const [unfinishedTasks, setUnfinishedTasks] = useState<string[]>([]);
  const [newUnfinished, setNewUnfinished] = useState('');
  const [obstacles, setObstacles] = useState<string[]>([]);
  const [newObstacle, setNewObstacle] = useState('');
  const [distractions, setDistractions] = useState<string[]>([]);
  const [newDistraction, setNewDistraction] = useState('');
  const [improvementNotes, setImprovementNotes] = useState('');

  const [weeklyRating, setWeeklyRating] = useState(7);
  const [mood, setMood] = useState<MoodOption>('focused');
  const [energyLevel, setEnergyLevel] = useState(7);
  const [biggestAchievement, setBiggestAchievement] = useState('');
  const [biggestLesson, setBiggestLesson] = useState('');
  const [oneThingToImprove, setOneThingToImprove] = useState('');
  const [status, setStatus] = useState<ReviewStatus>('draft');

  // Exactly 3 default goal slots for NEXT week
  const [nextGoalSlots, setNextGoalSlots] = useState<NextGoalSlot[]>([
    { title: '', description: '', priority: 'high', category: 'Work', deadline: nextWeekEnd, measurableTarget: '', status: 'pending' },
    { title: '', description: '', priority: 'medium', category: 'Growth', deadline: nextWeekEnd, measurableTarget: '', status: 'pending' },
    { title: '', description: '', priority: 'medium', category: 'Health', deadline: nextWeekEnd, measurableTarget: '', status: 'pending' },
  ]);

  // Save & AI states
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [carryingGoalId, setCarryingGoalId] = useState<string | null>(null);

  const hydratedWeekRef = useRef<string>('');
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  // Hydrate form when selectedWeekStart changes
  useEffect(() => {
    hydratedWeekRef.current = selectedWeekStart;
    if (existingReview) {
      setWentWell(existingReview.wentWell || '');
      setAchievements(existingReview.achievements || []);
      setAchievementTags(existingReview.achievementTags || []);
      setSlipped(existingReview.slipped || '');
      setUnfinishedTasks(existingReview.unfinishedTasks || []);
      setObstacles(existingReview.obstacles || []);
      setDistractions(existingReview.distractions || []);
      setImprovementNotes(existingReview.improvementNotes || '');
      setWeeklyRating(existingReview.weeklyRating || 7);
      setMood(existingReview.mood || 'focused');
      setEnergyLevel(existingReview.energyLevel || 7);
      setBiggestAchievement(existingReview.biggestAchievement || '');
      setBiggestLesson(existingReview.biggestLesson || '');
      setOneThingToImprove(existingReview.oneThingToImprove || '');
      setStatus(existingReview.status || 'draft');
    } else {
      setWentWell('');
      setAchievements([]);
      setAchievementTags([]);
      setSlipped('');
      setUnfinishedTasks([]);
      setObstacles([]);
      setDistractions([]);
      setImprovementNotes('');
      setWeeklyRating(7);
      setMood('focused');
      setEnergyLevel(7);
      setBiggestAchievement('');
      setBiggestLesson('');
      setOneThingToImprove('');
      setStatus('draft');
    }

    const nextGoals = goals
      .filter((g) => g.weekStart === nextWeekStart)
      .sort((a, b) => (a.slotIndex ?? 99) - (b.slotIndex ?? 99));

    const slots: NextGoalSlot[] = [0, 1, 2].map((idx) => {
      const found = nextGoals[idx];
      if (found) {
        return {
          id: found.id,
          title: found.title,
          description: found.description || '',
          priority: found.priority,
          category: found.category || 'Work',
          deadline: found.deadline || nextWeekEnd,
          measurableTarget: found.measurableTarget || '',
          status: found.status,
        };
      }
      return {
        title: '',
        description: '',
        priority: idx === 0 ? 'high' : 'medium',
        category: idx === 0 ? 'Work' : idx === 1 ? 'Growth' : 'Health',
        deadline: nextWeekEnd,
        measurableTarget: '',
        status: 'pending',
      };
    });
    setNextGoalSlots(slots);
    setDirty(false);
    setSaveState('idle');
    setAiError(null);
  }, [selectedWeekStart, existingReview?.id, goals.length]);

  // Warn before closing tab if unsaved changes exist
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Compute deterministic productivity score for this week
  const weekDays = getDaysInWeek(selectedWeekStart);
  const activeHabits = habits.filter((h) => !h.archived);
  const weekHabitLogs = habitLogs.filter((l) => l.completed && weekDays.includes(l.date));
  const habitTargetTotal = activeHabits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);

  const reviewedWeekGoals = goals.filter((g) => g.weekStart === selectedWeekStart);
  const unfinishedReviewedGoals = reviewedWeekGoals.filter(
    (g) => g.status === 'pending' || g.status === 'in_progress',
  );

  const productivityScore = useMemo(() => {
    const completed = reviewedWeekGoals.filter((g) => g.status === 'completed').length;
    const inProgress = reviewedWeekGoals.filter((g) => g.status === 'in_progress').length;
    return calculateProductivityScore({
      weeklyRating,
      completedGoals: completed,
      inProgressGoals: inProgress,
      totalGoals: reviewedWeekGoals.length,
      habitCompletions: weekHabitLogs.length,
      habitTargetTotal,
    });
  }, [weeklyRating, reviewedWeekGoals, weekHabitLogs.length, habitTargetTotal]);

  const persistReview = async (targetStatus: ReviewStatus, silent = false) => {
    setSaveState('saving');
    setSaveMessage('Saving...');
    try {
      await saveWeeklyReview(uid, {
        weekStart: selectedWeekStart,
        weekEnd,
        status: targetStatus,
        wentWell,
        achievements,
        achievementTags,
        slipped,
        unfinishedTasks,
        obstacles,
        distractions,
        improvementNotes,
        weeklyRating,
        mood,
        energyLevel,
        biggestAchievement,
        biggestLesson,
        oneThingToImprove,
        productivityScore,
      });

      // Persist non-empty goal slots for next week
      const updatedSlots = [...nextGoalSlots];
      for (let idx = 0; idx < updatedSlots.length; idx += 1) {
        const slot = updatedSlots[idx];
        if (slot.title.trim()) {
          const existingGoal = slot.id ? goals.find((g) => g.id === slot.id) : undefined;
          const savedId = await saveGoal(uid, {
            id: slot.id || `goal_${nextWeekStart}_slot_${idx}`,
            weekStart: nextWeekStart,
            slotIndex: idx,
            title: slot.title.trim(),
            description: slot.description,
            priority: slot.priority,
            category: slot.category || 'General',
            deadline: slot.deadline || nextWeekEnd,
            measurableTarget: slot.measurableTarget,
            longTermObjective: existingGoal?.longTermObjective || '',
            status: slot.status || 'pending',
            progress: existingGoal?.progress ?? (slot.status === 'completed' ? 100 : 0),
            milestones: existingGoal?.milestones ?? [],
          });
          updatedSlots[idx] = { ...slot, id: savedId };
        }
      }
      setNextGoalSlots(updatedSlots);
      setStatus(targetStatus);
      setDirty(false);
      setSaveState('saved');
      setSaveMessage(silent ? 'Autosaved' : 'Saved');
      await onRefresh();
    } catch (err) {
      setSaveState('error');
      setSaveMessage(err instanceof Error ? err.message : 'Save failed');
    }
  };

  // Debounced autosave (1.5s after edits)
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      void persistReview(status, true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    dirty,
    wentWell,
    achievements,
    achievementTags,
    slipped,
    unfinishedTasks,
    obstacles,
    distractions,
    improvementNotes,
    weeklyRating,
    mood,
    energyLevel,
    biggestAchievement,
    biggestLesson,
    oneThingToImprove,
    nextGoalSlots,
  ]);

  const handleRunAiAnalysis = async () => {
    setAiError(null);
    setAnalyzing(true);
    try {
      const priorReviews = reviews
        .filter((r) => r.weekStart < selectedWeekStart && r.status === 'completed')
        .slice(0, 4)
        .map((r) => ({
          weekStart: r.weekStart,
          weeklyRating: r.weeklyRating,
          wentWell: r.wentWell.slice(0, 1000),
          slipped: r.slipped.slice(0, 1000),
          obstacles: (r.obstacles || []).slice(0, 10),
        }));

      const habitSummary = activeHabits.map((h) => ({
        name: h.name,
        targetDaysPerWeek: h.targetDaysPerWeek,
        completedDays: weekHabitLogs.filter((l) => l.habitId === h.id).length,
      }));

      const response = await authFetch('/api/ai/analyze-review', {
        method: 'POST',
        body: JSON.stringify({
          aiTone: profile.aiTone || 'analytical',
          currentReview: {
            weekStart: selectedWeekStart,
            weekEnd,
            wentWell,
            achievements,
            achievementTags,
            slipped,
            unfinishedTasks,
            obstacles,
            distractions,
            improvementNotes,
            weeklyRating,
            mood,
            energyLevel,
            biggestAchievement,
            biggestLesson,
            oneThingToImprove,
          },
          weekGoals: reviewedWeekGoals.map((g) => ({
            title: g.title,
            priority: g.priority,
            status: g.status,
            progress: g.progress,
            measurableTarget: g.measurableTarget || '',
          })),
          nextWeekGoals: nextGoalSlots
            .filter((s) => s.title.trim())
            .map((s) => ({
              title: s.title.trim(),
              priority: s.priority,
              measurableTarget: s.measurableTarget,
            })),
          habitSummary,
          previousReviews: priorReviews,
        }),
      });

      const data = (await response.json()) as {
        analysis?: WeeklyAnalysisOutput;
        modelUsed?: string;
        error?: string;
      };

      if (!response.ok || !data.analysis) {
        throw new Error(data.error || 'AI analysis failed.');
      }

      await saveAiInsight(uid, {
        weekStart: selectedWeekStart,
        weeklySummary: data.analysis.weekly_summary,
        achievements: data.analysis.achievements,
        improvementAreas: data.analysis.improvement_areas,
        recurringObstacles: data.analysis.recurring_obstacles,
        productivityObservations: data.analysis.productivity_observations,
        goalAnalysis: data.analysis.goal_analysis,
        habitObservations: data.analysis.habit_observations || '',
        unfinishedGoalReasons: data.analysis.unfinished_goal_reasons || '',
        recommendations: data.analysis.recommendations,
        nextWeekStrategy: data.analysis.next_week_strategy,
        motivationalMessage: data.analysis.motivational_message,
        modelUsed: data.modelUsed || 'gemini-4-hydrogen',
      });

      await onRefresh();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCompleteAndAnalyze = async () => {
    await persistReview('completed', false);
    if (profile.aiEnabled) {
      await handleRunAiAnalysis();
    }
  };

  const handleVoiceToggle = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor || typeof SpeechRecognitionCtor !== 'function') {
      setSaveMessage('Voice dictation is not supported in this browser.');
      return;
    }

    const recognition = new (SpeechRecognitionCtor as new () => {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    })();

    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      if (last?.[0]?.transcript) {
        setWentWell((prev) => `${prev ? `${prev} ` : ''}${last[0].transcript.trim()}`);
        setDirty(true);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const handleCarryForward = async (goal: Goal) => {
    setCarryingGoalId(goal.id);
    try {
      await carryForwardGoal(uid, goal, nextWeekStart);
      await onRefresh();
    } finally {
      setCarryingGoalId(null);
    }
  };

  const addListItem = (
    val: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    clearInput: () => void,
  ) => {
    if (!val.trim()) return;
    setter((prev) => [...prev, val.trim()]);
    clearInput();
    setDirty(true);
  };

  const removeListItem = (idx: number, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Week Header & Autosave Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Status: {status}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Score: {productivityScore}/100</span>
            <span aria-hidden="true">·</span>
            <span>
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'error'
                  ? `Error: ${saveMessage}`
                  : saveMessage || (dirty ? 'Unsaved edits' : 'All changes saved')}
            </span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Weekly Review · {formatWeekRange(selectedWeekStart, weekEnd)}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectWeek(addDaysToIsoDate(selectedWeekStart, -7))}
            aria-label="Previous week"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSelectWeek(currentBounds.weekStart)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Current Week
          </button>
          <button
            type="button"
            onClick={() => onSelectWeek(addDaysToIsoDate(selectedWeekStart, 7))}
            aria-label="Next week"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* QUESTION 1 */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-blue-600 dark:text-blue-400">Question 01</div>
            <h2 className="mt-1 font-display text-xl font-semibold">
              What went well this week?
            </h2>
          </div>
          <button
            type="button"
            onClick={handleVoiceToggle}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              listening
                ? 'border-red-500 text-red-600 bg-red-50 dark:bg-red-950/30'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{listening ? 'Stop Voice' : 'Voice Dictate'}</span>
          </button>
        </div>

        <textarea
          rows={5}
          value={wentWell}
          onChange={(e) => {
            setWentWell(e.target.value);
            setDirty(true);
          }}
          placeholder="Write freely about wins, shipped work, energy highlights, and moments of clarity..."
          className="w-full p-4 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
        />

        {/* Quick Achievement Suggestions */}
        <div>
          <div className="text-xs font-medium text-slate-500 mb-2">Quick achievement prompts</div>
          <div className="flex flex-wrap gap-2">
            {ACHIEVEMENT_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setAchievements((prev) => (prev.includes(s) ? prev : [...prev, s]));
                  setDirty(true);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                + {s}
              </button>
            ))}
          </div>
        </div>

        {/* Multiple Achievements + Tags */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Specific Achievements ({achievements.length})
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newAchievement}
                onChange={(e) => setNewAchievement(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addListItem(newAchievement, setAchievements, () => setNewAchievement(''));
                  }
                }}
                placeholder="Add an achievement..."
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => addListItem(newAchievement, setAchievements, () => setNewAchievement(''))}
                className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
              >
                Add
              </button>
            </div>
            <ul className="mt-2.5 space-y-1.5">
              {achievements.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <span>{item}</span>
                  <button
                    type="button"
                    onClick={() => removeListItem(idx, setAchievements)}
                    aria-label="Remove achievement"
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Achievement Tags ({achievementTags.length})
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addListItem(newTag, setAchievementTags, () => setNewTag(''));
                  }
                }}
                placeholder="e.g., Deep Work, Health, Shipping"
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => addListItem(newTag, setAchievementTags, () => setNewTag(''))}
                className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
              >
                Add
              </button>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {achievementTags.map((tag, idx) => (
                <div
                  key={`${tag}-${idx}`}
                  className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-950 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => removeListItem(idx, setAchievementTags)}
                    aria-label="Remove tag"
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* QUESTION 2 */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        <div>
          <div className="text-xs font-mono text-blue-600 dark:text-blue-400">Question 02</div>
          <h2 className="mt-1 font-display text-xl font-semibold">
            What slipped this week?
          </h2>
        </div>

        <textarea
          rows={4}
          value={slipped}
          onChange={(e) => {
            setSlipped(e.target.value);
            setDirty(true);
          }}
          placeholder="Document missed tasks, schedule friction, energy dips, and root causes honestly..."
          className="w-full p-4 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Unfinished tasks */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Unfinished Tasks
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newUnfinished}
                onChange={(e) => setNewUnfinished(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addListItem(newUnfinished, setUnfinishedTasks, () => setNewUnfinished(''));
                  }
                }}
                placeholder="Missed task..."
                className="flex-1 min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => addListItem(newUnfinished, setUnfinishedTasks, () => setNewUnfinished(''))}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="mt-2 space-y-1">
              {unfinishedTasks.map((t, i) => (
                <li key={`${t}-${i}`} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-slate-50 dark:bg-slate-950">
                  <span className="truncate">{t}</span>
                  <button type="button" onClick={() => removeListItem(i, setUnfinishedTasks)} className="text-slate-400 hover:text-red-600">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Obstacles */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Obstacles
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newObstacle}
                onChange={(e) => setNewObstacle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addListItem(newObstacle, setObstacles, () => setNewObstacle(''));
                  }
                }}
                placeholder="Blocker or bottleneck..."
                className="flex-1 min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => addListItem(newObstacle, setObstacles, () => setNewObstacle(''))}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="mt-2 space-y-1">
              {obstacles.map((t, i) => (
                <li key={`${t}-${i}`} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-slate-50 dark:bg-slate-950">
                  <span className="truncate">{t}</span>
                  <button type="button" onClick={() => removeListItem(i, setObstacles)} className="text-slate-400 hover:text-red-600">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Distractions */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Distractions
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newDistraction}
                onChange={(e) => setNewDistraction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addListItem(newDistraction, setDistractions, () => setNewDistraction(''));
                  }
                }}
                placeholder="Time sink or interruption..."
                className="flex-1 min-w-0 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() => addListItem(newDistraction, setDistractions, () => setNewDistraction(''))}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="mt-2 space-y-1">
              {distractions.map((t, i) => (
                <li key={`${t}-${i}`} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-slate-50 dark:bg-slate-950">
                  <span className="truncate">{t}</span>
                  <button type="button" onClick={() => removeListItem(i, setDistractions)} className="text-slate-400 hover:text-red-600">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Improvement Notes & Root Causes
          </label>
          <textarea
            rows={2}
            value={improvementNotes}
            onChange={(e) => {
              setImprovementNotes(e.target.value);
              setDirty(true);
            }}
            placeholder="Why did those tasks slip, and what system change will prevent a repeat?"
            className="w-full p-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
        </div>

        {/* Carry Forward Unfinished Goals from this reviewed week */}
        {unfinishedReviewedGoals.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Unfinished Goals from {formatWeekRange(selectedWeekStart, weekEnd)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Carry unfinished goals into next week ({nextWeekStart}) while preserving original history.
            </p>
            <div className="mt-3 space-y-2">
              {unfinishedReviewedGoals.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {g.title}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {g.priority} · {g.progress}% complete
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={carryingGoalId === g.id}
                    onClick={() => handleCarryForward(g)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shrink-0 disabled:opacity-50"
                  >
                    <span>{carryingGoalId === g.id ? 'Carrying...' : 'Carry Forward'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* QUESTION 3: Top Three Goals for Next Week */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        <div>
          <div className="text-xs font-mono text-blue-600 dark:text-blue-400">Question 03</div>
          <h2 className="mt-1 font-display text-xl font-semibold">
            What are your top three goals for next week?
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Target period: {formatWeekRange(nextWeekStart, nextWeekEnd)}
          </p>
        </div>

        <div className="space-y-4">
          {nextGoalSlots.map((slot, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-mono text-slate-500">Priority Goal #{idx + 1}</span>
                <div className="flex items-center gap-2">
                  <select
                    value={slot.priority}
                    onChange={(e) => {
                      const val = e.target.value as GoalPriority;
                      setNextGoalSlots((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, priority: val } : item)),
                      );
                      setDirty(true);
                    }}
                    className="text-xs px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="high">High priority</option>
                    <option value="medium">Medium priority</option>
                    <option value="low">Low priority</option>
                  </select>
                  <select
                    value={slot.status}
                    onChange={(e) => {
                      const val = e.target.value as Goal['status'];
                      setNextGoalSlots((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, status: val } : item)),
                      );
                      setDirty(true);
                    }}
                    className="text-xs px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              <input
                type="text"
                value={slot.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setNextGoalSlots((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, title: val } : item)),
                  );
                  setDirty(true);
                }}
                placeholder={`Goal ${idx + 1} title (e.g., Ship weekly analytics dashboard)`}
                className="w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={slot.category}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNextGoalSlots((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, category: val } : item)),
                    );
                    setDirty(true);
                  }}
                  placeholder="Category (Work, Health...)"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="text"
                  value={slot.measurableTarget}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNextGoalSlots((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, measurableTarget: val } : item)),
                    );
                    setDirty(true);
                  }}
                  placeholder="Measurable target (e.g., 4 sessions)"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="date"
                  value={slot.deadline}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNextGoalSlots((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, deadline: val } : item)),
                    );
                    setDirty(true);
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <textarea
                rows={2}
                value={slot.description}
                onChange={(e) => {
                  const val = e.target.value;
                  setNextGoalSlots((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, description: val } : item)),
                  );
                  setDirty(true);
                }}
                placeholder="Optional context, first step, or definition of done..."
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Additional Weekly Metrics & Reflection */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        <h2 className="font-display text-lg font-semibold">Rating, Mood & Key Takeaways</h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div>
            <div className="flex items-center justify-between text-xs font-medium mb-2">
              <span>Weekly Rating</span>
              <span className="font-mono tabular-nums">{weeklyRating} / 10</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={weeklyRating}
              onChange={(e) => {
                setWeeklyRating(Number(e.target.value));
                setDirty(true);
              }}
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-medium mb-2">
              <span>Energy Level</span>
              <span className="font-mono tabular-nums">{energyLevel} / 10</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={energyLevel}
              onChange={(e) => {
                setEnergyLevel(Number(e.target.value));
                setDirty(true);
              }}
              className="w-full accent-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-2">Dominant Mood</label>
            <select
              value={mood}
              onChange={(e) => {
                setMood(e.target.value as MoodOption);
                setDirty(true);
              }}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {MOODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Biggest Achievement
            </label>
            <input
              type="text"
              value={biggestAchievement}
              onChange={(e) => {
                setBiggestAchievement(e.target.value);
                setDirty(true);
              }}
              placeholder="Single standout win"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Biggest Lesson
            </label>
            <input
              type="text"
              value={biggestLesson}
              onChange={(e) => {
                setBiggestLesson(e.target.value);
                setDirty(true);
              }}
              placeholder="Core insight from this week"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              One Thing to Improve
            </label>
            <input
              type="text"
              value={oneThingToImprove}
              onChange={(e) => {
                setOneThingToImprove(e.target.value);
                setDirty(true);
              }}
              placeholder="Single leverage adjustment"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>
      </section>

      {/* Action Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => persistReview('draft', false)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>Save Draft</span>
          </button>

          <button
            type="button"
            onClick={() => persistReview('skipped', false)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <SkipForward className="w-4 h-4" />
            <span>Skip Week</span>
          </button>
        </div>

        <button
          type="button"
          disabled={analyzing}
          onClick={handleCompleteAndAnalyze}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {analyzing
              ? 'Generating AI Analysis...'
              : status === 'completed'
                ? 'Update Review & Refresh AI Analysis'
                : 'Complete Review & Analyze'}
          </span>
        </button>
      </section>

      {/* AI Weekly Analysis Output */}
      {(aiError || existingInsight || analyzing) && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs font-mono text-slate-500">
                AI Weekly Analysis · Grounded in Your Saved Data
              </div>
              <h2 className="mt-1 font-display text-xl font-semibold">
                Insights for {formatWeekRange(selectedWeekStart, weekEnd)}
              </h2>
            </div>
            <button
              type="button"
              disabled={analyzing}
              onClick={handleRunAiAnalysis}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              <span>{analyzing ? 'Analyzing...' : 'Regenerate'}</span>
            </button>
          </div>

          {aiError && (
            <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">AI analysis could not complete (your review was safely saved)</div>
                  <div className="mt-1">{aiError}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunAiAnalysis}
                className="px-3 py-1.5 rounded bg-red-600 text-white text-xs font-medium shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {existingInsight && (
            <div className="space-y-6 text-sm">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Weekly Summary
                </h3>
                <p className="mt-2 text-slate-800 dark:text-slate-200 leading-relaxed">
                  {existingInsight.weeklySummary}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Achievements Observed
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {existingInsight.achievements.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                    Areas of Improvement
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {existingInsight.improvementAreas.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Repeated Obstacles
                  </div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {existingInsight.recurringObstacles.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Productivity & Habit Observations
                  </h3>
                  <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {existingInsight.productivityObservations}
                  </p>
                  {existingInsight.habitObservations && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {existingInsight.habitObservations}
                    </p>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Goal Completion Analysis
                  </h3>
                  <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {existingInsight.goalAnalysis}
                  </p>
                  {existingInsight.unfinishedGoalReasons && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {existingInsight.unfinishedGoalReasons}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Actionable Recommendations
                </h3>
                <ol className="mt-2 space-y-2 text-xs text-slate-800 dark:text-slate-200 list-decimal pl-4">
                  {existingInsight.recommendations.map((rec, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {rec}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Suggested Strategy for Next Week
                </div>
                <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {existingInsight.nextWeekStrategy}
                </p>
                <p className="mt-3 text-xs italic text-slate-600 dark:text-slate-400">
                  {existingInsight.motivationalMessage}
                </p>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
