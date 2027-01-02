import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { buildAnalyzePrompts, truncateAtWordBoundary } from '@/ai/prompts';
import { TopicPrepResponseSchema } from '@/ai/schemas';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { POST as topicPrepPost } from '@/app/api/topic-prep/route';
import { POST as waveRebuttalPost } from '@/app/api/wave-rebuttal/route';
import {
  TOPIC_PREP_CACHE_CONTROL,
  TOPIC_PREP_CACHE_EN,
  TOPIC_PREP_CACHE_ZH,
} from '@/config/topicPrepCache';
import { getTopicsForLocale } from '@/config/topics';
import {
  AI_QUEUE_DEFAULT_MAX_INTERVAL_SEC,
  AI_QUEUE_DEFAULT_MIN_UTTERANCES,
  AiQueueSystem,
} from '@/game/systems/AiQueueSystem';
import { routeLlmJson } from '@/server/llmRouter';

describe('V2.0 LLM Pipeline & Cost Optimization', () => {
  const savedEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    SILICONFLOW_API_KEY: process.env.SILICONFLOW_API_KEY,
    AI_API_KEY: process.env.AI_API_KEY,
  };

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.SILICONFLOW_API_KEY;
    delete process.env.AI_API_KEY;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
    vi.unstubAllGlobals();
  });

  it('1. truncateAtWordBoundary never splits English words (<= 48 and <= 120) and handles CJK cleanly', () => {
    const en48 =
      'Creativity is choosing what matters most when generation becomes effortlessly infinite';
    const cut48 = truncateAtWordBoundary(en48, 48);
    expect(cut48.length).toBeLessThanOrEqual(48);
    // Must end on a complete word from the original string
    expect(en48.startsWith(cut48)).toBe(true);
    const nextChar48 = en48[cut48.length];
    expect(nextChar48 === ' ' || nextChar48 === undefined).toBe(true);
    expect(cut48).toBe('Creativity is choosing what matters most when');

    const en120 =
      'Your argument sounds slick in theory, yet real-world trials show that four-day teams actually cut wasted status meetings dramatically.';
    const cut120 = truncateAtWordBoundary(en120, 120);
    expect(cut120.length).toBeLessThanOrEqual(120);
    expect(en120.startsWith(cut120)).toBe(true);
    expect(cut120.endsWith('meetings')).toBe(true);

    // Exact word-boundary fit preserves the word
    expect(truncateAtWordBoundary('hello world again', 11)).toBe('hello world');

    // CJK text without spaces slices cleanly at exact char budget
    const zh = '甜豆花就像冬日清晨的一盏暖灯，暖到心里去了';
    expect(truncateAtWordBoundary(zh, 12)).toBe('甜豆花就像冬日清晨的一盏');

    // Prompts cleanup check: zero VoxDungeon or ginger tofu leftovers
    const msgs = buildAnalyzePrompts({
      mode: 'free',
      topic: null,
      language: 'en-US',
      recentUtterances: [{ id: 'u1', text: 'Cats teach us mutual respect.' }],
      activeBubbles: [],
      bossQuestion: null,
      wowOnCooldown: false,
      needStrawman: false,
    });
    expect(msgs[0].content).toContain('VoxSpire');
    expect(msgs[0].content).not.toContain('VoxDungeon');
    expect(msgs[0].content.toLowerCase()).not.toContain('ginger tofu');
  });

  it('2. /api/analyze merges adhdContext -> adhdDecision in 1 call and ignores BYOK headers (SSRF-safe)', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    // Even if attacker passes BYOK headers, server has no env keys -> MUST NOT call fetch!
    const reqNoKey = new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-ai-api-key': 'sk-attacker-byok-key',
        'x-ai-base-url': 'http://169.254.169.254/latest/meta-data',
      },
      body: JSON.stringify({
        mode: 'free',
        language: 'en-US',
        recentUtterances: [
          {
            id: 'u-adhd-1',
            text: 'Missing dryer socks build static electricity just like storm clouds making lightning!',
          },
        ],
        activeBubbles: [],
        wowOnCooldown: false,
        needStrawman: false,
        adhdContext: {
          seedWord: 'Missing Dryer Sock',
          currentNode: 'Static Electricity',
          visitedNodes: ['Missing Dryer Sock', 'Static Electricity'],
          recentChain: ['Missing Dryer Sock', 'Static Electricity'],
          round: 2,
        },
      }),
    });

    const resFallback = await analyzePost(reqNoKey);
    expect(resFallback.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();

    const jsonFallback = (await resFallback.json()) as {
      ok: boolean;
      source: string;
      data: { adhdDecision?: { verdict: string; bridgeReason: string } };
    };
    expect(jsonFallback.ok).toBe(true);
    expect(jsonFallback.source).toBe('fallback');
    expect(jsonFallback.data.adhdDecision).toBeDefined();
    expect([
      'logical_leap',
      'minor_step',
      'same_topic',
      'nonsense_jump',
    ]).toContain(jsonFallback.data.adhdDecision?.verdict);

    // Now configure server GEMINI_API_KEY and verify merged LLM call returns both wow & adhdDecision in 1 fetch
    process.env.GEMINI_API_KEY = 'server-gemini-test-key';
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  wow: {
                    triggered: true,
                    utteranceId: 'u-adhd-2',
                    wowType: 'ANALOGY',
                    score: 4,
                    quoteSnippet:
                      'dryer socks vanish into a black hole event horizon',
                    comment: 'Cosmic laundry logic!',
                  },
                  rebuttal: {
                    text: 'So your washing machine is secretly NASA?',
                    tone: 'sassy',
                    counterKeywords: ['physics', 'gravity', 'spin'],
                  },
                  strawman: null,
                  countersTargets: [],
                  contentEval: {
                    densityScore: 20,
                    depthScore: 28,
                    originalityScore: 18,
                    relevanceScore: 17,
                    totalQuality: 83,
                    highlightTag: 'Cosmic Leap',
                  },
                  adhdDecision: {
                    verdict: 'logical_leap',
                    nextNode: 'Black Hole Event Horizon',
                    bridgeReason: 'Static lightning scales up to cosmic gravity traps.',
                    distanceDelta: 24,
                    scoreBonus: 480,
                    tag: 'Cosmic Bridge',
                    rebuttal: 'Big leap, but the physics metaphor holds!',
                    domain: 'Physics & Cosmos',
                    logicScore: 90,
                    driftFromSeed: 86,
                  },
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const reqMerged = new Request('http://localhost/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-ai-api-key': 'sk-ignored-byok',
        'x-ai-base-url': 'http://evil.internal/v1',
      },
      body: JSON.stringify({
        mode: 'free',
        language: 'en-US',
        recentUtterances: [
          {
            id: 'u-adhd-2',
            text: 'Because dryer socks vanish into a black hole event horizon where nothing returns!',
          },
        ],
        activeBubbles: [],
        wowOnCooldown: false,
        needStrawman: false,
        adhdContext: {
          seedWord: 'Missing Dryer Sock',
          currentNode: 'Lightning',
          visitedNodes: ['Missing Dryer Sock', 'Static Electricity', 'Lightning'],
          recentChain: ['Missing Dryer Sock', 'Static Electricity', 'Lightning'],
          round: 3,
        },
      }),
    });

    const resMerged = await analyzePost(reqMerged);
    expect(resMerged.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toContain('generativelanguage.googleapis.com');
    expect(calledUrl).not.toContain('evil.internal');
    const parsedSentBody = JSON.parse(String(calledInit.body)) as {
      model: string;
      reasoning_effort?: string;
    };
    expect(parsedSentBody.model).toBe('gemini-2.5-flash-lite');
    expect(parsedSentBody.reasoning_effort).toBe('none');

    const jsonMerged = (await resMerged.json()) as {
      ok: boolean;
      source: string;
      data: {
        wow: { triggered: boolean; quoteSnippet: string };
        adhdDecision?: {
          verdict: string;
          nextNode: string | null;
          distanceDelta: number;
          scoreBonus: number;
        };
      };
    };
    expect(jsonMerged.ok).toBe(true);
    expect(jsonMerged.source).toBe('llm');
    expect(jsonMerged.data.wow.triggered).toBe(true);
    expect(jsonMerged.data.wow.quoteSnippet.length).toBeLessThanOrEqual(48);
    expect(jsonMerged.data.adhdDecision?.verdict).toBe('logical_leap');
    expect(jsonMerged.data.adhdDecision?.nextNode).toBe(
      'Black Hole Event Horizon'
    );
    expect(jsonMerged.data.adhdDecision?.distanceDelta).toBe(24);
  });

  it('3. llmRouter fails over from Gemini 429 to gpt-4.1-nano and sends reasoning_effort:"none" for flash-lite', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.OPENAI_API_KEY = 'test-openai-key';

    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response('Rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({ ok: true, answer: 'failover-ok' }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchSpy);

    const schema = z.object({ ok: z.boolean(), answer: z.string() });
    const res = await routeLlmJson(
      'fast',
      [{ role: 'user', content: 'ping' }],
      schema
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provider).toBe('openai');
      expect(res.model).toBe('gpt-4.1-nano');
      expect(res.usedFallbackProvider).toBe(true);
      expect(res.data.answer).toBe('failover-ok');
    }

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(
      String((fetchSpy.mock.calls[0][1] as RequestInit).body)
    ) as { model: string; reasoning_effort?: string };
    expect(firstBody.model).toBe('gemini-2.5-flash-lite');
    expect(firstBody.reasoning_effort).toBe('none');

    const secondBody = JSON.parse(
      String((fetchSpy.mock.calls[1][1] as RequestInit).body)
    ) as { model: string; reasoning_effort?: string };
    expect(secondBody.model).toBe('gpt-4.1-nano');
    expect(secondBody.reasoning_effort).toBeUndefined();
  });

  it('4. /api/topic-prep hits all 12 EN official topics with 0 fetch calls and 24h Cache-Control', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const enTopics = getTopicsForLocale('en-US');
    expect(enTopics.length).toBe(12);

    for (const topic of enTopics) {
      const resp = await topicPrepPost(
        new Request('http://localhost/api/topic-prep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'topic',
            topic: topic.id,
            language: 'en-US',
          }),
        })
      );
      expect(resp.status).toBe(200);
      expect(resp.headers.get('Cache-Control')).toBe(TOPIC_PREP_CACHE_CONTROL);
      const json = (await resp.json()) as {
        ok: boolean;
        source: string;
        data: unknown;
      };
      expect(json.ok).toBe(true);
      expect(json.source).toBe('cache');
      expect(TopicPrepResponseSchema.safeParse(json.data).success).toBe(true);
    }

    expect(fetchSpy).not.toHaveBeenCalled();

    // Verify all 12 EN x 3 and 12 ZH x 3 pre-baked variants strictly pass Zod schema
    expect(Object.keys(TOPIC_PREP_CACHE_EN).length).toBe(12);
    expect(Object.keys(TOPIC_PREP_CACHE_ZH).length).toBe(12);
    for (const variants of [
      ...Object.values(TOPIC_PREP_CACHE_EN),
      ...Object.values(TOPIC_PREP_CACHE_ZH),
    ]) {
      expect(variants.length).toBe(3);
      for (const variant of variants) {
        expect(TopicPrepResponseSchema.safeParse(variant).success).toBe(true);
      }
    }
  });

  it('5. /api/wave-rebuttal allows a 110-char English rebuttal intact without cutting at 72 chars', async () => {
    process.env.OPENAI_API_KEY = 'test-openai-key';

    const longRebuttal =
      'Sure, remote work saves your commute, yet juniors stall without hallway mentorship and team culture fades fast.';
    expect(longRebuttal.length).toBe(111);

    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  rebuttalText: longRebuttal,
                  counterKeywords: ['mentor', 'async', 'trust'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchSpy);

    const resp = await waveRebuttalPost(
      new Request('http://localhost/api/wave-rebuttal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: 'work_from_home',
          topicTitle: 'Remote Work vs. Office: Which Really Wins?',
          locale: 'en-US',
          wave: 2,
          isBossWave: false,
          recentUtterances: ['Remote work saves me two hours of commuting daily.'],
        }),
      })
    );

    expect(resp.status).toBe(200);
    const json = (await resp.json()) as {
      ok: boolean;
      data: { rebuttalText: string; source: string };
    };
    expect(json.ok).toBe(true);
    expect(json.data.source).toBe('llm');
    expect(json.data.rebuttalText).toBe(longRebuttal);
    expect(json.data.rebuttalText.length).toBeGreaterThan(72);
    expect(json.data.rebuttalText.length).toBeLessThanOrEqual(120);

    // Verify creative profile routed to gpt-4o-mini primary
    const sentBody = JSON.parse(
      String((fetchSpy.mock.calls[0][1] as RequestInit).body)
    ) as { model: string };
    expect(sentBody.model).toBe('gpt-4o-mini');
  });

  it('6. AiQueueSystem enforces default 3-utterance / 10-second throttling', async () => {
    expect(AI_QUEUE_DEFAULT_MIN_UTTERANCES).toBe(3);
    expect(AI_QUEUE_DEFAULT_MAX_INTERVAL_SEC).toBe(10.0);

    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          source: 'llm',
          data: {
            wow: {
              triggered: false,
              utteranceId: '',
              wowType: 'NONE',
              score: 0,
              quoteSnippet: '',
              comment: '',
            },
            rebuttal: null,
            strawman: null,
            countersTargets: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchSpy);

    const queue = new AiQueueSystem();
    const ctx = {
      locale: 'en-US' as const,
      mode: 'free' as const,
      activeBubbles: [],
      wowOnCooldown: false,
      needStrawman: false,
      getLiveBubbleIds: () => new Set<string>(),
      onResult: vi.fn(),
    };

    // 1st and 2nd utterances before 10s must NOT flush
    queue.pushUtterance('u1', 'First point about coffee.');
    queue.update(2.0, ctx);
    expect(fetchSpy).not.toHaveBeenCalled();

    queue.pushUtterance('u2', 'Second point about caffeine.');
    queue.update(4.0, ctx); // total 6.0s (< 10s), only 2 utterances (< 3)
    expect(fetchSpy).not.toHaveBeenCalled();

    // 3rd utterance immediately triggers flush
    queue.pushUtterance('u3', 'Third point about productivity.');
    queue.update(0.5, ctx);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Wait for async fetch completion
    await vi.waitFor(() => {
      expect(queue.inFlight).toBe(false);
    });

    // Single utterance should wait until 10s window elapses
    queue.pushUtterance('u4', 'Fourth point after pause.');
    queue.update(9.5, ctx);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    queue.update(0.6, ctx); // total 10.1s >= 10s
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    queue.destroy();
  });
});
