import { NextResponse } from 'next/server';
import { z } from 'zod';
import { truncateAtWordBoundary } from '@/ai/prompts';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import { resolveOfficialTopicId } from '@/config/topicPrepCache';
import { hasConfiguredLlmProvider, routeLlmJson } from '@/server/llmRouter';

export const runtime = 'nodejs';

const WaveRebuttalRequestSchema = z.object({
  topicId: z.string().max(64).optional().default(''),
  topicTitle: z.string().max(120).optional().default(''),
  locale: z.enum(['zh-CN', 'en-US']).optional().default('en-US'),
  wave: z.number().int().min(1).max(99).default(2),
  isBossWave: z.boolean().optional().default(false),
  recentUtterances: z.array(z.string().max(240)).max(8).optional().default([]),
});

const LlmWaveRebuttalSchema = z.object({
  rebuttalText: z.string().trim().min(4).max(200),
  counterKeywords: z.array(z.string().trim().min(1).max(16)).min(1).max(5),
});

interface FallbackRebuttalItem {
  textZh: string;
  textEn: string;
  keywordsZh: string[];
  keywordsEn: string[];
}

/**
 * Complete offline fallback rebuttal bank covering all 12 EN + 12 ZH official
 * topics (16 unique IDs). Last entry in each topic is the Boss-wave savage opener.
 */
