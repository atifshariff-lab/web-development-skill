import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type {
  AchievementBadge,
  AiWeeklyInsight,
  CoachMessage,
  Goal,
  Habit,
  HabitLog,
  JournalEntry,
  NotificationItem,
  UserProfile,
  WeeklyReview,
} from '../shared/types';
import { addDaysToIsoDate, getWeekBoundsForDate } from '../shared/weekUtils';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
}

function clampStringList(list: string[], maxItems: number, maxLen: number): string[] {
  return list
    .map((s) => s.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function requireAuthenticatedUser(expectedUid: string) {
  await auth.authStateReady();
  const current = auth.currentUser;
  if (!current || current.uid !== expectedUid) {
    throw new Error('Your session expired or was signed out. Please sign in again to continue.');
  }
  return current;
}

// ---------------------------------------------------------------------------
// User Profile
// ---------------------------------------------------------------------------

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  await requireAuthenticatedUser(uid);
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createOrEnsureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}): Promise<UserProfile> {
  const existing = await getUserProfile(params.uid);
  if (existing) return existing;

  const detectedTz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      : 'UTC';

  const profileData: UserProfile = {
    uid: params.uid,
    email: params.email.slice(0, 254),
    displayName: (params.displayName || params.email.split('@')[0] || 'Member').slice(0, 120),
    photoURL: (params.photoURL || '').slice(0, 500),
    timezone: detectedTz.slice(0, 80),
    reminderDay: 'Sunday',
    reminderTime: '19:00',
    inAppNotifications: true,
    emailNotifications: false,
    browserNotifications: false,
    followUpReminder: true,
    theme: 'light',
    aiEnabled: true,
    aiTone: 'analytical',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.uid), profileData);
    return profileData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${params.uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Omit<UserProfile, 'uid' | 'createdAt' | 'updatedAt'>
  >,
): Promise<void> {
  const path = `users/${uid}`;
  await requireAuthenticatedUser(uid);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.email !== undefined) payload.email = updates.email.slice(0, 254);
    if (updates.displayName !== undefined) payload.displayName = updates.displayName.trim().slice(0, 120) || 'Member';
    if (updates.photoURL !== undefined) payload.photoURL = updates.photoURL.slice(0, 500);
    if (updates.timezone !== undefined) payload.timezone = updates.timezone.slice(0, 80);
    if (updates.reminderDay !== undefined) payload.reminderDay = updates.reminderDay;
    if (updates.reminderTime !== undefined) payload.reminderTime = updates.reminderTime;
    if (updates.inAppNotifications !== undefined) payload.inAppNotifications = updates.inAppNotifications;
    if (updates.emailNotifications !== undefined) payload.emailNotifications = updates.emailNotifications;
    if (updates.browserNotifications !== undefined) payload.browserNotifications = updates.browserNotifications;
    if (updates.followUpReminder !== undefined) payload.followUpReminder = updates.followUpReminder;
    if (updates.theme !== undefined) payload.theme = updates.theme;
    if (updates.aiEnabled !== undefined) payload.aiEnabled = updates.aiEnabled;
    if (updates.aiTone !== undefined) payload.aiTone = updates.aiTone;

    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Weekly Reviews
// ---------------------------------------------------------------------------

