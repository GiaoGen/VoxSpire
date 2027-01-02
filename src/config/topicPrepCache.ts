import type { TopicPrepResponse } from '@/ai/schemas';
import { ALL_DEBATE_TOPICS } from '@/config/topics';

export interface TopicPrepCacheEntry {
  topicId: string;
  locale: 'en-US' | 'zh-CN';
  prep_variants: readonly [TopicPrepResponse, TopicPrepResponse, TopicPrepResponse];
}

type ArgTuple = readonly [text: string, keywords: readonly string[]];
type BossTuple = readonly [line: string, keywords: readonly string[]];

interface TopicBankSource {
  readonly args: readonly ArgTuple[];
  readonly bosses: readonly BossTuple[];
}

function buildThreeVariants(
  src: TopicBankSource
): readonly [TopicPrepResponse, TopicPrepResponse, TopicPrepResponse] {
  const makeVariant = (offset: number): TopicPrepResponse => {
    const args: TopicPrepResponse['arguments'] = [];
    for (let i = 0; i < 7; i++) {
      const item = src.args[(i + offset * 2) % src.args.length];
      args.push({
        text: item[0],
        counterKeywords: [...item[1]],
      });
    }
    const bossQuestions: TopicPrepResponse['bossQuestions'] = [];
    for (let i = 0; i < 3; i++) {
      const item = src.bosses[(i + offset) % src.bosses.length];
      bossQuestions.push({
        line: item[0],
        counterKeywords: [...item[1]],
      });
    }
    return { arguments: args, bossQuestions };
  };

  return [makeVariant(0), makeVariant(1), makeVariant(2)];
}

/**
 * 12 curated English official topics (matching getTopicsForLocale('en-US')).
 * Every argument <= 48 chars, every boss line <= 60 chars, 3-5 keywords <= 12 chars.
 */
