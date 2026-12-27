import { z } from 'zod';

export const AnalyzeUtteranceSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(600),
});

export const AnalyzeBubbleSchema = z.object({
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(120),
  kind: z
    .enum(['rebuttal', 'parrot_repeat', 'strawman', 'topic_argument'])
    .optional(),
  counterKeywords: z.array(z.string().max(24)).max(10).optional(),
});

export const AnalyzeRequestSchema = z.object({
  mode: z.enum(['free', 'topic', 'tutorial']).default('free'),
  topic: z.string().max(120).nullable().optional().default(null),
  language: z.enum(['zh-CN', 'en-US']).default('zh-CN'),
  recentUtterances: z.array(AnalyzeUtteranceSchema).min(1).max(12),
  activeBubbles: z.array(AnalyzeBubbleSchema).max(10).default([]),
  bossQuestion: z.string().max(160).nullable().optional().default(null),
  wowOnCooldown: z.boolean().default(false),
  needStrawman: z.boolean().default(false),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const WowTypeOrNoneSchema = z.enum([
  'ANALOGY',
  'REBUTTAL',
  'HUMOR',
  'INSIGHT',
  'STORY',
  'NONE',
]);

export const AnalyzeResponseSchema = z.object({
  wow: z.object({
    triggered: z.boolean(),
    utteranceId: z.string().default(''),
    wowType: WowTypeOrNoneSchema.default('NONE'),
    score: z.number().int().min(0).max(5).default(0),
    quoteSnippet: z.string().max(24).default(''),
    comment: z.string().max(60).default(''),
  }),
  rebuttal: z
    .object({
      text: z.string().min(1).max(80),
      tone: z.enum(['sassy', 'curious', 'logic']).default('sassy'),
      counterKeywords: z.array(z.string().min(1).max(16)).min(3).max(6),
    })
    .nullable()
    .default(null),
  strawman: z
    .object({
      text: z.string().min(1).max(80),
      counterKeywords: z.array(z.string().min(1).max(16)).min(3).max(6),
    })
    .nullable()
    .default(null),
  countersTargets: z.array(z.string()).default([]),
});

export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

export const TopicPrepRequestSchema = z.object({
  mode: z.enum(['topic', 'guardian']),
  topic: z.string().max(120).optional().default(''),
  language: z.enum(['zh-CN', 'en-US']).default('zh-CN'),
  playerUtterances: z.array(z.string().max(600)).max(60).optional(),
});

export type TopicPrepRequest = z.infer<typeof TopicPrepRequestSchema>;

export const TopicArgumentSchema = z.object({
  text: z.string().min(1).max(48),
  counterKeywords: z.array(z.string().min(1).max(12)).min(3).max(6),
});

export const BossQuestionSchema = z.object({
  line: z.string().min(1).max(60),
  counterKeywords: z.array(z.string().min(1).max(12)).min(3).max(6),
});

export const TopicPrepResponseSchema = z.object({
  arguments: z.array(TopicArgumentSchema).length(7),
  bossQuestions: z.array(BossQuestionSchema).length(3),
});

export type TopicPrepResponse = z.infer<typeof TopicPrepResponseSchema>;

export const GuardianPrepResponseSchema = z.object({
  line: z.string().min(1).max(60),
  counterKeywords: z.array(z.string().min(1).max(12)).min(3).max(6),
});

export type GuardianPrepResponse = z.infer<typeof GuardianPrepResponseSchema>;