export async function listWeeklyReviews(uid: string): Promise<WeeklyReview[]> {
  const path = `users/${uid}/weeklyReviews`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'weeklyReviews'),
      where('userId', '==', uid),
      orderBy('weekStart', 'desc'),
      limit(104),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as WeeklyReview), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getWeeklyReview(uid: string, weekStart: string): Promise<WeeklyReview | null> {
  const path = `users/${uid}/weeklyReviews/${weekStart}`;
  await requireAuthenticatedUser(uid);
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'weeklyReviews', weekStart));
    if (!snap.exists()) return null;
    return { ...(snap.data() as WeeklyReview), id: snap.id };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveWeeklyReview(
  uid: string,
  review: Omit<WeeklyReview, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const weekId = review.weekStart;
  const path = `users/${uid}/weeklyReviews/${weekId}`;
  await requireAuthenticatedUser(uid);
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'weeklyReviews', weekId));
    const cleanPayload = {
      userId: uid,
      weekStart: weekId,
      weekEnd: review.weekEnd || addDaysToIsoDate(weekId, 6),
      status: review.status,
      wentWell: (review.wentWell || '').slice(0, 8000),
      achievements: clampStringList(review.achievements || [], 20, 300),
      achievementTags: clampStringList(review.achievementTags || [], 12, 60),
      slipped: (review.slipped || '').slice(0, 8000),
      unfinishedTasks: clampStringList(review.unfinishedTasks || [], 20, 300),
      obstacles: clampStringList(review.obstacles || [], 15, 200),
      distractions: clampStringList(review.distractions || [], 15, 200),
      improvementNotes: (review.improvementNotes || '').slice(0, 4000),
      weeklyRating: Math.max(1, Math.min(10, Math.round(review.weeklyRating || 7))),
      mood: review.mood || 'focused',
      energyLevel: Math.max(1, Math.min(10, Math.round(review.energyLevel || 7))),
      biggestAchievement: (review.biggestAchievement || '').slice(0, 1000),
      biggestLesson: (review.biggestLesson || '').slice(0, 1000),
      oneThingToImprove: (review.oneThingToImprove || '').slice(0, 1000),
      productivityScore: Math.max(0, Math.min(100, Math.round(review.productivityScore || 0))),
      completedAt:
        review.status === 'completed'
          ? existing.exists() && existing.data().completedAt
            ? existing.data().completedAt
            : serverTimestamp()
          : null,
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid, 'weeklyReviews', weekId), {
        ...cleanPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'weeklyReviews', weekId), cleanPayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export async function listGoals(uid: string): Promise<Goal[]> {
  const path = `users/${uid}/goals`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'goals'),
      where('userId', '==', uid),
      orderBy('weekStart', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Goal), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveGoal(
  uid: string,
  goal: Omit<Goal, 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const cleanTitle = (goal.title || '').trim().slice(0, 200);
  if (!cleanTitle) {
    throw new Error('Goal title cannot be empty.');
  }
  const goalId = sanitizeId(goal.id || `goal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${uid}/goals/${goalId}`;
  await requireAuthenticatedUser(uid);
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'goals', goalId));
    const cleanMilestones = (goal.milestones || []).slice(0, 15).map((m) => ({
      id: sanitizeId(m.id || `m_${Math.random().toString(36).slice(2, 7)}`),
      title: (m.title || '').slice(0, 200),
      completed: Boolean(m.completed),
    }));

    const basePayload = {
      userId: uid,
      weekStart: goal.weekStart,
      slotIndex: typeof goal.slotIndex === 'number' ? Math.max(0, Math.min(20, goal.slotIndex)) : 0,
      title: (goal.title || '').trim().slice(0, 200),
      description: (goal.description || '').slice(0, 2000),
      priority: goal.priority || 'medium',
      category: (goal.category || 'General').trim().slice(0, 60) || 'General',
      deadline: (goal.deadline || '').slice(0, 20),
      measurableTarget: (goal.measurableTarget || '').slice(0, 300),
      longTermObjective: (goal.longTermObjective || '').slice(0, 200),
      status: goal.status || 'pending',
      progress: Math.max(0, Math.min(100, Math.round(goal.progress || 0))),
      milestones: cleanMilestones,
      ...(goal.carriedFromGoalId ? { carriedFromGoalId: sanitizeId(goal.carriedFromGoalId) } : {}),
      ...(goal.carriedToWeekStart ? { carriedToWeekStart: goal.carriedToWeekStart.slice(0, 10) } : {}),
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid, 'goals', goalId), {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      const { carriedFromGoalId: _omit, ...updatePayload } = basePayload;
      await updateDoc(doc(db, 'users', uid, 'goals', goalId), updatePayload);
    }
    return goalId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteGoal(uid: string, goalId: string): Promise<void> {
  const path = `users/${uid}/goals/${goalId}`;
  await requireAuthenticatedUser(uid);
  try {
    await deleteDoc(doc(db, 'users', uid, 'goals', goalId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function carryForwardGoal(
  uid: string,
  sourceGoal: Goal,
  targetWeekStart: string,
  editedFields?: { title?: string; description?: string; priority?: Goal['priority']; measurableTarget?: string },
): Promise<string> {
  await requireAuthenticatedUser(uid);
  const newGoalId = sanitizeId(`goal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const batch = writeBatch(db);
  const sourceRef = doc(db, 'users', uid, 'goals', sourceGoal.id);
  const newRef = doc(db, 'users', uid, 'goals', newGoalId);

  try {
    batch.update(sourceRef, {
      status: 'carried_forward',
      carriedToWeekStart: targetWeekStart,
      updatedAt: serverTimestamp(),
    });

    batch.set(newRef, {
      userId: uid,
      weekStart: targetWeekStart,
      slotIndex: sourceGoal.slotIndex ?? 0,
      title: (editedFields?.title ?? sourceGoal.title).trim().slice(0, 200),
      description: (editedFields?.description ?? sourceGoal.description ?? '').slice(0, 2000),
      priority: editedFields?.priority ?? sourceGoal.priority,
      category: sourceGoal.category || 'General',
      deadline: addDaysToIsoDate(targetWeekStart, 6),
      measurableTarget: (editedFields?.measurableTarget ?? sourceGoal.measurableTarget ?? '').slice(0, 300),
      longTermObjective: (sourceGoal.longTermObjective ?? '').slice(0, 200),
      status: 'pending',
      progress: sourceGoal.progress < 100 ? sourceGoal.progress : 0,
      milestones: sourceGoal.milestones || [],
      carriedFromGoalId: sourceGoal.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return newGoalId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/goals`);
  }
}

// ---------------------------------------------------------------------------
// Habits & Habit Logs
// ---------------------------------------------------------------------------

export async function listHabits(uid: string): Promise<Habit[]> {
  const path = `users/${uid}/habits`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'habits'),
      where('userId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Habit), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveHabit(
  uid: string,
  habit: Omit<Habit, 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const cleanName = (habit.name || '').trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Habit name cannot be empty.');
  }
  const habitId = sanitizeId(habit.id || `habit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `users/${uid}/habits/${habitId}`;
  await requireAuthenticatedUser(uid);
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'habits', habitId));
    const payload = {
      userId: uid,
      name: cleanName,
      description: (habit.description || '').slice(0, 500),
      category: (habit.category || 'Daily').trim().slice(0, 60) || 'Daily',
      targetDaysPerWeek: Math.max(1, Math.min(7, Math.round(habit.targetDaysPerWeek || 5))),
      archived: Boolean(habit.archived),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid, 'habits', habitId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'habits', habitId), payload);
    }
    return habitId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteHabit(uid: string, habitId: string): Promise<void> {
  const path = `users/${uid}/habits/${habitId}`;
  await requireAuthenticatedUser(uid);
  try {
    await deleteDoc(doc(db, 'users', uid, 'habits', habitId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listHabitLogs(uid: string): Promise<HabitLog[]> {
  const path = `users/${uid}/habitLogs`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'habitLogs'),
      where('userId', '==', uid),
      orderBy('date', 'desc'),
      limit(400),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as HabitLog), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function toggleHabitLog(
  uid: string,
  habitId: string,
  date: string,
  completed: boolean,
): Promise<void> {
  const logId = sanitizeId(`${habitId}_${date}`);
  const path = `users/${uid}/habitLogs/${logId}`;
  await requireAuthenticatedUser(uid);
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'habitLogs', logId));
    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid, 'habitLogs', logId), {
        userId: uid,
        habitId,
        date,
        completed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'habitLogs', logId), {
        completed,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// AI Insights & Coach Messages
// ---------------------------------------------------------------------------

export async function listAiInsights(uid: string): Promise<AiWeeklyInsight[]> {
  const path = `users/${uid}/aiInsights`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'aiInsights'),
      where('userId', '==', uid),
      orderBy('weekStart', 'desc'),
      limit(52),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as AiWeeklyInsight), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveAiInsight(
  uid: string,
  insight: Omit<AiWeeklyInsight, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const weekId = insight.weekStart;
  const path = `users/${uid}/aiInsights/${weekId}`;
  await requireAuthenticatedUser(uid);
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'aiInsights', weekId));
    const payload = {
      userId: uid,
      weekStart: weekId,
      weeklySummary: (insight.weeklySummary || '').slice(0, 3000),
      achievements: clampStringList(insight.achievements || [], 15, 400),
      improvementAreas: clampStringList(insight.improvementAreas || [], 15, 400),
      recurringObstacles: clampStringList(insight.recurringObstacles || [], 15, 400),
      productivityObservations: (insight.productivityObservations || '').slice(0, 2000),
      goalAnalysis: (insight.goalAnalysis || '').slice(0, 2000),
      habitObservations: (insight.habitObservations || '').slice(0, 2000),
      unfinishedGoalReasons: (insight.unfinishedGoalReasons || '').slice(0, 2000),
      recommendations: clampStringList(insight.recommendations || [], 10, 500),
      nextWeekStrategy: (insight.nextWeekStrategy || '').slice(0, 2000),
      motivationalMessage: (insight.motivationalMessage || '').slice(0, 1000),
      modelUsed: (insight.modelUsed || 'gemini-4-hydrogen').slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(doc(db, 'users', uid, 'aiInsights', weekId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'aiInsights', weekId), payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listCoachMessages(uid: string): Promise<CoachMessage[]> {
  const path = `users/${uid}/coachMessages`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'coachMessages'),
      where('userId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as CoachMessage), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCoachMessage(
  uid: string,
  role: 'user' | 'assistant',
  content: string,
): Promise<string> {
  const cleanContent = content.trim().slice(0, 12000);
  if (!cleanContent) {
    throw new Error('Coach message cannot be empty.');
  }
  await requireAuthenticatedUser(uid);
  const messageId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `users/${uid}/coachMessages/${messageId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'coachMessages', messageId), {
      userId: uid,
      role,
      content: cleanContent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return messageId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Notifications & Journal & Achievements
// ---------------------------------------------------------------------------

export async function listNotifications(uid: string): Promise<NotificationItem[]> {
  const path = `users/${uid}/notifications`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'notifications'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createNotificationIfMissing(
  uid: string,
  item: Omit<NotificationItem, 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const notifId = sanitizeId(item.id);
  const path = `users/${uid}/notifications/${notifId}`;
  await requireAuthenticatedUser(uid);
  try {
    const existing = await getDoc(doc(db, 'users', uid, 'notifications', notifId));
    if (existing.exists()) return;
    await setDoc(doc(db, 'users', uid, 'notifications', notifId), {
      userId: uid,
      weekStart: item.weekStart,
      type: item.type,
      title: item.title.slice(0, 200),
      message: item.message.slice(0, 1000),
      channel: item.channel,
      deliveryStatus: item.deliveryStatus,
      read: item.read,
      retryCount: item.retryCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(uid: string, notifId: string): Promise<void> {
  const path = `users/${uid}/notifications/${notifId}`;
  await requireAuthenticatedUser(uid);
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notifId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listJournalEntries(uid: string): Promise<JournalEntry[]> {
  const path = `users/${uid}/journalEntries`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'journalEntries'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as JournalEntry), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addJournalEntry(
  uid: string,
  weekStart: string,
  content: string,
  tag = 'Reflection',
): Promise<void> {
  const cleanContent = content.trim().slice(0, 4000);
  if (!cleanContent) {
    throw new Error('Journal entry cannot be empty.');
  }
  await requireAuthenticatedUser(uid);
  const entryId = sanitizeId(`jrnl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const path = `users/${uid}/journalEntries/${entryId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'journalEntries', entryId), {
      userId: uid,
      weekStart,
      content: cleanContent,
      tag: tag.slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listAchievements(uid: string): Promise<AchievementBadge[]> {
  const path = `users/${uid}/achievements`;
  await requireAuthenticatedUser(uid);
  try {
    const q = query(
      collection(db, 'users', uid, 'achievements'),
      where('userId', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as AchievementBadge), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function evaluateAndAwardBadges(params: {
  uid: string;
  reviews: WeeklyReview[];
  goals: Goal[];
  habitLogs: HabitLog[];
  existingBadges: AchievementBadge[];
}): Promise<AchievementBadge[]> {
  const { uid, reviews, goals, habitLogs, existingBadges } = params;
  await requireAuthenticatedUser(uid);
  const existingKeys = new Set(existingBadges.map((b) => b.badgeKey));

  const completedReviews = reviews.filter((r) => r.status === 'completed');
  const completedGoals = goals.filter((g) => g.status === 'completed');
  const completedHabitDays = habitLogs.filter((l) => l.completed);

  const candidates: Array<{ badgeKey: string; title: string; description: string }> = [];
  if (completedReviews.length >= 1) {
    candidates.push({
      badgeKey: 'first_review',
      title: 'First Sunday Reflection',
      description: 'Completed your first structured weekly review.',
    });
  }
  if (completedReviews.length >= 4) {
    candidates.push({
      badgeKey: 'four_reviews',
      title: 'Monthly Rhythm',
      description: 'Completed 4 weekly reviews.',
    });
  }
  if (completedGoals.length >= 3) {
    candidates.push({
      badgeKey: 'three_goals',
      title: 'Top 3 Finisher',
      description: 'Completed 3 weekly goals.',
    });
  }
  if (completedGoals.length >= 10) {
    candidates.push({
      badgeKey: 'ten_goals',
      title: 'Execution Momentum',
      description: 'Completed 10 weekly goals across your review cycles.',
    });
  }
  if (completedHabitDays.length >= 14) {
    candidates.push({
      badgeKey: 'habit_14',
      title: 'Steady Cadence',
      description: 'Logged 14 daily habit completions.',
    });
  }

  const newlyAwarded: AchievementBadge[] = [];
  for (const cand of candidates) {
    if (!existingKeys.has(cand.badgeKey)) {
      const badgeId = sanitizeId(cand.badgeKey);
      try {
        await setDoc(doc(db, 'users', uid, 'achievements', badgeId), {
          userId: uid,
          badgeKey: cand.badgeKey,
          title: cand.title,
          description: cand.description,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        newlyAwarded.push({
          id: badgeId,
          userId: uid,
          ...cand,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/achievements/${badgeId}`);
      }
    }
  }

  return [...existingBadges, ...newlyAwarded];
}

// ---------------------------------------------------------------------------
// Export & Account Data Deletion
// ---------------------------------------------------------------------------

export async function exportAllUserData(uid: string) {
  const [profile, reviews, goals, habits, habitLogs, insights, coachMessages, journalEntries, achievements] =
    await Promise.all([
      getUserProfile(uid),
      listWeeklyReviews(uid),
      listGoals(uid),
      listHabits(uid),
      listHabitLogs(uid),
      listAiInsights(uid),
      listCoachMessages(uid),
      listJournalEntries(uid),
      listAchievements(uid),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    profile,
    weeklyReviews: reviews,
    goals,
    habits,
    habitLogs,
    aiInsights: insights,
    coachMessages,
    journalEntries,
    achievements,
  };
}

export async function deleteAllUserData(uid: string): Promise<void> {
  await requireAuthenticatedUser(uid);
  const subcollections = [
    'weeklyReviews',
    'goals',
    'habits',
    'habitLogs',
    'aiInsights',
    'coachMessages',
    'notifications',
    'journalEntries',
    'achievements',
  ];

  for (const sub of subcollections) {
    const q = query(collection(db, 'users', uid, sub), where('userId', '==', uid), limit(200));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  await deleteDoc(doc(db, 'users', uid));
}

export function computeReviewStreak(reviews: WeeklyReview[], timeZone: string): {
  currentStreak: number;
  longestStreak: number;
} {
  const completedSet = new Set(
    reviews.filter((r) => r.status === 'completed').map((r) => r.weekStart),
  );
  if (completedSet.size === 0) return { currentStreak: 0, longestStreak: 0 };

  const { weekStart, prevWeekStart } = getWeekBoundsForDate(new Date(), timeZone);
  let cursor = completedSet.has(weekStart) ? weekStart : completedSet.has(prevWeekStart) ? prevWeekStart : '';
  let currentStreak = 0;
  while (cursor && completedSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysToIsoDate(cursor, -7);
  }

  // Longest streak over sorted completed weeks
  const sorted = Array.from(completedSet).sort();
  let longest = 0;
  let run = 0;
  let expectedNext = '';
  for (const wk of sorted) {
    if (wk === expectedNext) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    expectedNext = addDaysToIsoDate(wk, 7);
  }

  return { currentStreak, longestStreak: longest };
}
