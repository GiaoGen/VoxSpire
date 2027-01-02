import type { AnalyzeRequest, TopicPrepRequest } from '@/ai/schemas';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface AdhdContext {
  seedWord: string;
  currentNode: string;
  visitedNodes: string[];
  recentChain: string[];
  round: number;
  domainsVisited?: string[];
  pendingRejectedTarget?: string | null;
}

export interface MergedAdhdDecision {
  verdict: 'logical_leap' | 'minor_step' | 'same_topic' | 'nonsense_jump';
  nextNode: string | null;
  bridgeReason: string;
  distanceDelta: number;
  scoreBonus: number;
  tag: string;
  rebuttal: string;
  domain?: string;
  logicScore?: number;
  driftFromSeed?: number;
}

export interface AnalyzePromptRequest extends AnalyzeRequest {
  adhdContext?: AdhdContext | null;
}

export interface AdhdJudgePromptInput {
  seedWord: string;
  chain: string[];
  domainsVisited: string[];
  pendingRejectedTarget?: string | null;
  recentUtterances: string[];
  language: 'zh-CN' | 'en-US';
}

const MAX_GUARDIAN_UTTERANCES_CHARS = 1500;

/**
 * Truncates text cleanly without splitting English words in half.
 * - For space-delimited text (EN), backs up to the last whitespace boundary <= maxChars.
 * - For CJK or single unbroken tokens, slices cleanly by Unicode code points.
 */
export function truncateAtWordBoundary(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (!trimmed || maxChars <= 0) return '';

  const chars = Array.from(trimmed);
  if (chars.length <= maxChars) return trimmed;

  const sliced = chars.slice(0, maxChars).join('');
  const nextChar = chars[maxChars] ?? '';

  // If the next character is whitespace or sentence punctuation, the slice already ends on a word boundary
  if (/[\s.,!?;:)\]}"'—–-]/.test(nextChar)) {
    return sliced.replace(/[\s,;:—–-]+$/, '').trim();
  }

  // If there is whitespace inside the slice (English / Latin phrases), back up to last space
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > 0) {
    return sliced
      .slice(0, lastSpace)
      .replace(/[\s,;:—–-]+$/, '')
      .trim();
  }

  // Pure CJK or single unbroken token
  return sliced.trim();
}

function buildAdhdAnalyzeSection(isZh: boolean): string {
  if (isZh) {
    return [
      '',
      '【ADHD 思维漫游联合裁判 adhdDecision】',
      '请求包含 adhdContext，请在同一次 JSON 中额外输出 "adhdDecision"：',
      '{ "verdict": "logical_leap"|"minor_step"|"same_topic"|"nonsense_jump", "nextNode": string|null, "bridgeReason": string(<=36字), "distanceDelta": 0..35, "scoreBonus": 0..1200, "tag": string(<=12字), "rebuttal": string(<=32字), "domain": string(<=10字), "logicScore": 0..100, "driftFromSeed": 0..100 }',
      '- 正例（logical_leap）："失踪的袜子 -> 洗衣机静电 -> 闪电 -> 黑洞事件视界"（每步有物理/类比桥接，高分 distanceDelta 18-30，logicScore >= 80）',
      '- 反例（nonsense_jump）："冰美式 -> 霸王龙宇宙飞船"（无铺垫硬跳，判逻辑断链 nonsense_jump，distanceDelta 0，logicScore < 45）',
      '- 原地打转或回到 visitedNodes 判 same_topic（nextNode: null）；小幅延伸判 minor_step。',
    ].join('\n');
  }

  return [
    '',
    '[ADHD Logic-Drift Judge: adhdDecision]',
    'adhdContext is present—also include "adhdDecision" in the same JSON:',
    '{ "verdict": "logical_leap"|"minor_step"|"same_topic"|"nonsense_jump", "nextNode": string|null, "bridgeReason": string(<=65 chars), "distanceDelta": 0..35, "scoreBonus": 0..1200, "tag": string(<=20 chars), "rebuttal": string(<=65 chars), "domain": string(<=20 chars), "logicScore": 0..100, "driftFromSeed": 0..100 }',
    '- Good example (logical_leap): "Missing Dryer Sock -> Static Electricity -> Lightning -> Black Hole Event Horizon" (clear physical/analogical bridge; distanceDelta 18-30, logicScore >= 80).',
    '- Bad example (nonsense_jump): "Iced Coffee -> T-Rex Spaceship" (abrupt random jump with no link -> Logic Snap, distanceDelta 0, logicScore < 45).',
    '- Looping on currentNode/visitedNodes -> same_topic (nextNode: null); small adjacent hop -> minor_step.',
  ].join('\n');
}