const TOPIC_FALLBACK_REBUTTALS: Record<string, FallbackRebuttalItem[]> = {
  sweet_vs_salty_tofu: [
    {
      textZh: '糖水只会掩盖豆花本身的豆香，咸卤虾皮才是灵魂提鲜！',
      textEn: 'Sugar masks the bean aroma—savory broth brings out real flavor!',
      keywordsZh: ['豆香', '清甜', '口感', '层次'],
      keywordsEn: ['aroma', 'sweet', 'texture', 'balance'],
    },
    {
      textZh: '早餐配油条吃咸豆花顶饱又暖胃，甜豆花只能当饭后甜品！',
      textEn: 'Savory tofu is a real breakfast; sweet tofu is merely dessert!',
      keywordsZh: ['早餐', '解腻', '治愈', '百搭'],
      keywordsEn: ['breakfast', 'dessert', 'comfort', 'versatile'],
    },
    {
      textZh: '咸口有榨菜紫菜辣油丰富口感，甜豆花太单调了！',
      textEn: 'Savory toppings create rich layers while sweet tofu feels flat!',
      keywordsZh: ['纯粹', '顺滑', '原味', '桂花'],
      keywordsEn: ['pure', 'smooth', 'simple', 'natural'],
    },
    {
      textZh: '枭王终审：百年后只能留一碗豆花传世，你凭什么保你手里这碗？',
      textEn: 'Owl King Final Verdict: only one tofu bowl survives a century—defend yours!',
      keywordsZh: ['经典', '记忆', '传承', '纯粹'],
      keywordsEn: ['classic', 'memory', 'tradition', 'pure'],
    },
  ],
  pineapple_on_pizza: [
    {
      textZh: '热烤水果配芝士番茄酱，酸甜汁水把饼底都泡软了，简直异端！',
      textEn: 'Hot wet pineapple turns crispy pizza crust into soggy fruit soup!',
      keywordsZh: ['解腻', '酸甜', '平衡', '风味'],
      keywordsEn: ['balance', 'sweet', 'crust', 'flavor'],
    },
    {
      textZh: '正宗意大利披萨百年传统讲究纯粹麦香与芝士，绝没有菠萝！',
      textEn: 'Centuries of Naples pizza craft never asked for tropical fruit on melted cheese!',
      keywordsZh: ['创新', '融合', '番茄', '包容'],
      keywordsEn: ['innovation', 'fusion', 'tomato', 'tradition'],
    },
    {
      textZh: '烤过的菠萝发酸发柴，和培根火腿根本不是一个世界的味道！',
      textEn: 'Baked pineapple clashes wildly with garlic and smoky cheese—pure culinary chaos!',
      keywordsZh: ['果香', '焦糖', '咸甜', '层次'],
      keywordsEn: ['caramelized', 'savory', 'ham', 'juicy'],
    },
    {
      textZh: '枭王终审：如果菠萝能合法上披萨，那西瓜和香蕉凭什么被拦在门外？',
      textEn: 'Owl King Final Verdict: if pineapple gets a pizza pass, why ban watermelon and bananas?',
      keywordsZh: ['酸度', '搭配', '火腿', '烤制'],
      keywordsEn: ['acidity', 'pairing', 'ham', 'roast'],
    },
  ],
  hot_dog_sandwich: [
    {
      textZh: '一根连着的面包胚夹香肠，按食物立方体法则明明是卷饼不是三明治！',
      textEn: 'One hinged bun wrapping meat on three sides is a taco by the Cube Rule, not a sandwich!',
      keywordsZh: ['面包', '结构', '三明治', '习惯'],
      keywordsEn: ['bun', 'taco', 'bread', 'split'],
    },
    {
      textZh: '你去餐厅点一份三明治，服务员端来根热狗，你真不会当场翻脸？',
      textEn: 'Order a sandwich at any deli and get handed a hot dog—tell me you would not send it back!',
      keywordsZh: ['菜单', '习惯', '生活', '定义'],
      keywordsEn: ['deli', 'usage', 'menu', 'expect'],
    },
    {
      textZh: '如果连热狗都算三明治，那肉夹馍、汉堡和煎饼果子岂不全成亲戚了？',
      textEn: 'If a hot dog counts as a sandwich, then every sub, gyro, and burrito is a sandwich too!',
      keywordsZh: ['分类', '边界', '潜艇堡', '逻辑'],
      keywordsEn: ['sub', 'category', 'rule', 'filling'],
    },
    {
      textZh: '枭王终审：撕开热狗面包那道折痕的瞬间，它难道就魔法变身成三明治了吗？',
      textEn: 'Owl King Final Verdict: does accidentally tearing the bun hinge magically transform a hot dog into a sandwich?',
      keywordsZh: ['折痕', '本质', '语言', '规则'],
      keywordsEn: ['hinge', 'dictionary', 'logic', 'shape'],
    },
  ],
  tipping_culture: [
    {
      textZh: '买瓶矿泉水都要翻转屏幕让你选25%小费，这哪是礼貌，分明是道德绑架！',
      textEn: 'Flipping an iPad for a 25% tip after handing over a bottled water is pure checkout guilt!',
      keywordsZh: ['屏幕', '绑架', '服务', '合理'],
      keywordsEn: ['ipad', 'guilt', 'service', 'counter'],
    },
    {
      textZh: '小费制度本质是让老板少发底薪，把人力成本偷偷甩给顾客买单！',
      textEn: 'Tipping just lets restaurant owners dodge living wages and offload payroll onto diners!',
      keywordsZh: ['底薪', '老板', '透明', '公平'],
      keywordsEn: ['wage', 'owner', 'payroll', 'fair'],
    },
    {
      textZh: '欧洲和日本不强制给小费，服务一样周到，价格还明明白白写在菜单上！',
      textEn: 'Europe and Japan pay staff directly with zero tip math and service stays world-class!',
      keywordsZh: ['菜单', '透明', '激励', '习惯'],
      keywordsEn: ['europe', 'menu', 'price', 'honest'],
    },
    {
      textZh: '枭王终审：如果明天取消小费、菜单普涨25%，顾客真会开心买单吗？',
      textEn: 'Owl King Final Verdict: abolish tipping tomorrow and raise every menu 25%—will diners actually cheer?',
      keywordsZh: ['涨价', '透明', '服务员', '收入'],
      keywordsEn: ['menu', 'servers', 'total', 'honest'],
    },
  ],
  ai_replaces_creativity: [
    {
      textZh: 'AI 一秒生成百幅画作和剧本，效率早已碾压人类创作者！',
      textEn: 'AI drafts a hundred polished scripts before you finish your coffee—raw speed already won!',
      keywordsZh: ['灵魂', '体验', '情感', '共鸣'],
      keywordsEn: ['soul', 'experience', 'emotion', 'empathy'],
    },
    {
      textZh: '所谓人类灵感，本质不也是把看过的东西重组拼接吗？',
      textEn: 'Strip away the romance—isn’t human inspiration just remixing past memories anyway?',
      keywordsZh: ['突破', '经历', '动机', '原创'],
      keywordsEn: ['breakthrough', 'lived', 'intent', 'original'],
    },
    {
      textZh: '观众只在乎成品好不好看，谁在乎背后是不是算法写的？',
      textEn: 'Audiences judge the final work on screen—who really checks whether silicon wrote it?',
      keywordsZh: ['真实', '信任', '意义', '连接'],
      keywordsEn: ['authentic', 'trust', 'meaning', 'connection'],
    },
    {
      textZh: '枭王终审：当 AI 能完美模仿人类泪水时，人类创造力还剩下什么不可替代？',
      textEn: 'Owl King Final Verdict: when AI mimics human heartbreak flawlessly, what remains uniquely yours?',
      keywordsZh: ['生命', '选择', '价值观', '热爱'],
      keywordsEn: ['life', 'choice', 'taste', 'stakes'],
    },
  ],
  work_from_home: [
    {
      textZh: '居家办公全靠自律，沟通全靠打字，团队默契根本建立不起来！',
      textEn: 'Remote work kills spontaneous hallway sparks and turns simple chats into Slack marathons!',
      keywordsZh: ['异步', '专注', '效率', '结果'],
      keywordsEn: ['async', 'focus', 'efficiency', 'results'],
    },
    {
      textZh: '在家工作生活边界模糊，反而让人 24 小时待命更焦虑！',
      textEn: 'Working from your couch blurs every boundary until your home becomes a 24/7 cubicle!',
      keywordsZh: ['通勤', '时间', '自由', '节奏'],
      keywordsEn: ['commute', 'time', 'boundary', 'rhythm'],
    },
    {
      textZh: '新人远程根本没人带，面对面五分钟能讲清的事要开半小时会！',
      textEn: 'Juniors drown remotely—five minutes at a whiteboard beats an hour of awkward video calls!',
      keywordsZh: ['文档', '工具', '流程', '透明'],
      keywordsEn: ['docs', 'mentor', 'process', 'clarity'],
    },
    {
      textZh: '枭王终审：如果取消坐班后业绩和创新双双下滑，你拿什么证明远程更优？',
      textEn: 'Owl King Final Verdict: if innovation stalls after emptying the office, how do you defend remote work?',
      keywordsZh: ['产出', '成本', '人才', '信任'],
      keywordsEn: ['output', 'trust', 'talent', 'hybrid'],
    },
  ],
  four_day_workweek: [
    {
      textZh: '把五天工作塞进四天，每天加班到十点，反而把人逼得更累！',
      textEn: 'Cramming forty hours into four brutal days just leaves parents exhausted and burned out!',
      keywordsZh: ['效率', '会议', '聚焦', '精简'],
      keywordsEn: ['focus', 'meetings', 'hours', 'output'],
    },
    {
      textZh: '医院、餐厅和物流能每周休三天吗？四天工作制只是白领的特权幻想！',
      textEn: 'Hospitals, cafes, and delivery drivers cannot vanish on Fridays—this only works for laptop jobs!',
      keywordsZh: ['轮班', '排班', '服务', '公平'],
      keywordsEn: ['shift', 'rotate', 'service', 'staff'],
    },
    {
      textZh: '竞争对手每周干五天甚至六天，你休三天客户早就跑光了！',
      textEn: 'While your team takes Friday off, five-day competitors are quietly stealing every client!',
      keywordsZh: ['产出', '留存', '质量', '竞争'],
      keywordsEn: ['quality', 'client', 'trial', 'edge'],
    },
    {
      textZh: '枭王终审：少干20%天数却要拿100%工资，凭什么说服老板不是你在摸鱼？',
      textEn: 'Owl King Final Verdict: prove to a skeptical CEO that 80% calendar time delivers 100% real revenue!',
      keywordsZh: ['价值', '产出', '疲劳', '试行'],
      keywordsEn: ['value', 'revenue', 'rested', 'proof'],
    },
  ],
  early_bird_vs_night_owl: [
    {
      textZh: '深夜万籁俱寂才没有消息打扰，夜猫子的灵感爆发力远胜清晨！',
      textEn: 'Midnight has zero Slack pings and pure deep flow—night owls crush early birds on creativity!',
      keywordsZh: ['精力', '规律', '健康', '掌控'],
      keywordsEn: ['energy', 'routine', 'health', 'control'],
    },
    {
      textZh: '早起只是把时间前移，总时长没变，困意来了下午一样低效！',
      textEn: 'Waking at 5 AM does not invent extra hours—it just schedules your brain crash for 2 PM!',
      keywordsZh: ['自律', '阳光', '状态', '清晰'],
      keywordsEn: ['discipline', 'sunlight', 'clarity', 'sleep'],
    },
    {
      textZh: '历史上有无数大作家艺术家都在深夜创作，早起未必等于高产！',
      textEn: 'Countless iconic artists wrote at midnight—hustle-culture sunrises do not equal genius!',
      keywordsZh: ['持续', '节奏', '长期', '效率'],
      keywordsEn: ['sustainable', 'rhythm', 'peak', 'focus'],
    },
    {
      textZh: '枭王终审：强迫夜猫子基因的人天天早起，是不是一种忽视科学的偏见？',
      textEn: 'Owl King Final Verdict: isn’t worshiping 5 AM just corporate bias against natural night chronotypes?',
      keywordsZh: ['习惯', '科学', '平衡', '生物钟'],
      keywordsEn: ['biology', 'science', 'balance', 'clock'],
    },
  ],
  cats_vs_dogs: [
    {
      textZh: '狗狗永远热烈欢迎你回家，猫咪高冷得像只是借住的房东！',
      textEn: 'Dogs greet you like a returning hero every day while cats act like judgmental landlords!',
      keywordsZh: ['独立', '陪伴', '边界', '治愈'],
      keywordsEn: ['independent', 'calm', 'space', 'healing'],
    },
    {
      textZh: '养狗能陪你户外跑步社交，养猫只会让你越来越宅！',
      textEn: 'Dogs get you outside moving and making friends while cats trap you on the couch!',
      keywordsZh: ['安静', '省心', '适合', '自由'],
      keywordsEn: ['quiet', 'easy', 'city', 'freedom'],
    },
    {
      textZh: '狗狗能听懂指令保护主人，猫连叫名字都不一定回头！',
      textEn: 'Dogs learn tricks and guard your home; cats hear their name and flick one ear in contempt!',
      keywordsZh: ['默契', '尊重', '呼噜', '温柔'],
      keywordsEn: ['bond', 'respect', 'purr', 'gentle'],
    },
    {
      textZh: '枭王终审：当你崩溃大哭需要安慰时，高冷的猫真比得上飞奔而来的狗吗？',
      textEn: 'Owl King Final Verdict: on your worst day alive, can an aloof cat truly beat a loyal dog?',
      keywordsZh: ['细腻', '安静', '依赖', '温暖'],
      keywordsEn: ['subtle', 'quiet', 'warmth', 'comfort'],
    },
  ],
  short_video: [
    {
      textZh: '15秒一条刷久了，连三页书和十分钟长视频都看不进去！',
      textEn: 'Endless 15-second clips fry our patience until even a ten-minute essay feels unbearable!',
      keywordsZh: ['学习', '密度', '精选', '入口'],
      keywordsEn: ['learn', 'density', 'curate', 'depth'],
    },
    {
      textZh: '无限下拉就是口袋里的老虎机，算法只管让你上瘾不管你成长！',
      textEn: 'Infinite scroll is a slot machine engineered to hijack dopamine, not expand your mind!',
      keywordsZh: ['自控', '工具', '筛选', '主动'],
      keywordsEn: ['control', 'tool', 'choice', 'habit'],
    },
    {
      textZh: '昨天刷了一小时短视频，你现在能复述出哪怕三条有价值的内容吗？',
      textEn: 'Be honest—can you even remember three useful things from the hour you scrolled yesterday?',
      keywordsZh: ['记忆', '技能', '实用', '启发'],
      keywordsEn: ['memory', 'skill', 'spark', 'useful'],
    },
    {
      textZh: '枭王终审：究竟是你在用短视频开阔眼界，还是算法在把你的注意力切碎卖钱？',
      textEn: 'Owl King Final Verdict: are you using short feeds to learn, or is the algorithm farming your focus?',
      keywordsZh: ['主动', '深度', '媒介', '平衡'],
      keywordsEn: ['focus', 'medium', 'balance', 'active'],
    },
  ],
  social_media_age_ban: [
    {
      textZh: '强制年龄核验意味着所有人都得上传身份证或刷脸，隐私直接裸奔！',
      textEn: 'Enforcing an under-16 ban forces every adult online to hand over government IDs—a privacy nightmare!',
      keywordsZh: ['隐私', '安全', '核验', '保护'],
      keywordsEn: ['privacy', 'device', 'safety', 'protect'],
    },
    {
      textZh: '一刀切封禁根本拦不住青少年用VPN，反而把他们赶到更隐蔽的角落！',
      textEn: 'Teens will bypass any blanket ban with a VPN in five minutes and land on shadier platforms!',
      keywordsZh: ['引导', '素养', '教育', '监管'],
      keywordsEn: ['vpn', 'literacy', 'guide', 'norm'],
    },
    {
      textZh: '问题明明在成瘾算法，不惩罚平台反而剥夺青少年的表达和社交权！',
      textEn: 'Predatory algorithms are the real villain—why punish teens instead of outlawing addictive feeds?',
      keywordsZh: ['算法', '平台', '立法', '健康'],
      keywordsEn: ['algorithm', 'design', 'law', 'mental'],
    },
    {
      textZh: '枭王终审：把孩子关在温室里直到16岁突然放进算法丛林，他们真能扛住吗？',
      textEn: 'Owl King Final Verdict: shield kids completely until 16, then drop them cold into social feeds—does that work?',
      keywordsZh: ['渐进', '教育', '家长', '准备'],
      keywordsEn: ['skills', 'parents', 'gradual', 'ready'],
    },
  ],
  gap_year: [
    {
      textZh: '简历空窗一年，HR初筛直接把你划掉，现实可不管你的诗和远方！',
      textEn: 'A one-year resume gap gets auto-filtered by recruiters who care about momentum, not soul-searching!',
      keywordsZh: ['作品', '成长', '校准', '能力'],
      keywordsEn: ['growth', 'skills', 'clarity', 'project'],
    },
    {
      textZh: '嘴上说去探索世界，最后十个人里八个都在家躺平刷手机！',
      textEn: 'Half the people preaching gap years end up doomscrolling on the couch instead of growing!',
      keywordsZh: ['自律', '目标', '计划', '项目'],
      keywordsEn: ['plan', 'goal', 'discipline', 'purpose'],
    },
    {
      textZh: '行业迭代这么快，脱节一年回来同事都升职了，你还得从头追！',
      textEn: 'Industries move fast—step out for a year and you return fighting for entry-level scraps!',
      keywordsZh: ['方向', '长远', '续航', '健康'],
      keywordsEn: ['direction', 'burnout', 'long-term', 'reset'],
    },
    {
      textZh: '枭王终审：如果存款只够撑半年、归来又降薪，你还敢把间隔年当解药吗？',
      textEn: 'Owl King Final Verdict: with tight savings and a tougher job market back home, is a gap year still worth it?',
      keywordsZh: ['预算', '代价', '勇气', '规划'],
      keywordsEn: ['budget', 'risk', 'courage', 'value'],
    },
  ],
  work_friend: [
    {
      textZh: '晋升名额只有一个，今天一起喝奶茶，明天评审会上照样互相防备！',
      textEn: 'There is only one promotion slot—today’s coffee buddy becomes tomorrow’s quiet rival!',
      keywordsZh: ['边界', '真诚', '跨部门', '信任'],
      keywordsEn: ['boundary', 'trust', 'genuine', 'respect'],
    },
    {
      textZh: '一离职群里就安静如鸡，证明所谓职场好友大多只是工位搭子！',
      textEn: 'The moment someone resigns, the group chat goes silent—most work friends are just proximity!',
      keywordsZh: ['筛选', '长久', '真心', '经历'],
      keywordsEn: ['filter', 'lasting', 'shared', 'real'],
    },
    {
      textZh: '把真实软肋讲给同事听，万一哪天传到老板耳朵里怎么收场？',
      textEn: 'Share one real vulnerability at work and watch it mysteriously surface during review season!',
      keywordsZh: ['分寸', '识人', '同频', '安全'],
      keywordsEn: ['discretion', 'aligned', 'safe', 'honest'],
    },
    {
      textZh: '枭王终审：利益冲突摆上桌面那一刻，职场友谊还能剩下几分纯粹？',
      textEn: 'Owl King Final Verdict: when real money and titles collide, how much of a work friendship actually survives?',
      keywordsZh: ['公平', '格局', '底线', '尊重'],
      keywordsEn: ['fair', 'character', 'respect', 'rare'],
    },
  ],
  rent_or_buy: [
    {
      textZh: '背三十年房贷，等于把自己绑死在一座城，连辞职换跑道都不敢！',
      textEn: 'A thirty-year mortgage handcuffs your career mobility and turns every layoff into a panic attack!',
      keywordsZh: ['归属', '稳定', '安全感', '家'],
      keywordsEn: ['stability', 'belonging', 'home', 'equity'],
    },
    {
      textZh: '租房随时可能被涨租或收回，搬家搬到怀疑人生，哪来的归属感？',
      textEn: 'Renting means living at a landlord’s mercy—one lease notice and your whole life is in cardboard boxes!',
      keywordsZh: ['自由', '现金流', '灵活', '通勤'],
      keywordsEn: ['mobility', 'cashflow', 'flex', 'invest'],
    },
    {
      textZh: '房价不再单边上涨，把全部积蓄押在水泥砖头上风险高得吓人！',
      textEn: 'Locking your entire net worth into one illiquid house beats diversification in no textbook!',
      keywordsZh: ['刚需', '长期', '生活', '算账'],
      keywordsEn: ['long-term', 'math', 'lifestyle', 'family'],
    },
    {
      textZh: '枭王终审：一边是现金流自由，一边是安稳扎根，你真算清过人生的账吗？',
      textEn: 'Owl King Final Verdict: liquid freedom versus permanent roots—which regret hurts worse ten years from now?',
      keywordsZh: ['阶段', '平衡', '理性', '选择'],
      keywordsEn: ['stage', 'balance', 'math', 'choice'],
    },
  ],
  spoilers: [
    {
      textZh: '人生只有一次初见惊喜，剧透直接把创作者埋了两小时的震撼偷走了！',
      textEn: 'You only get ONE first watch—spoilers mug the audience of the twist the director built for hours!',
      keywordsZh: ['细节', '重刷', '功底', '体验'],
      keywordsEn: ['craft', 'rewatch', 'detail', 'journey'],
    },
    {
      textZh: '如果一部作品知道结局就不好看，说明它本来就只剩廉价反转！',
      textEn: 'If a story collapses the second you know the ending, it was a magic trick, not great writing!',
      keywordsZh: ['悬疑', '推理', '初见', '惊喜'],
      keywordsEn: ['mystery', 'surprise', 'first', 'tension'],
    },
    {
      textZh: '连看个热播剧都要断网防剧透，这到底是在娱乐还是在搞情报战？',
      textEn: 'Dodging spoilers online turns relaxing entertainment into an exhausting stealth mission!',
      keywordsZh: ['尊重', '预警', '社交', '选择'],
      keywordsEn: ['respect', 'warn', 'choice', 'social'],
    },
    {
      textZh: '枭王终审：我们看泰坦尼克号早就知道船会沉，为什么照样哭得稀里哗啦？',
      textEn: 'Owl King Final Verdict: everyone knew the Titanic sinks before sitting down—so why do spoilers matter?',
      keywordsZh: ['情感', '过程', '悬念', '尊重'],
      keywordsEn: ['emotion', 'journey', 'consent', 'both'],
    },
  ],
  immortality: [
    {
      textZh: '正因为生命有终点，每个黄昏和相遇才值得珍惜，永生只会让人彻底麻木！',
      textEn: 'Scarcity gives every sunset its glow—stretch life to infinity and everything turns gray and dull!',
      keywordsZh: ['探索', '学习', '宇宙', '梦想'],
      keywordsEn: ['explore', 'learn', 'stars', 'passion'],
    },
    {
      textZh: '眼睁睁送走一代代爱人朋友，几百年后的孤独比死亡残酷一万倍！',
      textEn: 'Outliving everyone you ever love century after century turns immortality into a grief sentence!',
      keywordsZh: ['陪伴', '新生', '选择', '意义'],
      keywordsEn: ['love', 'choice', 'meaning', 'renew'],
    },
    {
      textZh: '如果权力与财富被永生者永远垄断，年轻人还拿什么改写世界？',
      textEn: 'If immortal billionaires never retire, wealth freezes forever and new generations get locked out!',
      keywordsZh: ['代际', '公平', '更新', '规则'],
      keywordsEn: ['fair', 'youth', 'change', 'cycle'],
    },
    {
      textZh: '枭王终审：没有截止日期的人生，人类真的还会拼尽全力去爱、去创造吗？',
      textEn: 'Owl King Final Verdict: strip away life’s final deadline—would humans ever build anything bold again?',
      keywordsZh: ['好奇', '热爱', '选择', '价值'],
      keywordsEn: ['curious', 'drive', 'choice', 'enough'],
    },
  ],
};