const EN_SOURCES: Record<string, TopicBankSource> = {
  hot_dog_sandwich: {
    args: [
      ['One hinged bun is a taco, not a sandwich!', ['bun', 'taco', 'bread', 'split']],
      ['Nobody asks for a sandwich and means a dog!', ['language', 'usage', 'menu', 'common']],
      ['A sub roll is hinged too—so it counts!', ['sub', 'hoagie', 'hinged', 'same']],
      ['USDA literally calls it a sandwich!', ['usda', 'official', 'rule', 'define']],
      ['Wait, is a burrito a sandwich then too?', ['burrito', 'wrap', 'cube', 'limits']],
      ['Meat between bread equals sandwich, period!', ['meat', 'bread', 'filling', 'basic']],
      ['Ballpark culture keeps hot dogs separate!', ['culture', 'ballpark', 'grill', 'vibe']],
      ['Split a bun completely—does it transform?', ['split', 'tear', 'form', 'logic']],
      ['Dictionaries care about how humans speak!', ['dictionary', 'people', 'speak', 'real']],
    ],
    bosses: [
      ['If a hot dog is a sandwich, is cereal just cold soup?', ['cereal', 'soup', 'category', 'logic']],
      ['Order a sandwich at a deli—would you accept a hot dog?', ['deli', 'order', 'expect', 'usage']],
      ['What makes a sub a sandwich while a hot dog is not?', ['sub', 'bun', 'filling', 'rule']],
      ['Does one torn hinge turn a taco into a sandwich?', ['hinge', 'taco', 'bread', 'shape']],
    ],
  },
  pineapple_on_pizza: {
    args: [
      ['Hot wet fruit turns crispy crust soggy!', ['soggy', 'crust', 'roast', 'dry']],
      ['Sweet and salty ham is classic food science!', ['sweet', 'salty', 'ham', 'balance']],
      ['Centuries of Naples tradition say no fruit!', ['italy', 'tradition', 'tomato', 'fruit']],
      ['Tomato is already a sweet fruit on pizza!', ['tomato', 'fruit', 'acid', 'flavor']],
      ['Caramelized pineapple cuts through rich cheese!', ['cheese', 'rich', 'acid', 'cut']],
      ['If pineapple belongs, why not watermelon?', ['watermelon', 'acid', 'cook', 'pair']],
      ['Food evolves—gatekeeping ruins dinner!', ['evolve', 'fusion', 'taste', 'choice']],
      ['Warm pineapple smells like dessert on garlic!', ['garlic', 'savory', 'clash', 'aroma']],
      ['Hawaiian pizza sells millions for a reason!', ['popular', 'love', 'flavor', 'proof']],
    ],
    bosses: [
      ['If fruit belongs on pizza, why stop before bananas?', ['acid', 'caramel', 'pair', 'balance']],
      ['Why defend tradition when tomatoes came from the Americas?', ['tomato', 'history', 'evolve', 'fusion']],
      ['Would you actually eat it without ham to save it?', ['ham', 'jalapeno', 'cheese', 'flavor']],
      ['Is pizza hatred just internet peer pressure?', ['meme', 'taste', 'trend', 'honest']],
    ],
  },
  tipping_culture: {
    args: [
      ['Spinning an iPad for bottled water is wild!', ['ipad', 'screen', 'guilt', 'water']],
      ['Tipping lets bosses dodge paying real wages!', ['wage', 'employer', 'pay', 'fair']],
      ['Good tips motivate fast, warm table service!', ['service', 'warm', 'reward', 'effort']],
      ['Europe skips 20% tips and restaurants survive!', ['europe', 'price', 'menu', 'model']],
      ['Menu prices lie when 25% hides at checkout!', ['hidden', 'price', 'honest', 'bill']],
      ['Servers earn way more with tips than flat pay!', ['servers', 'income', 'earn', 'cash']],
      ['Why am I tipping before I even taste my food?', ['before', 'quality', 'counter', 'service']],
      ['Guilt-tripping customers is not hospitality!', ['guilt', 'pressure', 'choice', 'kind']],
      ['Rewarding great care feels human, not robotic!', ['human', 'thanks', 'care', 'extra']],
    ],
    bosses: [
      ['Why should diners subsidize payroll instead of owners?', ['payroll', 'owner', 'wage', 'price']],
      ['If tips vanish, will diners accept 25% higher menus?', ['menu', 'price', 'honest', 'total']],
      ['Where is the line between table service and self-checkout?', ['table', 'counter', 'effort', 'line']],
      ['Does tipping reward skill or just charm and bias?', ['bias', 'fair', 'skill', 'system']],
    ],
  },
  ai_replaces_creativity: {
    args: [
      ['AI remixes the past; humans live the pain!', ['lived', 'human', 'story', 'pain']],
      ['AI writes a hundred drafts before your coffee!', ['speed', 'draft', 'scale', 'fast']],
      ['Taste and curation matter more than raw output!', ['taste', 'choice', 'curate', 'vision']],
      ['Aren’t human brains just remixing memories too?', ['memory', 'remix', 'brain', 'learn']],
      ['Audiences care about meaning, not just pixels!', ['meaning', 'soul', 'trust', 'story']],
      ['Cameras didn’t kill painters; AI won’t either!', ['camera', 'tool', 'paint', 'new']],
      ['Cheap AI slop is already flooding every feed!', ['slop', 'noise', 'quality', 'human']],
      ['AI has zero stakes—no fear, no love, no risk!', ['stakes', 'risk', 'emotion', 'real']],
      ['Tools amplify artists; they don’t replace us!', ['tool', 'artist', 'vision', 'voice']],
    ],
    bosses: [
      ['When AI mimics tears flawlessly, what stays human?', ['choice', 'life', 'meaning', 'intent']],
      ['If viewers cannot tell AI from human, does it matter?', ['trust', 'story', 'authentic', 'care']],
      ['Is creativity making things, or deciding what matters?', ['decide', 'taste', 'vision', 'scarce']],
      ['Did synthesizers kill musicians or create new genres?', ['tool', 'genre', 'music', 'evolve']],
    ],
  },
  work_from_home: {
    args: [
      ['Two hours of commuting drains your whole soul!', ['commute', 'time', 'energy', 'save']],
      ['Remote work kills spontaneous hallway sparks!', ['hallway', 'spark', 'team', 'bond']],
      ['Deep focus at home beats noisy open offices!', ['focus', 'quiet', 'deep', 'output']],
      ['New hires get stranded without desk mentorship!', ['junior', 'mentor', 'learn', 'coach']],
      ['Living at work blurs rest into 24/7 burnout!', ['burnout', 'boundary', 'rest', 'home']],
      ['Async docs beat pointless status meetings!', ['async', 'docs', 'meeting', 'clear']],
      ['Offices exist mostly to justify pricey leases!', ['lease', 'control', 'trust', 'output']],
      ['Face-to-face builds trust faster than Slack!', ['trust', 'face', 'slack', 'bond']],
      ['Hybrid gives focus days plus team energy!', ['hybrid', 'balance', 'flex', 'best']],
    ],
    bosses: [
      ['How do you mentor juniors without sharing a room?', ['mentor', 'docs', 'pair', 'call']],
      ['If output stays high, why demand seats in cubicles?', ['output', 'trust', 'results', 'office']],
      ['Does home work free your time or colonize your couch?', ['boundary', 'commute', 'rest', 'control']],
      ['Can a remote culture survive a real company crisis?', ['culture', 'trust', 'async', 'team']],
    ],
  },
  four_day_workweek: {
    args: [
      ['Friday afternoons are fake work anyway!', ['friday', 'focus', 'waste', 'real']],
      ['Hospitals and cafes can’t just close on Friday!', ['shift', 'service', 'rotate', 'staff']],
      ['UK trials kept revenue steady with less burnout!', ['trial', 'burnout', 'output', 'proof']],
      ['Cramming 40 hours into 4 days wrecks parents!', ['hours', 'family', 'cram', 'energy']],
      ['Rested brains solve problems twice as fast!', ['rest', 'focus', 'quality', 'smart']],
      ['Competitors working 5 days will eat your lunch!', ['compete', 'client', 'speed', 'edge']],
      ['We invented weekends once—why stop at two days?', ['weekend', 'history', 'progress', 'life']],
      ['Fewer meetings easily buys back a whole day!', ['meeting', 'cut', 'async', 'time']],
      ['Output should measure value, not chair hours!', ['output', 'value', 'hours', 'results']],
    ],
    bosses: [
      ['How do nurses and baristas get a four-day week too?', ['shift', 'rotate', 'hire', 'fair']],
      ['If output stays equal, what were we doing on Fridays?', ['meeting', 'waste', 'focus', 'cut']],
      ['Will bosses pay 100% wages for 80% calendar time?', ['pay', 'value', 'profit', 'output']],
      ['Could a 3-day weekend actually boost local economies?', ['spend', 'travel', 'health', 'growth']],
    ],
  },
  early_bird_vs_night_owl: {
    args: [
      ['Midnight has zero emails and pure creative flow!', ['midnight', 'quiet', 'flow', 'focus']],
      ['Morning sun resets mood and beats brain fog!', ['sunlight', 'mood', 'health', 'fresh']],
      ['Society rigged the clock for 9 AM—not biology!', ['biology', 'clock', 'genes', 'fair']],
      ['Early risers finish big work before noon!', ['morning', 'finish', 'habit', 'lead']],
      ['Night owls crash when real-world errands start!', ['errands', 'world', 'tired', 'sync']],
      ['Total sleep quality beats what hour you wake!', ['sleep', 'quality', 'hours', 'rest']],
      ['Late-night brilliance often looks rough at 9 AM!', ['edit', 'clear', 'morning', 'check']],
      ['Waking at 5 AM just means crashing by 3 PM!', ['nap', 'crash', 'same', 'hours']],
      ['Match work to your own peak, not hustle memes!', ['peak', 'rhythm', 'personal', 'smart']],
    ],
    bosses: [
      ['Isn’t praising 5 AM just bias against night chronotypes?', ['biology', 'clock', 'bias', 'genes']],
      ['Does midnight flow survive an 8 AM dentist appointment?', ['schedule', 'flex', 'world', 'plan']],
      ['Is early rising discipline, or just bragging rights?', ['habit', 'sleep', 'output', 'real']],
      ['If both sleep 8 hours, why does the start time matter?', ['sun', 'focus', 'rhythm', 'same']],
    ],
  },
  cats_vs_dogs: {
    args: [
      ['Dogs greet you like a hero every single day!', ['loyal', 'joy', 'greet', 'love']],
      ['Cats respect boundaries and never beg at 6 AM!', ['space', 'calm', 'quiet', 'easy']],
      ['Walking a dog in freezing rain builds character!', ['walk', 'rain', 'active', 'outdoor']],
      ['Cats purr anxiety away without wrecking shoes!', ['purr', 'calm', 'gentle', 'heal']],
      ['Dogs are social magnets; cats judge your guests!', ['social', 'friend', 'shy', 'trust']],
      ['City apartments fit cats way better than dogs!', ['city', 'small', 'indoor', 'fit']],
      ['Cats earn your trust—it feels more real!', ['earn', 'respect', 'bond', 'mutual']],
      ['Dogs protect you and actually come when called!', ['protect', 'train', 'loyal', 'smart']],
      ['Zero 6 AM poop bags wins by a landslide!', ['litter', 'easy', 'sleep', 'clean']],
    ],
    bosses: [
      ['When life falls apart, can an aloof cat beat a dog?', ['quiet', 'warmth', 'purr', 'comfort']],
      ['Is dog love real loyalty or just snack dependency?', ['love', 'bond', 'snacks', 'heart']],
      ['Why pay rent to a tiny roommate who ignores you?', ['respect', 'space', 'cute', 'calm']],
      ['Which pet actually fits modern busy city life better?', ['city', 'time', 'care', 'fit']],
    ],
  },
  short_video: {
    args: [
      ['15-second clips fry our patience for real books!', ['books', 'deep', 'focus', 'patience']],
      ['Micro-lessons taught millions to cook and code!', ['learn', 'skill', 'access', 'fast']],
      ['Infinite scroll is a pocket slot machine!', ['scroll', 'dopamine', 'habit', 'trap']],
      ['Good editors pack whole essays into 60 seconds!', ['dense', 'craft', 'story', 'smart']],
      ['Can you even recall five clips you just saw?', ['memory', 'forget', 'blur', 'noise']],
      ['Every generation panicked over TV and radio too!', ['history', 'radio', 'panic', 'new']],
      ['Algorithms reward rage, not calm nuance!', ['rage', 'nuance', 'feed', 'click']],
      ['Short clips spark curiosity for deep dives!', ['spark', 'curious', 'deep', 'start']],
      ['It’s not the length—it’s the autoplay trap!', ['autoplay', 'design', 'control', 'limit']],
    ],
    bosses: [
      ['Name three short videos you watched yesterday—can you?', ['memory', 'learn', 'value', 'scroll']],
      ['If books were so sacred, why did people fear novels too?', ['history', 'medium', 'habit', 'change']],
      ['Can a 30-second clip ever teach real nuance?', ['spark', 'depth', 'start', 'limit']],
      ['Who wins when your attention is chopped into seconds?', ['ads', 'profit', 'focus', 'choice']],
    ],
  },
  social_media_age_ban: {
    args: [
      ['Teen anxiety spiked right with endless feeds!', ['mental', 'health', 'teens', 'data']],
      ['Age bans force everyone to upload gov IDs!', ['privacy', 'id', 'data', 'risk']],
      ['Teens will bypass any ban with a VPN in minutes!', ['vpn', 'bypass', 'real', 'limit']],
      ['We set age limits on driving for real safety!', ['safety', 'age', 'protect', 'law']],
      ['Marginalized teens find vital community online!', ['community', 'support', 'safe', 'voice']],
      ['Fix addictive feeds instead of banning kids!', ['algorithm', 'design', 'fix', 'root']],
      ['Kids need digital skills, not a cliff at 16!', ['teach', 'skills', 'guide', 'ready']],
      ['Sleep and grades tank when phones glow at 2 AM!', ['sleep', 'school', 'focus', 'health']],
      ['Parents can’t fight billion-dollar apps alone!', ['parents', 'power', 'law', 'help']],
    ],
    bosses: [
      ['How do you verify age without destroying online privacy?', ['privacy', 'device', 'id', 'safe']],
      ['If we ban until 16, who teaches teens to handle feeds?', ['school', 'parent', 'guide', 'skills']],
      ['Why punish teens instead of outlawing addictive feeds?', ['algorithm', 'design', 'company', 'law']],
      ['Did prohibition ever stop teenagers from finding a way?', ['enforce', 'culture', 'norm', 'delay']],
    ],
  },
  spoilers: {
    args: [
      ['You only get ONE first watch—spoilers steal it!', ['first', 'surprise', 'once', 'magic']],
      ['Studies show spoilers can boost enjoyment!', ['study', 'craft', 'enjoy', 'detail']],
      ['Knowing the twist reveals clever foreshadowing!', ['clues', 'craft', 'rewatch', 'detail']],
      ['Mysteries die fast when the killer is leaked!', ['mystery', 'twist', 'tension', 'ruin']],
      ['Great stories survive spoilers; weak ones fold!', ['great', 'writing', 'depth', 'craft']],
      ['Dodging spoilers online causes exhausting FOMO!', ['fomo', 'social', 'stress', 'talk']],
      ['Shared shock with friends is half the movie fun!', ['friends', 'gasp', 'cinema', 'fun']],
      ['We rewatch classics knowing every single line!', ['classic', 'rewatch', 'love', 'journey']],
      ['Consent matters—let people choose surprise!', ['choice', 'respect', 'warn', 'fair']],
    ],
    bosses: [
      ['If a movie fails once spoiled, was it ever truly great?', ['craft', 'writing', 'twist', 'both']],
      ['Why steal someone’s first gasp just to post first?', ['respect', 'first', 'magic', 'warn']],
      ['Do we watch Titanic wondering if the ship sinks?', ['journey', 'emotion', 'classic', 'craft']],
      ['How many days after release do spoilers become fair game?', ['time', 'respect', 'window', 'rule']],
    ],
  },
  immortality: {
    args: [
      ['Scarcity makes every sunset feel precious!', ['scarce', 'meaning', 'value', 'time']],
      ['Think of all the science and art to master!', ['learn', 'science', 'art', 'master']],
      ['Watching everyone you love grow old is brutal!', ['grief', 'love', 'loss', 'pain']],
      ['Forever turns urgency into endless delay!', ['urgent', 'delay', 'boring', 'drive']],
      ['Immortals would hoard wealth and freeze change!', ['wealth', 'power', 'youth', 'change']],
      ['A single lifetime is too short to see the stars!', ['space', 'stars', 'explore', 'dream']],
      ['Human memory would blur after three centuries!', ['memory', 'brain', 'forget', 'weight']],
      ['Who says you can’t choose when your story ends?', ['choice', 'exit', 'free', 'control']],
      ['Death makes room for fresh ideas and youth!', ['youth', 'new', 'cycle', 'renew']],
    ],
    bosses: [
      ['Without a deadline, would humans ever finish anything?', ['meaning', 'passion', 'curious', 'drive']],
      ['If only billionaires buy immortality, what happens next?', ['fair', 'wealth', 'divide', 'power']],
      ['Would love feel deeper or duller after 500 years?', ['love', 'memory', 'change', 'heart']],
      ['Is fearing death the same as actually wanting forever?', ['fear', 'enough', 'peace', 'choice']],
    ],
  },
};