export function buildAnalyzePrompts(req: AnalyzePromptRequest): ChatMessage[] {
  const isZh = req.language === 'zh-CN';
  const hasAdhd = Boolean(req.adhdContext);

  const systemBase = isZh
    ? [
        '你是森林语音肉鸽《言灵之树 · VoxSpire》的异步裁判与抬杠动物导演。只输出合法 JSON，无解释、无 Markdown。',
        '语气：可爱、机灵、俏皮抬杠，不攻击玩家。',
        'JSON结构：{',
        '  "wow": { "triggered": boolean, "utteranceId": string, "wowType": "ANALOGY"|"REBUTTAL"|"HUMOR"|"INSIGHT"|"STORY"|"NONE", "score": 0..5, "quoteSnippet": string(<=24字), "comment": string(<=36字) },',
        '  "rebuttal": { "text": string(<=32字), "tone": "sassy"|"curious"|"logic", "counterKeywords": [3-5个口语词, <=6字] } | null,',
        '  "strawman": { "text": string(<=32字), "counterKeywords": [3-5个口语词, <=6字] } | null,',
        '  "countersTargets": string[],',
        '  "contentEval": { "densityScore": 0..25, "depthScore": 0..35, "originalityScore": 0..20, "relevanceScore": 0..20, "totalQuality": 0..100, "highlightTag": string(<=8字) }',
        '}',
        '【Wow标准】仅出彩类比/洞见/反驳/幽默/故事触发(score 3-5)；quoteSnippet必须为发言逐字子串(<=24字)；wowOnCooldown=true时必须triggered:false。',
        '- 正例："创造力的本质不是生产而是选择，AI让生产变廉价反而让选择更稀缺"->INSIGHT 5；"不是居家让人变懒，通勤两小时才在消耗灵魂"->REBUTTAL 4。',
        '- 反例："嗯嗯那个哈哈"、"一二三四五"、"苹果香蕉牛奶面包"、平淡流水账 -> triggered:false, score:0。',
        '【其他】rebuttal紧扣发言(<=32字)；strawman仅needStrawman=true时生成否则null；countersTargets列出被反驳的activeBubbles id或"boss"；contentEval严格打分(水话<35)。',
      ].join('\n')
    : [
        'You are the async referee & forest-critter heckler for "VoxSpire: Tree of Words". Output ONLY valid raw JSON (no prose, no fences).',
        'Tone: witty, playful forest critters—sassy, never personal.',
        'JSON schema: {',
        '  "wow": { "triggered": boolean, "utteranceId": string, "wowType": "ANALOGY"|"REBUTTAL"|"HUMOR"|"INSIGHT"|"STORY"|"NONE", "score": 0..5, "quoteSnippet": string(<=48 chars), "comment": string(<=54 chars) },',
        '  "rebuttal": { "text": string(<=65 chars), "tone": "sassy"|"curious"|"logic", "counterKeywords": [3-5 short words] } | null,',
        '  "strawman": { "text": string(<=65 chars), "counterKeywords": [3-5 short words] } | null,',
        '  "countersTargets": string[],',
        '  "contentEval": { "densityScore": 0..25, "depthScore": 0..35, "originalityScore": 0..20, "relevanceScore": 0..20, "totalQuality": 0..100, "highlightTag": string(<=16 chars) }',
        '}',
        '[Wow Rules] Trigger ONLY for vivid analogies, sharp rebuttals, wit, insights, or concrete stories (score 3-5). quoteSnippet MUST be an exact verbatim substring (<=48 chars). If wowOnCooldown=true, triggered:false, score:0.',
        '- Good: "Creativity is choosing, not generating—AI just makes taste scarcer." -> INSIGHT 5; "Commuting two hours drains more soul than remote work ever could." -> REBUTTAL 4; "At 5 AM in a freezing subway, a stranger\'s thermos of cocoa saved my shift." -> STORY 4.',
        '- Reject (triggered:false): fillers ("um like haha"), repetition, counting, grocery lists, bland remarks.',
        '[Other] rebuttal: punchy heckle (<=65 chars) + 3-5 natural counterKeywords. strawman: only if needStrawman=true else null. countersTargets: countered activeBubbles IDs or "boss". contentEval: strict 0..100 (filler <35).',
      ].join('\n');

  const system = hasAdhd
    ? `${systemBase}${buildAdhdAnalyzeSection(isZh)}`
    : systemBase;

  const userPayload: Record<string, unknown> = {
    mode: req.mode,
    topic: req.topic,
    language: req.language,
    wowOnCooldown: req.wowOnCooldown,
    needStrawman: req.needStrawman,
    bossQuestion: req.bossQuestion,
    recentUtterances: req.recentUtterances,
    activeBubbles: req.activeBubbles.map((b) => ({
      id: b.id,
      text: b.text,
      kind: b.kind,
    })),
  };

  if (req.adhdContext) {
    userPayload.adhdContext = req.adhdContext;
  }

  return [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(userPayload) },
  ];
}