function buildFallbackRebuttal(params: {
  topicId: string;
  topicTitle: string;
  locale: 'zh-CN' | 'en-US';
  wave: number;
  isBossWave: boolean;
  recentUtterances: string[];
}) {
  const isEn = params.locale === 'en-US';
  const resolvedId =
    (params.topicId && TOPIC_FALLBACK_REBUTTALS[params.topicId]
      ? params.topicId
      : resolveOfficialTopicId(params.topicId || params.topicTitle)) ?? '';
  const pool = resolvedId ? TOPIC_FALLBACK_REBUTTALS[resolvedId] : undefined;

  const lastQuote = params.recentUtterances
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(-1)[0];
  const shortRef = lastQuote
    ? truncateAtWordBoundary(lastQuote, isEn ? 36 : 18)
    : undefined;

  if (pool && pool.length > 0) {
    const idx = params.isBossWave
      ? pool.length - 1
      : Math.max(0, (params.wave - 2) % Math.max(1, pool.length - 1));
    const item = pool[idx] ?? pool[0];
    return {
      wave: params.wave,
      speakerName: params.isBossWave
        ? isEn
          ? 'Owl King · Chief Debater'
          : '杠精枭王 · 终极主辩'
        : isEn
          ? `Wave ${params.wave} Counter-Argument`
          : `第 ${params.wave} 波 · 反方核心反驳`,
      rebuttalText: isEn ? item.textEn : item.textZh,
      counterKeywords: isEn ? item.keywordsEn : item.keywordsZh,
      playerQuoteRef: shortRef,
      isBossWave: params.isBossWave,
      source: 'fallback' as const,
    };
  }

  const topicLabel = params.topicTitle || (isEn ? 'this topic' : '这个议题');
  return {
    wave: params.wave,
    speakerName: params.isBossWave
      ? isEn
        ? 'Owl King · Final Challenge'
        : '杠精枭王 · 终极质询'
      : isEn
        ? `Wave ${params.wave} Opponent`
        : `第 ${params.wave} 波 · 反方质询`,
    rebuttalText: isEn
      ? `Your take on "${topicLabel}" sounds slick in theory, but where is the real-world proof?`
      : shortRef
        ? `你刚才提到「${shortRef}」，但这只是片面理想情况——现实中的反例你怎么解释？`
        : `关于「${topicLabel}」，你的观点只看到了好的一面，背后的代价和反例怎么解释？`,
    counterKeywords: isEn
      ? ['evidence', 'example', 'balance', 'reality']
      : ['证据', '案例', '本质', '长远'],
    playerQuoteRef: shortRef,
    isBossWave: params.isBossWave,
    source: 'fallback' as const,
  };
}