/**
 * 12 curated Chinese official topics (matching getTopicsForLocale('zh-CN')).
 * Every argument <= 48 chars, every boss line <= 60 chars, 3-5 keywords <= 12 chars.
 */
const ZH_SOURCES: Record<string, TopicBankSource> = {
  sweet_vs_salty_tofu: {
    args: [
      ['糖水只会盖住豆香，咸卤虾皮才是灵魂！', ['豆香', '清甜', '原味', '口感']],
      ['早餐配油条吃咸豆花顶饱，甜的只能算甜品！', ['早餐', '治愈', '解腻', '百搭']],
      ['榨菜紫菜辣油层次丰富，甜豆花太单调！', ['纯粹', '顺滑', '桂花', '简洁']],
      ['冰镇甜豆花在夏天一口封神，咸的做不到！', ['清爽', '夏天', '暖胃', '季节']],
      ['豆花本来就是黄豆做的，配卤汁才顺理成章！', ['豆腐', '风味', '搭配', '习惯']],
      ['甜党从小吃到大，童年记忆根本没法替代！', ['童年', '记忆', '家乡', '习惯']],
      ['咸豆花卖相乱糟糟，甜豆花洁白又治愈！', ['颜值', '味道', '实在', '丰富']],
      ['甜咸之争其实是南北早点文化的碰撞！', ['地域', '文化', '包容', '特色']],
      ['加一勺红糖姜汁，暖身又解馋！', ['红糖', '姜汁', '温暖', '提鲜']],
    ],
    bosses: [
      ['如果百年后只能留一种豆花，凭什么留下你选的那碗？', ['经典', '纯粹', '传承', '记忆']],
      ['甜豆花当正餐能吃饱吗，咸豆花当下午茶不怪吗？', ['场景', '搭配', '定位', '习惯']],
      ['如果给咸豆花加勺糖、甜豆花加辣油，你能接受吗？', ['边界', '平衡', '风味', '尊重']],
      ['口味本无高低，你是不是只是在捍卫童年滤镜？', ['滤镜', '真实', '体验', '文化']],
    ],
  },
  pineapple_on_pizza: {
    args: [
      ['热烤水果把饼底泡软了，简直是披萨异端！', ['解腻', '焦糖', '饼底', '平衡']],
      ['酸甜菠萝配咸香火腿，经典咸甜碰撞！', ['酸甜', '咸香', '火腿', '层次']],
      ['意大利百年传统讲究麦香芝士，哪来的菠萝？', ['传统', '番茄', '创新', '融合']],
      ['番茄本来也是水果，凭啥歧视菠萝？', ['番茄', '水果', '酸度', '逻辑']],
      ['菠萝的果酸刚好解开厚重芝士的腻感！', ['芝士', '解腻', '果酸', '清爽']],
      ['菠萝都能上披萨，那西瓜榴莲也能放咯？', ['榴莲', '烤制', '水分', '搭配']],
      ['美食本来就在进化，墨守成规多无聊！', ['进化', '包容', '口味', '创意']],
      ['烤热的菠萝又酸又柴，和蒜香格格不入！', ['香甜', '多汁', '风味', '层次']],
      ['夏威夷披萨常年热销，群众用钱包投票！', ['销量', '喜欢', '市场', '证明']],
    ],
    bosses: [
      ['如果菠萝合法，那西瓜香蕉上披萨你怎么辩护？', ['酸度', '烤制', '搭配', '边界']],
      ['番茄也是后来传进意大利的，传统难道不能改？', ['历史', '进化', '融合', '创新']],
      ['如果拿掉火腿只留芝士和菠萝，你还点吗？', ['搭配', '解腻', '风味', '平衡']],
      ['讨厌菠萝披萨，是不是大家跟风玩梗而已？', ['玩梗', '真实', '口味', '选择']],
    ],
  },
  ai_replaces_creativity: {
    args: [
      ['AI一秒画百张图写剧本，效率早已碾压人类！', ['效率', '灵魂', '体验', '共鸣']],
      ['人类灵感不也是把看过的东西重组拼接？', ['经历', '动机', '原创', '突破']],
      ['观众只在乎好不好看，谁管背后是不是算法？', ['真实', '信任', '意义', '连接']],
      ['相机没杀死画家，AI只会催生新艺术形态！', ['工具', '相机', '赋能', '艺术']],
      ['AI没有痛觉和遗憾，写不出真正的生命重量！', ['生命', '情感', '故事', '真实']],
      ['生成变廉价后，品味和选择才是稀缺创造力！', ['选择', '品味', '稀缺', '审美']],
      ['廉价AI内容正在淹没信息流，反而凸显真人！', ['质量', '噪音', '真人', '价值']],
      ['商业插画和文案岗位已经实打实被替代了！', ['岗位', '商业', '上限', '核心']],
      ['工具放大创作者，但无法替你决定为何表达！', ['表达', '意图', '工具', '人']],
    ],
    bosses: [
      ['当AI能完美模仿人类泪水时，创造力还剩什么？', ['生命', '选择', '意图', '热爱']],
      ['如果观众完全分不出真假，作者是不是人类还重要吗？', ['信任', '真实', '连接', '意义']],
      ['创造力究竟是「生产作品」，还是「决定什么值得存在」？', ['选择', '审美', '定义', '稀缺']],
      ['合成器没消灭音乐人，AI凭什么就能终结创作者？', ['工具', '演进', '上限', '新形态']],
    ],
  },
  work_from_home: {
    args: [
      ['居家办公全靠自律，团队默契根本建不起来！', ['异步', '专注', '结果', '默契']],
      ['在家工作边界模糊，反而24小时待命更焦虑！', ['通勤', '边界', '时间', '自由']],
      ['新人远程没人带，五分钟的事要开半小时会！', ['文档', '透明', '流程', '带教']],
      ['每天省下两小时通勤，幸福感和产出双赢！', ['通勤', '精力', '产出', '幸福']],
      ['开放办公室噪音不断，家里才适合深度思考！', ['专注', '安静', '效率', '深度']],
      ['面对面聊天能撞出灵感，打字太干瘪了！', ['灵感', '沟通', '混合', '协作']],
      ['强制坐班很多时候只是管理者缺乏信任！', ['信任', '结果', '考核', '管理']],
      ['跨城招聘能找到顶尖人才，不必局限于一地！', ['人才', '成本', '全球', '灵活']],
      ['混合办公兼顾专注与协作，非黑即白才落后！', ['混合', '平衡', '灵活', '节奏']],
    ],
    bosses: [
      ['如果取消坐班后新人成长变慢，你拿什么方案补救？', ['文档', '结对', '导师', '流程']],
      ['产出一样高的情况下，凭什么要求人必须坐在工位上？', ['产出', '信任', '结果', '自由']],
      ['居家办公到底是解放了生活，还是让工作入侵了客厅？', ['边界', '自律', '通勤', '掌控']],
      ['遇到突发危机时，远程团队能像面对面一样快吗？', ['应急', '协作', '工具', '信任']],
    ],
  },
  early_bird_vs_night_owl: {
    args: [
      ['深夜万籁俱寂没消息打扰，灵感爆发远胜清晨！', ['专注', '深夜', '心流', '安静']],
      ['早起只是把时间前移，下午犯困照样低效！', ['精力', '午睡', '总量', '规律']],
      ['晒到早晨阳光能稳住情绪，熬夜伤身又焦虑！', ['阳光', '健康', '生物钟', '状态']],
      ['社会作息偏向朝九晚五，早起更容易抢占先机！', ['秩序', '主动', '节奏', '协作']],
      ['基因决定早晚型生物钟，强迫早起不科学！', ['基因', '科学', '生物钟', '尊重']],
      ['早起能在中午之前搞定最重要的事！', ['推进', '自律', '清晰', '完成']],
      ['熬夜写出来的“神作”，白天再看常常想删掉！', ['冷静', '复盘', '质量', '清醒']],
      ['决定效率的是睡眠质量和专注，不是几点起床！', ['睡眠', '质量', '专注', '核心']],
      ['顺应自己的黄金时段，比盲目卷5点起床聪明！', ['峰值', '节奏', '适合', '长期']],
    ],
    bosses: [
      ['强迫所有人都早起，是不是一种无视生物钟的偏见？', ['生物钟', '基因', '尊重', '平衡']],
      ['夜猫子灵感再强，撞上早上九点开会怎么办？', ['协作', '弹性', '平衡', '现实']],
      ['早起是真的更高效，还是更容易发朋友圈炫自律？', ['真实', '产出', '习惯', '结果']],
      ['如果都睡满八小时，起床时间真有高低贵贱吗？', ['阳光', '节奏', '状态', '平等']],
    ],
  },
  cats_vs_dogs: {
    args: [
      ['狗狗每天热烈欢迎你回家，猫像借住的房东！', ['忠诚', '独立', '边界', '陪伴']],
      ['养狗陪你户外跑步社交，养猫只会让你变宅！', ['安静', '省心', '适合', '户外']],
      ['狗狗听懂指令保护主人，猫叫名字都不回头！', ['默契', '尊重', '呼噜', '温柔']],
      ['猫咪不用凌晨冒雨遛弯，社畜福音！', ['省心', '上班', '城市', '轻松']],
      ['小户型公寓里，猫咪比大型犬舒适得多！', ['空间', '公寓', '城市', '合适']],
      ['赢得高冷猫咪的信任，成就感更细腻！', ['信任', '细腻', '尊重', '治愈']],
      ['狗狗的无条件热情，能瞬间融化坏心情！', ['热情', '治愈', '开心', '温暖']],
      ['猫的呼噜声像天然白噪音，超级解压！', ['呼噜', '解压', '安静', '陪伴']],
      ['养狗像多了个铁哥们，养猫像合租室友！', ['关系', '自由', '默契', '性格']],
    ],
    bosses: [
      ['真正崩溃需要情绪支撑时，高冷的猫真比得上狗吗？', ['安静', '呼噜', '温暖', '陪伴']],
      ['狗狗的粘人到底是深情，还是离不开你的零食？', ['真心', '陪伴', '信任', '互动']],
      ['忙碌的都市上班族，养狗会不会反而耽误它？', ['时间', '责任', '城市', '适合']],
      ['边界感和毫无保留的热情，你觉得哪种陪伴更长久？', ['长久', '舒服', '尊重', '性格']],
    ],
  },
  short_video: {
    args: [
      ['15秒一条刷久了，连三页书都看不进去！', ['专注', '深度', '阅读', '耐心']],
      ['短视频让普通人零门槛学做饭、修家电、看世界！', ['学习', '普惠', '眼界', '实用']],
      ['无限下拉像口袋里的老虎机，专门劫持多巴胺！', ['算法', '成瘾', '自控', '陷阱']],
      ['厉害的博主60秒能讲透一篇硬核论文！', ['密度', '提炼', '干货', '表达']],
      ['刷完一小时，你能复述出刚才看的三条吗？', ['记忆', '留存', '遗忘', '碎片']],
      ['当年电视、收音机刚出现时大家也说毁掉一代人！', ['历史', '媒介', '演变', '适应']],
      ['算法偏爱情绪对立，越极端越有流量！', ['情绪', '理性', '信息茧房', '辨别']],
      ['好短视频是好奇心的引子，会带你去深度检索！', ['兴趣', '入口', '延伸', '探索']],
      ['问题不在时长短，而在自动连播停不下来！', ['设计', '节制', '工具', '选择']],
    ],
    bosses: [
      ['闭眼想想，昨天刷的短视频你还记得哪三条？', ['记忆', '价值', '筛选', '留存']],
      ['当年小说和电视刚流行也被骂过，这次真不一样吗？', ['算法', '精准', '历史', '区别']],
      ['30秒真的能讲清楚一个复杂问题的两面吗？', ['入口', '深度', '局限', '思考']],
      ['是你在使用短视频，还是算法在驯化你的注意力？', ['主动', '控制', '工具', '选择']],
    ],
  },
  gap_year: {
    args: [
      ['简历空窗一年，HR初筛直接把你刷掉！', ['简历', '能力', '作品', '解释']],
      ['盲目内卷走错方向，停一年校准反而省十年！', ['方向', '校准', '成长', '清醒']],
      ['Gap Year 需要存款兜底，不是人人玩得起！', ['成本', '预算', '规划', '现实']],
      ['趁年轻体力和试错成本最低，不出发就没机会了！', ['年轻', '体验', '遗憾', '勇气']],
      ['很多人嘴上说间隔年，结果在家躺平打游戏！', ['自律', '目标', '计划', '执行']],
      ['跨界旅居和义工经历，能给人生打开全新视野！', ['视野', '经历', '故事', '突破']],
      ['行业迭代太快，脱节一年回来连工具都变了！', ['学习', '节奏', '回归', '适应']],
      ['长期高压已经快烧干了，不休息迟早崩溃！', ['健康', '恢复', '续航', '重要']],
      ['带着具体项目去间隔年，比漫无目的辞职稳得多！', ['项目', '目标', '平衡', '价值']],
    ],
    bosses: [
      ['面试官问你空窗一年干了啥，你怎么证明不是逃避？', ['成果', '成长', '清晰', '故事']],
      ['如果存款只够撑半年，你还会劝人勇敢间隔年吗？', ['预算', '规划', '现实', '副业']],
      ['真想调整方向，为什么一定要辞职脱产一年？', ['深度', '抽离', '环境', '精力']],
      ['人生是旷野还是轨道，你真敢承担脱轨的代价吗？', ['代价', '选择', '勇气', '负责']],
    ],
  },
  work_friend: {
    args: [
      ['晋升名额只有一个，今天称兄道弟明天就竞争！', ['利益', '边界', '真诚', '格局']],
      ['一起熬夜扛过项目上线，革命友谊最过硬！', ['共患难', '经历', '战友', '信任']],
      ['一离职就不再联系，说明只是工位搭子！', ['离职', '筛选', '真朋友', '长久']],
      ['成年人三分之一时间在公司，不在这里交去哪交？', ['时间', '同频', '机会', '现实']],
      ['职场聊天总要留三分余地，怎么可能掏心窝子？', ['分寸', '安全', '坦诚', '信任']],
      ['没有直接利益冲突的跨部门同事，反而超好交心！', ['跨部门', '边界', '纯粹', '同频']],
      ['工作节奏和三观合得来，天然就是高质量筛选！', ['三观', '同频', '筛选', '合拍']],
      ['把私人软肋告诉同事，迟早会在汇报里被背刺！', ['底线', '识人', '分寸', '保护']],
      ['朋友本来就是阶段性的，共事时真诚就够了！', ['真诚', '当下', '阶段', '珍惜']],
    ],
    bosses: [
      ['如果和职场好友同时竞聘一个总监位，友谊还能留吗？', ['边界', '公平', '尊重', '真诚']],
      ['离职三年后还愿意一起吃火锅的同事，你有几个？', ['筛选', '长久', '真心', '少数']],
      ['职场社交是带着面具演戏，还是筛选同频伙伴？', ['同频', '识人', '真诚', '边界']],
      ['如果注定大多只是搭子，我们还值得在职场投入真心吗？', ['值得', '温度', '分寸', '收获']],
    ],
  },
  rent_or_buy: {
    args: [
      ['背三十年房贷，等于把人生自由锁死在一座城！', ['自由', '流动', '压力', '选择']],
      ['租房随时可能被房东涨价赶人，毫无安全感！', ['安全感', '稳定', '归属', '家']],
      ['把首付拿去稳健理财，现金流比房子灵活多了！', ['现金流', '理财', '杠杆', '收益']],
      ['拥有自己的墙，想怎么装修养猫都不用看脸色！', ['装修', '归属', '生活', '掌控']],
      ['房价不再只涨不跌，高位接盘风险太大！', ['周期', '刚需', '风险', '理性']],
      ['成家和孩子上学，现实里还是离不开自有房产！', ['家庭', '教育', '现实', '稳定']],
      ['租房可以随时换到公司隔壁，每天多睡一小时！', ['通勤', '灵活', '换工作', '省时']],
      ['老了以后房东不愿租给老人，有房才踏实！', ['养老', '底气', '长远', '保障']],
      ['买不买房不该是信仰，该算清租售比和生活阶段！', ['算账', '阶段', '理性', '合适']],
    ],
    bosses: [
      ['如果房贷月供占掉收入一半，这算安全感还是枷锁？', ['量力', '比例', '自由', '压力']],
      ['一辈子租房的话，六十岁时被通知不续租怎么办？', ['养老', '存款', '制度', '规划']],
      ['你真正想要的是一套水泥房子，还是不被打扰的归属？', ['归属', '稳定', '生活', '本质']],
      ['在流动性自由和稳定扎根之间，你怎么权衡人生阶段？', ['阶段', '平衡', '选择', '理性']],
    ],
  },
  spoilers: {
    args: [
      ['人生只有一次初见惊喜，剧透直接把它偷走了！', ['初见', '惊喜', '悬念', '一次']],
      ['心理学实验显示，知道结局反而更会品细节！', ['细节', '伏笔', '品味', '研究']],
      ['推理片一被剧透凶手，整部电影当场报废！', ['推理', '反转', '悬疑', '毁掉']],
      ['好作品经得起剧透，全靠反转撑着的本来就弱！', ['经典', '功底', '重刷', '好故事']],
      ['为了防剧透不敢刷社交软件，焦虑感拉满！', ['社交', '焦虑', '同步', '压力']],
      ['知道结局后二刷，才能看懂导演埋下的草蛇灰线！', ['二刷', '伏笔', '导演', '细节']],
      ['和朋友在影院一起惊呼，是观影一半的快乐！', ['影院', '气氛', '共鸣', '惊喜']],
      ['看泰坦尼克号谁不知道船会沉，照样哭惨！', ['过程', '情感', '体验', '经典']],
      ['重点不是剧透好不好，而是要尊重别人选不选看！', ['尊重', '选择', '预警', '礼貌']],
    ],
    bosses: [
      ['如果一部神作被剧透就不好看了，它算真神作吗？', ['功底', '反转', '类型', '体验']],
      ['凭什么为了你先发朋友圈的爽感，剥夺别人的初见？', ['尊重', '预警', '礼貌', '初见']],
      ['我们重温经典时早就知道结局，为啥依然感动？', ['情感', '过程', '细节', '共鸣']],
      ['电影上映几天后，讨论剧情才不算恶意剧透？', ['时间', '预警', '分寸', '礼貌']],
    ],
  },
  immortality: {
    args: [
      ['正因为生命有限，每个日落和相遇才珍贵！', ['稀缺', '意义', '珍惜', '有限']],
      ['活一千年能学遍科学艺术，亲眼看人类迈向星海！', ['探索', '宇宙', '学习', '梦想']],
      ['眼睁睁送走一代代爱人朋友，孤独会压垮你！', ['孤独', '告别', '爱人', '痛苦']],
      ['没有截止日期，人类只会陷入无限拖延和麻木！', ['动力', '紧迫', '麻木', '热情']],
      ['永生者垄断财富和权力，年轻人再无出头之日！', ['代际', '公平', '权力', '更新']],
      ['一百年太短，刚活明白就老了太不甘心！', ['遗憾', '时间', '体验', '成长']],
      ['大脑记忆容量有限，活几百年早就忘了自己是谁！', ['记忆', '自我', '遗忘', '负担']],
      ['如果能自由选择何时谢幕，永生就不是诅咒！', ['选择', '自主', '退出', '掌控']],
      ['新陈代谢让文明不断刷新，死亡是给未来让路！', ['文明', '迭代', '新生', '循环']],
    ],
    bosses: [
      ['没有死亡倒计时，人类还会拼命去爱、去创造吗？', ['热爱', '好奇', '意义', '驱动']],
      ['如果只有顶级富豪买得起永生，世界会撕裂成什么样？', ['公平', '阶层', '伦理', '代价']],
      ['活过五百年后，爱情和新鲜感还剩下几分？', ['新鲜', '变化', '记忆', '感受']],
      ['你真正渴望的是永远不死，还是不想留遗憾？', ['遗憾', '质量', '长度', '选择']],
    ],
  },
};

