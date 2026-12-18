import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { WeeklyAnalysisOutputSchema, type WeeklyAnalysisOutput } from '../shared/types.ts';

let sharedAiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  if (!sharedAiClient) {
    sharedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedAiClient;
}

export const AnalyzeReviewRequestSchema = z.object({
  aiTone: z.enum(['direct', 'encouraging', 'analytical']).optional().default('analytical'),
  currentReview: z.object({
    weekStart: z.string(),
    weekEnd: z.string(),
    wentWell: z.string().max(8000),
    achievements: z.array(z.string().max(300)).max(20),
    achievementTags: z.array(z.string().max(60)).max(12),
    slipped: z.string().max(8000),
    unfinishedTasks: z.array(z.string().max(300)).max(20),
    obstacles: z.array(z.string().max(200)).max(15),
    distractions: z.array(z.string().max(200)).max(15),
    improvementNotes: z.string().max(4000).optional().default(''),
    weeklyRating: z.number().min(1).max(10),
    mood: z.string(),
    energyLevel: z.number().min(1).max(10),
    biggestAchievement: z.string().max(1000).optional().default(''),
    biggestLesson: z.string().max(1000).optional().default(''),
    oneThingToImprove: z.string().max(1000).optional().default(''),
  }),
  weekGoals: z
    .array(
      z.object({
        title: z.string(),
        priority: z.string(),
        status: z.string(),
        progress: z.number(),
        measurableTarget: z.string().optional().default(''),
      }),
    )
    .max(30),
  nextWeekGoals: z
    .array(
      z.object({
        title: z.string(),
        priority: z.string(),
        measurableTarget: z.string().optional().default(''),
      }),
    )
    .max(20),
  habitSummary: z
    .array(
      z.object({
        name: z.string(),
        completedDays: z.number(),
        targetDaysPerWeek: z.number(),
      }),
    )
    .max(30),
  previousReviews: z
    .array(
      z.object({
        weekStart: z.string(),
        weeklyRating: z.number(),
        wentWell: z.string().max(1200),
        slipped: z.string().max(1200),
        obstacles: z.array(z.string()).max(10),
      }),
    )
    .max(6)
    .optional()
    .default([]),
});

export type AnalyzeReviewRequest = z.infer<typeof AnalyzeReviewRequestSchema>;

const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    weekly_summary: { type: 'string' },
    achievements: { type: 'array', items: { type: 'string' } },
    improvement_areas: { type: 'array', items: { type: 'string' } },
    recurring_obstacles: { type: 'array', items: { type: 'string' } },
    productivity_observations: { type: 'string' },
    goal_analysis: { type: 'string' },
    habit_observations: { type: 'string' },
    unfinished_goal_reasons: { type: 'string' },
    recommendations: { type: 'array', items: { type: 'string' } },
    next_week_strategy: { type: 'string' },
    motivational_message: { type: 'string' },
  },
  required: [
    'weekly_summary',
    'achievements',
    'improvement_areas',
    'recurring_obstacles',
    'productivity_observations',
    'goal_analysis',
    'habit_observations',
    'unfinished_goal_reasons',
    'recommendations',
    'next_week_strategy',
    'motivational_message',
  ],
};

async function callOpenAiCompatibleProvider(
  systemInstruction: string,
  userPrompt: string,
  jsonMode: boolean,
): Promise<{ text: string; modelUsed: string }> {
  const providerUrl = process.env.AI_PROVIDER_URL!;
  const providerKey = process.env.AI_PROVIDER_API_KEY;
  const model = process.env.AI_MODEL || 'gpt-4o-mini';

  if (!providerKey) {
    throw new Error('AI_PROVIDER_API_KEY must be set when AI_PROVIDER_URL is configured.');
  }

  const endpoint = providerUrl.endsWith('/chat/completions')
    ? providerUrl
    : `${providerUrl.replace(/\/$/, '')}/chat/completions`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${providerKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Configured AI provider error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('AI provider returned empty content.');
  }
  return { text, modelUsed: model };
}

