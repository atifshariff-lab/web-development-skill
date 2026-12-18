import React, { useMemo, useState } from 'react';
import {
  Plus,
  CheckCircle2,
  Circle,
  Trash2,
  ArrowRight,
  Edit3,
} from 'lucide-react';
import { carryForwardGoal, deleteGoal, saveGoal } from '../lib/dataService';
import { addDaysToIsoDate, formatWeekRange, getWeekBoundsForDate } from '../shared/weekUtils';
import type { Goal, GoalMilestone, GoalPriority, GoalStatus, UserProfile } from '../shared/types';

interface GoalsViewProps {
  uid: string;
  profile: UserProfile;
  goals: Goal[];
  onRefresh: () => Promise<void>;
}

export function GoalsView({ uid, profile, goals, onRefresh }: GoalsViewProps) {
  const tz = profile.timezone || 'UTC';
  const currentBounds = getWeekBoundsForDate(new Date(), tz);

  const [statusFilter, setStatusFilter] = useState<'all' | GoalStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | GoalPriority>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<GoalPriority>('high');
  const [category, setCategory] = useState('Work');
  const [weekStart, setWeekStart] = useState(currentBounds.weekStart);
  const [deadline, setDeadline] = useState(currentBounds.weekEnd);
  const [measurableTarget, setMeasurableTarget] = useState('');
  const [longTermObjective, setLongTermObjective] = useState('');
  const [saving, setSaving] = useState(false);

  const [newMilestoneMap, setNewMilestoneMap] = useState<Record<string, string>>({});
  const [carryGoal, setCarryGoal] = useState<Goal | null>(null);
  const [carryTitle, setCarryTitle] = useState('');
  const [carryTarget, setCarryTarget] = useState('');

  const filteredGoals = useMemo(() => {
    return goals.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && g.priority !== priorityFilter) return false;
      return true;
    });
  }, [goals, statusFilter, priorityFilter]);

  const resetForm = () => {
    setEditingGoalId(null);
    setTitle('');
    setDescription('');
    setPriority('high');
    setCategory('Work');
    setWeekStart(currentBounds.weekStart);
    setDeadline(currentBounds.weekEnd);
    setMeasurableTarget('');
    setLongTermObjective('');
    setShowForm(false);
  };

  const openEdit = (g: Goal) => {
    setEditingGoalId(g.id);
    setTitle(g.title);
    setDescription(g.description || '');
    setPriority(g.priority);
    setCategory(g.category || 'Work');
    setWeekStart(g.weekStart);
    setDeadline(g.deadline || addDaysToIsoDate(g.weekStart, 6));
    setMeasurableTarget(g.measurableTarget || '');
    setLongTermObjective(g.longTermObjective || '');
    setShowForm(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const existing = editingGoalId ? goals.find((g) => g.id === editingGoalId) : undefined;
      await saveGoal(uid, {
        id: editingGoalId || '',
        weekStart,
        slotIndex: existing?.slotIndex ?? 0,
        title: title.trim(),
        description,
        priority,
        category: category || 'General',
        deadline,
        measurableTarget,
        longTermObjective,
        status: existing?.status ?? 'pending',
        progress: existing?.progress ?? 0,
        milestones: existing?.milestones ?? [],
      });
      resetForm();
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleComplete = async (g: Goal) => {
    const nextStatus: GoalStatus = g.status === 'completed' ? 'pending' : 'completed';
    await saveGoal(uid, {
      ...g,
      status: nextStatus,
      progress: nextStatus === 'completed' ? 100 : g.progress === 100 ? 50 : g.progress,
    });
    await onRefresh();
  };

  const handleProgressChange = async (g: Goal, progress: number) => {
    const status: GoalStatus =
      progress === 100 ? 'completed' : progress > 0 ? 'in_progress' : 'pending';
    await saveGoal(uid, { ...g, progress, status });
    await onRefresh();
  };

  const handleAddMilestone = async (g: Goal) => {
    const text = (newMilestoneMap[g.id] || '').trim();
    if (!text) return;
    const nextMilestones: GoalMilestone[] = [
      ...(g.milestones || []),
      { id: `ms_${Date.now()}`, title: text, completed: false },
    ];
    const doneCount = nextMilestones.filter((m) => m.completed).length;
    const progress = Math.round((doneCount / nextMilestones.length) * 100);
    await saveGoal(uid, {
      ...g,
      milestones: nextMilestones,
      progress,
      status: progress === 100 ? 'completed' : progress > 0 ? 'in_progress' : g.status,
    });
    setNewMilestoneMap((prev) => ({ ...prev, [g.id]: '' }));
    await onRefresh();
  };

  const handleToggleMilestone = async (g: Goal, msId: string) => {
    const nextMilestones = (g.milestones || []).map((m) =>
      m.id === msId ? { ...m, completed: !m.completed } : m,
    );
    const doneCount = nextMilestones.filter((m) => m.completed).length;
    const progress = nextMilestones.length > 0 ? Math.round((doneCount / nextMilestones.length) * 100) : g.progress;
    await saveGoal(uid, {
      ...g,
      milestones: nextMilestones,
      progress,
      status: progress === 100 ? 'completed' : progress > 0 ? 'in_progress' : 'pending',
    });
    await onRefresh();
  };

  const handleConfirmCarryForward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carryGoal) return;
    const targetWeek = addDaysToIsoDate(carryGoal.weekStart, 7);
    await carryForwardGoal(uid, carryGoal, targetWeek, {
      title: carryTitle.trim() || carryGoal.title,
      measurableTarget: carryTarget,
    });
    setCarryGoal(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Goal Management
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Connect weekly priorities to long-term objectives, track milestones, and carry unfinished goals forward cleanly.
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
          <span>New Goal</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
          {(['all', 'pending', 'in_progress', 'completed', 'carried_forward'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {st === 'all' ? 'All' : st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'all' | GoalPriority)}
          className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        >
          <option value="all">All Priorities</option>
          <option value="high">High Priority</option>
          <option value="medium">Medium Priority</option>
          <option value="low">Low Priority</option>
        </select>
      </div>

      {/* Create / Edit Goal Form */}
      {showForm && (
        <form
          onSubmit={handleSaveGoal}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold">
            {editingGoalId ? 'Edit Goal' : 'Create Goal'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Goal Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Complete Q4 roadmap draft"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Long-Term Objective</label>
              <input
                type="text"
                value={longTermObjective}
                onChange={(e) => setLongTermObjective(e.target.value)}
                placeholder="e.g., Ship v2 platform by Q1"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Week (Monday)</label>
              <input
                type="date"
                required
                value={weekStart}
                onChange={(e) => setWeekStart(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as GoalPriority)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Deadline</label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Measurable Target</label>
              <input
                type="text"
                value={measurableTarget}
                onChange={(e) => setMeasurableTarget(e.target.value)}
                placeholder="e.g., 3 user interviews completed"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope and success criteria..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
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
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
            >
              {saving ? 'Saving...' : editingGoalId ? 'Update Goal' : 'Create Goal'}
            </button>
          </div>
        </form>
      )}

      {/* Carry Forward Modal */}
      {carryGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleConfirmCarryForward}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold">Carry Goal Forward</h3>
            <p className="text-xs text-slate-500">
              Original goal from {carryGoal.weekStart} will be preserved as &quot;carried_forward&quot;, and a linked goal will be created for {addDaysToIsoDate(carryGoal.weekStart, 7)}.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Refine Goal Title</label>
              <input
                type="text"
                required
                value={carryTitle}
                onChange={(e) => setCarryTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Adjusted Measurable Target</label>
              <input
                type="text"
                value={carryTarget}
                onChange={(e) => setCarryTarget(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCarryGoal(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white"
              >
                Carry Forward
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Goals List */}
      {filteredGoals.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No goals match the active filters. Create a goal or add your Top 3 during your Weekly Review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredGoals.map((g) => (
            <div
              key={g.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => handleToggleComplete(g)}
                    aria-label={g.status === 'completed' ? 'Mark incomplete' : 'Mark complete'}
                    className="mt-0.5 shrink-0"
                  >
                    {g.status === 'completed' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 hover:text-blue-600" />
                    )}
                  </button>
                  <div>
                    <div
                      className={`font-display text-lg font-semibold ${
                        g.status === 'completed' ? 'line-through text-slate-400' : ''
                      }`}
                    >
                      {g.title}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Week: {formatWeekRange(g.weekStart)} · {g.priority} priority · {g.category} · Status: {g.status.replace('_', ' ')}
                      {g.longTermObjective ? ` · Objective: ${g.longTermObjective}` : ''}
                      {g.carriedFromGoalId ? ' · Carried from previous week' : ''}
                    </div>
                    {g.description && (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{g.description}</p>
                    )}
                    {g.measurableTarget && (
                      <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                        Target: {g.measurableTarget}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {g.status !== 'completed' && g.status !== 'carried_forward' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCarryGoal(g);
                        setCarryTitle(g.title);
                        setCarryTarget(g.measurableTarget || '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Carry Forward</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(g)}
                    aria-label="Edit goal"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteGoal(uid, g.id);
                      await onRefresh();
                    }}
                    aria-label="Delete goal"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-red-600 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Progress Slider */}
              <div className="flex items-center gap-4">
                <span className="text-xs text-slate-500 w-20">Progress</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  value={g.progress}
                  onChange={(e) => handleProgressChange(g, Number(e.target.value))}
                  className="flex-1 accent-blue-600"
                />
                <span className="font-mono tabular-nums text-xs font-semibold w-10 text-right">
                  {g.progress}%
                </span>
              </div>

              {/* Milestones */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-medium text-slate-500">
                  Milestones ({(g.milestones || []).filter((m) => m.completed).length}/{(g.milestones || []).length})
                </div>
                {(g.milestones || []).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleToggleMilestone(g, m.id)}
                    className="w-full flex items-center gap-2 text-left text-xs py-1 text-slate-700 dark:text-slate-300"
                  >
                    {m.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className={m.completed ? 'line-through text-slate-400' : ''}>{m.title}</span>
                  </button>
                ))}
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newMilestoneMap[g.id] || ''}
                    onChange={(e) => setNewMilestoneMap((prev) => ({ ...prev, [g.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddMilestone(g);
                      }
                    }}
                    placeholder="Add milestone step..."
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddMilestone(g)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