export const TOPIC_PREP_CACHE_EN: Readonly<
  Record<string, readonly [TopicPrepResponse, TopicPrepResponse, TopicPrepResponse]>
> = Object.fromEntries(
  Object.entries(EN_SOURCES).map(([id, src]) => [id, buildThreeVariants(src)])
);

export const TOPIC_PREP_CACHE_ZH: Readonly<
  Record<string, readonly [TopicPrepResponse, TopicPrepResponse, TopicPrepResponse]>
> = Object.fromEntries(
  Object.entries(ZH_SOURCES).map(([id, src]) => [id, buildThreeVariants(src)])
);

const TITLE_TO_ID = new Map<string, string>();
for (const topic of ALL_DEBATE_TOPICS) {
  TITLE_TO_ID.set(topic.id.toLowerCase(), topic.id);
  TITLE_TO_ID.set(topic.titleEn.trim().toLowerCase(), topic.id);
  TITLE_TO_ID.set(topic.titleZh.trim().toLowerCase(), topic.id);
}

/**
 * Resolves a topic string (official ID, English title, or Chinese title)
 * to its canonical official topic ID, or null for custom user topics.
 */
export function resolveOfficialTopicId(topicInput: string): string | null {
  const key = topicInput.trim().toLowerCase();
  if (!key) return null;
  return TITLE_TO_ID.get(key) ?? null;
}

