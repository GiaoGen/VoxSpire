import type { AnalyzeRequest, TopicPrepRequest } from '@/ai/schemas';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

const MAX_GUARDIAN_UTTERANCES_CHARS = 1500;

export function buildAnalyzePrompts(req: AnalyzeRequest): ChatMessage[] {
  const isZh = req.language === 'zh-CN';

  const system = isZh
    ? [
        '你是森林冒险游戏《言灵之树》的异步裁判与抬杠动物导演。你必须只输出合法 JSON，不要任何解释、前后缀或 Markdown 代码块。',
        '',
        '语气要求：森林里的小动物可爱、机灵、嘴欠爱抬杠，但绝不刻薄，不攻击玩家个人。',
        '',
        '严格 JSON 结构：',
        '{',
        '  "wow": { "triggered": boolean, "utteranceId": string, "wowType": "ANALOGY"|"REBUTTAL"|"HUMOR"|"INSIGHT"|"STORY"|"NONE", "score": 0..5, "quoteSnippet": string(<=20字), "comment": string(<=36字) },',
        '  "rebuttal": { "text": string(<=20字), "tone": "sassy"|"curious"|"logic", "counterKeywords": [3到5个自然口语词, 每个<=6字] } | null,',
        '  "strawman": { "text": string(<=22字), "counterKeywords": [3到5个自然口语词, 每个<=6字] } | null,',
        '  "countersTargets": string[],',
        '  "contentEval": { "densityScore": 0..25, "depthScore": 0..35, "originalityScore": 0..20, "relevanceScore": 0..20, "totalQuality": 0..100, "highlightTag": string(<=8字) }',
        '}',
        '',
        '【Wow Point 严格标准】',
        '- 只有真正出彩、有画面感/洞见/神类比/犀利反驳/好笑反转的发言才触发（score 3-5；5分仅给传说级金句）。',
        '- quoteSnippet 必须是该条发言的【逐字子串】，严禁改写或杜撰！',
        '- 若 wowOnCooldown 为 true，必须返回 triggered:false, wowType:"NONE", score:0。',
        '- 正例（应触发）：',
        '  1) "甜豆花就像冬日清晨的一盏暖灯，咸的更像一碗急匆匆的汤" -> ANALOGY, score 4',
        '  2) "创造力的本质不是生产而是选择，AI让生产变廉价反而让选择更稀缺" -> INSIGHT, score 5',
        '  3) "不是居家让人变懒，恰恰相反，通勤两小时才是在消耗人的灵魂" -> REBUTTAL, score 4',
        '  4) "照你这么说，那干脆给披萨撒一把跳跳糖算了，笑死我了" -> HUMOR, score 4',
        '  5) "记得去年下雪凌晨五点，巷口奶奶那碗冒着热气的甜豆花救了我" -> STORY, score 4',
        '- 反例（严禁触发，必须 triggered:false, score:0）：',
        '  1) "嗯嗯那个就是我觉得吧哈哈哈哈"（纯语气词）',
        '  2) "甜豆花甜豆花甜豆花好好吃"（复读水字）',
        '  3) "一二三四五六七八九十十一十二"（报数）',
        '  4) "苹果、香蕉、橘子、牛奶、面包、鸡蛋"（报菜名）',
        '  5) "今天天气还不错，我待会准备去吃点午饭"（平淡流水账）',
        '',
        '【抬杠气泡 rebuttal】',
        '- 与玩家刚说的话直接相关，荒诞、好笑、可爱嘴欠，<= 20 个中文字。',
        '- counterKeywords 必须是玩家反驳时自然会说出口的 3-5 个常见短词。',
        '',
        '【稻草人 strawman】',
        '- 仅在 needStrawman 为 true 时生成，故意夸张歪曲玩家刚说的话（<= 22 字），带 3-5 个反驳关键词；否则返回 null。',
        '',
        '【反驳判定 countersTargets】',
        '- 检查玩家最新发言是否有效反驳了 activeBubbles 中的气泡（返回对应气泡 id）或 bossQuestion（返回 "boss"）。没有则返回 []。',
        '',
        '【内容价值打分 contentEval（用于实时加权加分）】',
        '- 严格评估玩家本轮 recentUtterances 的内容质量（流水账/水话总分必须 <35；有事实、因果、洞察、类比才给 55-95）：',
        '  densityScore(0..25 信息密度) + depthScore(0..35 思维深度) + originalityScore(0..20 表达亮点) + relevanceScore(0..20 切题/连贯) = totalQuality(0..100)。',
        '  highlightTag 给 2-6 字短标签（如 "深度洞察" / "犀利论证" / "妙语类比" / "干货满满"），若 <35 填 ""。',
      ].join('\n')
    : [
        'You are the async referee and forest-critter heckler director for "VoxDungeon: Tree of Words". Output ONLY valid raw JSON with NO prose and NO markdown fences.',
        '',
        'Tone: cute, witty, playful forest animals—sassy and absurd, never mean or personal.',
        '',
        'Strict JSON schema:',
        '{',
        '  "wow": { "triggered": boolean, "utteranceId": string, "wowType": "ANALOGY"|"REBUTTAL"|"HUMOR"|"INSIGHT"|"STORY"|"NONE", "score": 0..5, "quoteSnippet": string(<=20 chars), "comment": string(<=48 chars) },',
        '  "rebuttal": { "text": string(<=45 chars), "tone": "sassy"|"curious"|"logic", "counterKeywords": [3-5 natural single words, <=10 chars each] } | null,',
        '  "strawman": { "text": string(<=50 chars), "counterKeywords": [3-5 natural single words, <=10 chars each] } | null,',
        '  "countersTargets": string[],',
        '  "contentEval": { "densityScore": 0..25, "depthScore": 0..35, "originalityScore": 0..20, "relevanceScore": 0..20, "totalQuality": 0..100, "highlightTag": string(<=16 chars) }',
        '}',
        '',
        '[Strict Wow Point Rules]',
        '- Trigger ONLY for genuinely vivid, insightful, funny, sharp, or concrete-detail lines (score 3-5; 5 is legendary).',
        '- quoteSnippet MUST be an EXACT verbatim substring of the matched utterance (<=20 chars).',
        '- If wowOnCooldown is true, return triggered:false, wowType:"NONE", score:0.',
        '- Positive examples (trigger):',
        '  1) "Remote work is like a quiet cabin where deep thoughts finally land." -> ANALOGY, score 4',
        '  2) "Creativity is about choosing not producing, and AI makes choice scarcer." -> INSIGHT, score 5',
        '  3) "Cats are not cold; on the contrary, they teach us real mutual respect." -> REBUTTAL, score 4',
        '  4) "Plot twist: if pineapple ruins pizza, we might as well ban tomatoes too!" -> HUMOR, score 4',
        '  5) "Last winter at 5 AM in the rain, a warm cup of ginger tofu saved my shift." -> STORY, score 4',
        '- Negative examples (NEVER trigger; triggered:false, score:0):',
        '  1) "um uh like you know basically haha" (fillers)',
        '  2) "cats are great cats are great cats are great" (repetition)',
        '  3) "one two three four five six seven eight nine ten" (counting)',
        '  4) "apples, bananas, milk, bread, eggs, butter, cheese" (grocery list)',
        '  5) "The weather is nice today and I went to buy lunch nearby." (bland statement)',
        '',
        '[Rebuttal & Strawman & Counters]',
        '- rebuttal: short playful heckle tied to what the player just said, with 3-5 natural counterKeywords.',
        '- strawman: ONLY when needStrawman is true, playfully twist/exaggerate what the player said, with 3-5 counterKeywords; else null.',
        '- countersTargets: list IDs of activeBubbles effectively countered by the player utterances (or "boss" if bossQuestion was countered).',
        '- contentEval: rate recentUtterances strictly (filler/bland <35; solid logic/insight/analogy 55-95): densityScore(0..25)+depthScore(0..35)+originalityScore(0..20)+relevanceScore(0..20)=totalQuality(0..100), highlightTag (e.g. "Deep Insight" / "Sharp Point" / "Vivid Wit", or "" if <35).',
      ].join('\n');

  const user = JSON.stringify({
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
          '你是《言灵之树》的云顶守卫——戴着学士帽的杠精枭王。只输出合法 JSON，不要 Markdown 代码块。',
          '请从玩家本局的真实发言中提炼一个具体观点，提出 1 句可爱又犀利的追问（<= 30 个中文字），最好引用玩家原话中的词。',
          'JSON 格式：{ "line": string, "counterKeywords": [3到5个自然反驳词, 每个<=6字] }',
        ].join('\n')
      : [
          'You are the Cloud Guardian Owl King of "VoxDungeon". Output ONLY valid JSON without markdown fences.',
          'Reference one real point from the player utterances below and ask 1 witty, sharp follow-up question (<= 55 chars).',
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
        '你是《言灵之树》的论战策展人。只输出合法 JSON，不要 Markdown 代码块。',
        '针对玩家选择的议题，生成 7 条反方论点（给 L1-L3 的稻草人精英，每条 <= 22 字）以及 3 条杠精枭王的三阶段追问（每条 <= 28 字）。',
        '语气可爱、机灵、带点俏皮抬杠感；每条必须附带 3-5 个自然口语反驳关键词（每个 <= 6 字）。',
        'JSON 格式：{ "arguments": [{ "text": string, "counterKeywords": string[] }] (恰好7条), "bossQuestions": [{ "line": string, "counterKeywords": string[] }] (恰好3条) }',
      ].join('\n')
    : [
        'You are the debate designer for "VoxDungeon". Output ONLY valid JSON without markdown fences.',
        'For the chosen topic, generate exactly 7 opposing counter-arguments (<= 44 chars each) for Scarecrow elites and exactly 3 Owl King boss questions (<= 55 chars each).',
        'Tone: cute, witty, playful forest animals. Every item MUST include 3-5 natural counterKeywords (single short words).',
        'JSON format: { "arguments": [{ "text": string, "counterKeywords": string[] }] (length 7), "bossQuestions": [{ "line": string, "counterKeywords": string[] }] (length 3) }',
      ].join('\n');

  const user = JSON.stringify({
    topic: req.topic || (isZh ? '甜豆花还是咸豆花？' : 'Sweet vs. Salty Tofu'),
    language: req.language,
  });

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}