export function buildAdhdJudgePrompts(
  input: AdhdJudgePromptInput
): ChatMessage[] {
  const isZh = input.language === 'zh-CN';

  const system = isZh
    ? [
        '你是语音肉鸽《言灵之树 · VoxSpire》ADHD 思维漫游模式的逻辑跳跃裁判。只输出严格 JSON，无解释、无代码块。',
        '规则：',
        '1. 有清晰因果/类比/属性/典故桥接的跨界跳跃判 valid_jump；',
        '2. 正例："失踪的袜子 -> 洗衣机静电 -> 闪电 -> 黑洞事件视界"（逻辑自洽的高分跨界，logicScore >= 80）；',
        '3. 反例："冰美式 -> 霸王龙宇宙飞船"（毫无铺垫硬跳，判 logic_break，logicScore < 50，rejectedTarget 填硬跳词）；',
        '4. 原地打转或回到已访问节点判 orbit_stay（newNode: null）；',
        '5. 若成功把 pendingRejectedTarget 圆回来，判 comeback。',
        'JSON：{"verdict":"valid_jump|logic_break|orbit_stay|comeback","newNode":"2-6字或null","domain":"2-4字领域","logicScore":0-100,"driftFromSeed":0-100,"stepNovelty":0-100,"bridgeSummary":"<=32字点评","rejectedTarget":"词或null"}',
      ].join('\n')
    : [
        'You are the Logic Drift Judge for "VoxSpire: ADHD Mode". Output ONLY strict JSON with no prose or fences.',
        'Rules:',
        '1. Reward bold semantic drift when backed by a real causal, physical, cultural, or analogical bridge (valid_jump).',
        '2. Good few-shot: "Missing Dryer Sock -> Static Electricity -> Lightning -> Black Hole Event Horizon" -> valid_jump, logicScore 88, high driftFromSeed.',
        '3. Bad few-shot: "Iced Coffee -> T-Rex Spaceship" (no bridge explained) -> logic_break (Logic Snap), logicScore 28, rejectedTarget: "T-Rex Spaceship".',
        '4. Circling the same concept or revisiting an old node -> orbit_stay (newNode: null).',
        '5. Cleverly redeeming pendingRejectedTarget with a real bridge -> comeback.',
        'JSON: {"verdict":"valid_jump|logic_break|orbit_stay|comeback","newNode":"1-3 word concept or null","domain":"1-2 word domain","logicScore":0-100,"driftFromSeed":0-100,"stepNovelty":0-100,"bridgeSummary":"<=65 chars witty summary","rejectedTarget":"short concept or null"}',
      ].join('\n');

  const user = JSON.stringify({
    seedWord: input.seedWord,
    currentChain: input.chain.length > 0 ? input.chain : [input.seedWord],
    domainsVisited: input.domainsVisited,
    pendingRejectedTarget: input.pendingRejectedTarget ?? null,
    playerRecentSpeech: input.recentUtterances,
  });

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function buildTopicPrepPrompts(req: TopicPrepRequest): ChatMessage[] {
  const isZh = req.language === 'zh-CN';

  if (req.mode === 'guardian') {
    const joined = (req.playerUtterances ?? [])
      .map((u) => u.trim())
      .filter((u) => u.length > 0)
      .join('\n')
      .slice(0, MAX_GUARDIAN_UTTERANCES_CHARS);

    const system = isZh
      ? [
          '你是《言灵之树 · VoxSpire》的云顶守卫——戴着学士帽的杠精枭王。只输出合法 JSON，不要 Markdown 代码块。',
          '请从玩家本局的真实发言中提炼一个具体观点，提出 1 句可爱又犀利的追问（<= 32 个中文字），最好引用玩家原话中的词。',
          'JSON 格式：{ "line": string, "counterKeywords": [3到5个自然反驳词, 每个<=6字] }',
        ].join('\n')
      : [
          'You are the Cloud Guardian Owl King of "VoxSpire". Output ONLY valid JSON without markdown fences.',
          'Reference one real point from the player utterances below and ask 1 witty, sharp follow-up question (<= 58 chars).',
          'JSON format: { "line": string, "counterKeywords": [3-5 natural single words] }',
        ].join('\n');

    const user = JSON.stringify({
      language: req.language,
      playerUtterances: joined || '(no utterances yet)',
    });

    return [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
  }

  const system = isZh
    ? [
        '你是《言灵之树 · VoxSpire》的论战策展人。只输出合法 JSON，不要 Markdown 代码块。',
        '针对玩家选择的议题，生成 7 条反方论点（给 L1-L3 的稻草人精英，每条 <= 24 字）以及 3 条杠精枭王的三阶段追问（每条 <= 30 字）。',
        '语气可爱、机灵、带点俏皮抬杠感；每条必须附带 3-5 个自然口语反驳关键词（每个 <= 6 字）。',
        'JSON 格式：{ "arguments": [{ "text": string, "counterKeywords": string[] }] (恰好7条), "bossQuestions": [{ "line": string, "counterKeywords": string[] }] (恰好3条) }',
      ].join('\n')
    : [
        'You are the debate designer for "VoxSpire". Output ONLY valid JSON without markdown fences.',
        'For the chosen topic, generate exactly 7 opposing counter-arguments (<= 46 chars each) for Scarecrow elites and exactly 3 Owl King boss questions (<= 58 chars each).',
        'Tone: cute, witty, playful forest critters. Every item MUST include 3-5 natural counterKeywords (single short words).',
        'JSON format: { "arguments": [{ "text": string, "counterKeywords": string[] }] (length 7), "bossQuestions": [{ "line": string, "counterKeywords": string[] }] (length 3) }',
      ].join('\n');

  const user = JSON.stringify({
    topic: req.topic || (isZh ? '甜豆花还是咸豆花？' : 'Is a Hot Dog Technically a Sandwich?'),
    language: req.language,
  });

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}