export async function POST(req: Request) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = WaveRebuttalRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'VALIDATION_FAILED' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const fallback = buildFallbackRebuttal(data);

  if (!hasConfiguredLlmProvider('creative') || data.recentUtterances.length === 0) {
    return NextResponse.json({ ok: true, data: fallback });
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit('llm', ip, { isByok: false });
  if (!rate.allowed) {
    return NextResponse.json({ ok: true, data: fallback });
  }

  const isEn = data.locale === 'en-US';
  const joinedPlayerSpeech = data.recentUtterances
    .map((u, idx) => `${idx + 1}. ${u.trim()}`)
    .join('\n')
    .slice(0, 900);

  const systemPrompt = isEn
    ? 'You are a witty, sharp debate opponent in the voice roguelite "VoxSpire". Read what the player just argued and return strict JSON: {"rebuttalText":"<=115 chars punchy counter-argument","counterKeywords":["word1","word2","word3"]}. Directly roast their claim with internet-savvy wit, and give 3-4 natural single words they can speak to break your shield.'
    : '你是语音辩论肉鸽游戏《言灵之树 · VoxSpire》里犀利又嘴欠的反方辩手。根据玩家刚刚这一波的原话，给出 1 句直击要害、带网感幽默的核心反驳（<=50字），并给出 3-4 个玩家下一波说出来就能破防的关键词（2-4字）。只返回严格 JSON：{"rebuttalText":"...","counterKeywords":["词1","词2","词3"]}';

  const userPrompt = isEn
    ? `Topic: ${data.topicTitle}\nWave: ${data.wave}${data.isBossWave ? ' (Final Boss Wave - Owl King)' : ''}\nPlayer just argued:\n${joinedPlayerSpeech}`
    : `辩题：${data.topicTitle}\n即将进入：第 ${data.wave} 波${data.isBossWave ? '（终极 Boss 杠精枭王决战）' : ''}\n玩家上一波刚说的内容：\n${joinedPlayerSpeech}`;

  const routed = await routeLlmJson(
    'creative',
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    LlmWaveRebuttalSchema,
    {
      timeoutMs: 3200,
      temperature: 0.72,
      maxTokens: 200,
    }
  );

  if (routed.ok) {
    const maxChars = isEn ? 120 : 52;
    const rebuttalText =
      routed.data.rebuttalText.trim().length >= 6
        ? truncateAtWordBoundary(routed.data.rebuttalText, maxChars)
        : fallback.rebuttalText;
    const keywords = routed.data.counterKeywords
      .map((k) => k.trim().slice(0, 14))
      .filter(Boolean)
      .slice(0, 4);

    return NextResponse.json({
      ok: true,
      data: {
        ...fallback,
        rebuttalText,
        counterKeywords:
          keywords.length > 0 ? keywords : fallback.counterKeywords,
        source: 'llm' as const,
      },
    });
  }

  return NextResponse.json({ ok: true, data: fallback });
}