/**
 * Returns a pre-baked topic-prep variant ($0 / 0ms, zero LLM calls) when the
 * requested topic matches one of the 12 EN or 12 ZH curated official topics.
 * Returns null for custom topics or non-matching locale scopes.
 */
export function getPrebakedTopicPrep(
  topicInput: string,
  language: 'zh-CN' | 'en-US',
  variantIndex?: number
): { topicId: string; variantIndex: number; data: TopicPrepResponse } | null {
  const topicId = resolveOfficialTopicId(topicInput);
  if (!topicId) return null;

  const bank =
    language === 'zh-CN' ? TOPIC_PREP_CACHE_ZH : TOPIC_PREP_CACHE_EN;
  const variants = bank[topicId];
  if (!variants) return null;

  const idx =
    typeof variantIndex === 'number' && Number.isFinite(variantIndex)
      ? Math.abs(Math.floor(variantIndex)) % variants.length
      : Math.floor(Math.random() * variants.length);

  const chosen = variants[idx];
  return {
    topicId,
    variantIndex: idx,
    data: {
      arguments: chosen.arguments.map((a) => ({
        text: a.text,
        counterKeywords: [...a.counterKeywords],
      })),
      bossQuestions: chosen.bossQuestions.map((b) => ({
        line: b.line,
        counterKeywords: [...b.counterKeywords],
      })),
    },
  };
}

export const TOPIC_PREP_CACHE_CONTROL =
  'public, s-maxage=86400, stale-while-revalidate=604800';