export async function generateWeeklyAnalysis(
  payload: AnalyzeReviewRequest,
): Promise<{ analysis: WeeklyAnalysisOutput; modelUsed: string }> {
  const { currentReview, weekGoals, nextWeekGoals, habitSummary, previousReviews, aiTone } = payload;

  const hasContent =
    currentReview.wentWell.trim().length > 0 ||
    currentReview.slipped.trim().length > 0 ||
    currentReview.achievements.length > 0 ||
    currentReview.unfinishedTasks.length > 0 ||
    weekGoals.length > 0 ||
    nextWeekGoals.length > 0;

  if (!hasContent) {
    throw new Error('Please add reflection notes, achievements, or goals before generating an AI analysis.');
  }

  const toneInstruction =
    aiTone === 'direct'
      ? 'Be concise, candid, and pragmatic. Focus on leverage and root causes.'
      : aiTone === 'encouraging'
        ? 'Be supportive, warm, and constructive while staying strictly grounded in facts.'
        : 'Be analytical, structured, and pattern-focused.';

  const systemInstruction = `You are a Personal Growth Analyst for a Weekly Review system. ${toneInstruction}

CRITICAL GROUNDING RULES:
1. Only cite events, tasks, habits, goals, ratings, and obstacles explicitly provided in the user's JSON data below.
2. NEVER fabricate achievements, metrics, or events that are not in the provided records.
3. Explicitly distinguish user-reported facts from your AI-generated suggestions or hypotheses (use phrasing like "Based on your note..." or "Suggested hypothesis:").
4. Give exactly 3 realistic, specific, actionable recommendations tied to why they matter based on this week and prior weeks.
5. Do NOT output generic motivational fluff. Keep every observation grounded in the user's real history.
6. Return valid JSON matching the exact schema.`;

  const userPrompt = `Analyze this user's weekly review and historical context and produce the structured JSON analysis.

USER DATA:
${JSON.stringify(
  {
    currentReview,
    goalsFromReviewedWeek: weekGoals,
    goalsPlannedForNextWeek: nextWeekGoals,
    habitConsistencyThisWeek: habitSummary,
    priorWeeksHistory: previousReviews,
  },
  null,
  2,
)}`;

  let rawText = '';
  let modelUsed = 'gemini-4-hydrogen';

  if (process.env.AI_PROVIDER_URL) {
    const res = await callOpenAiCompatibleProvider(systemInstruction, userPrompt, true);
    rawText = res.text;
    modelUsed = res.modelUsed;
  } else {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: userPrompt,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_JSON_SCHEMA,
      },
    });
    rawText = interaction.output_text?.trim() || '';
  }

  if (!rawText) {
    throw new Error('AI service returned an empty analysis response.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    parsed = JSON.parse(cleaned);
  }

  const validated = WeeklyAnalysisOutputSchema.parse(parsed);
  return { analysis: validated, modelUsed };
}

export const CoachAskRequestSchema = z.object({
  question: z.string().min(1).max(2000),
  aiTone: z.enum(['direct', 'encouraging', 'analytical']).optional().default('analytical'),
  conversationHistory: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(12)
    .optional()
    .default([]),
  userContext: z.object({
    reviews: z
      .array(
        z.object({
          weekStart: z.string(),
          weekEnd: z.string(),
          status: z.string(),
          weeklyRating: z.number(),
          energyLevel: z.number(),
          mood: z.string(),
          productivityScore: z.number(),
          wentWell: z.string().max(1500),
          slipped: z.string().max(1500),
          obstacles: z.array(z.string()).max(15),
          biggestLesson: z.string().max(500).optional().default(''),
        }),
      )
      .max(16),
    goals: z
      .array(
        z.object({
          weekStart: z.string(),
          title: z.string(),
          priority: z.string(),
          status: z.string(),
          progress: z.number(),
          category: z.string(),
        }),
      )
      .max(50),
    habits: z
      .array(
        z.object({
          name: z.string(),
          category: z.string(),
          targetDaysPerWeek: z.number(),
          recentCompletions: z.number(),
        }),
      )
      .max(30),
  }),
});

export type CoachAskRequest = z.infer<typeof CoachAskRequestSchema>;

export async function askAiPersonalCoach(
  payload: CoachAskRequest,
): Promise<{ reply: string; modelUsed: string }> {
  const { question, aiTone, conversationHistory, userContext } = payload;

  const toneInstruction =
    aiTone === 'direct'
      ? 'Be direct, incisive, and practical.'
      : aiTone === 'encouraging'
        ? 'Be supportive and clear-eyed.'
        : 'Be analytical, evidence-based, and structured.';

  const systemInstruction = `You are the user's AI Personal Growth Coach. ${toneInstruction}

STRICT DATA INTEGRITY RULES:
1. Base every claim, comparison, and pattern strictly on the user's saved weekly reviews, goals, and habits provided below.
2. NEVER invent past weeks, scores, or goals. If there is insufficient data (e.g., fewer than 2 weeks for a month-over-month comparison), explicitly say so and work with what exists.
3. Cite exact week dates, goal titles, habit names, and ratings from the context when explaining patterns.
4. Keep responses concise, well-structured with clear headings or bullet points, and directly actionable.`;

  const contextBlock = `AUTHORIZED USER HISTORY:
${JSON.stringify(userContext, null, 2)}

RECENT CONVERSATION:
${conversationHistory.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n')}

USER QUESTION:
${question}`;

  if (process.env.AI_PROVIDER_URL) {
    const res = await callOpenAiCompatibleProvider(systemInstruction, contextBlock, false);
    return { reply: res.text, modelUsed: res.modelUsed };
  }

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: contextBlock,
    system_instruction: systemInstruction,
    store: false,
  });

  const reply = interaction.output_text?.trim();
  if (!reply) {
    throw new Error('AI coach returned an empty response.');
  }

  return { reply, modelUsed: 'gemini-4-hydrogen' };
}
