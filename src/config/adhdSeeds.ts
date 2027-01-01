export interface AdhdSeedWord {
  readonly id: string;
  readonly wordZh: string;
  readonly wordEn: string;
  readonly emoji: string;
  readonly domainZh: string;
  readonly domainEn: string;
  readonly starterHintZh: string;
}

/**
 * Curated bank of vivid, concrete, high-association seed words for ADHD Mode.
 * Each word spans everyday life, nature, tech, food, history, or quirky objects
 * so players immediately have multiple fun directions to drift outward.
 */
export const ADHD_SEED_WORDS: readonly AdhdSeedWord[] = [
  { id: 'iced_americano', wordZh: '冰美式', wordEn: 'Iced Americano', emoji: '☕', domainZh: '饮食', domainEn: 'Food', starterHintZh: '苦味 / 提神 / 熬夜 / 冰块' },
  { id: 'missing_sock', wordZh: '丢了一只的袜子', wordEn: 'Missing Sock', emoji: '🧦', domainZh: '日常', domainEn: 'Daily', starterHintZh: '洗衣机 / 失踪 / 黑洞 / 对称' },
  { id: 'orange_cat', wordZh: '橘猫', wordEn: 'Orange Cat', emoji: '🐱', domainZh: '动物', domainEn: 'Animal', starterHintZh: '贪吃 / 重力 / 老虎 / 古埃及' },
  { id: 'late_convenience_store', wordZh: '深夜便利店', wordEn: '2AM Convenience Store', emoji: '🏪', domainZh: '城市', domainEn: 'City', starterHintZh: '日光灯 / 关东煮 / 夜班 / 孤独' },
  { id: 'rush_hour_subway', wordZh: '晚高峰地铁', wordEn: 'Rush Hour Subway', emoji: '🚇', domainZh: '交通', domainEn: 'Transit', starterHintZh: '沙丁鱼 / 地底隧道 / 通勤 / 气压' },
  { id: 'leaky_umbrella', wordZh: '漏水的雨伞', wordEn: 'Leaky Umbrella', emoji: '☂️', domainZh: '日常', domainEn: 'Daily', starterHintZh: '暴雨 / 防护 / 破洞 / 蝴蝶效应' },
  { id: 'elevator_mirror', wordZh: '电梯里的镜子', wordEn: 'Elevator Mirror', emoji: '🪞', domainZh: '空间', domainEn: 'Space', starterHintZh: '焦虑 / 光学反射 / 密闭空间 / 魔镜' },
  { id: 'electronic_muyu', wordZh: '电子木鱼', wordEn: 'Digital Wooden Fish', emoji: '🪵', domainZh: '网络', domainEn: 'Internet', starterHintZh: '功德 / 赛博禅修 / 点击成瘾 / 多巴胺' },
  { id: 'dumplings', wordZh: '东北饺子', wordEn: 'Dumplings', emoji: '🥟', domainZh: '饮食', domainEn: 'Food', starterHintZh: '过年 / 包裹 / 宇航员太空餐 / 游牧' },
  { id: 'bubble_wrap', wordZh: '快递气泡膜', wordEn: 'Bubble Wrap', emoji: '🫧', domainZh: '日常', domainEn: 'Daily', starterHintZh: '解压 / 空气缓冲 / 物流 / 强迫症' },
  { id: 'qin_shihuang', wordZh: '秦始皇', wordEn: 'Emperor Qin', emoji: '👑', domainZh: '历史', domainEn: 'History', starterHintZh: '统一文字 / 长城 / 长生不老 / 水银' },
  { id: 'broken_alarm', wordZh: '响了五次的闹钟', wordEn: '5x Snooze Alarm', emoji: '⏰', domainZh: '时间', domainEn: 'Time', starterHintZh: '贪睡 / 工业革命 / 生物钟 / 相对论' },
  { id: 'spicy_hotpot', wordZh: '九宫格火锅', wordEn: 'Spicy Hotpot', emoji: '🍲', domainZh: '饮食', domainEn: 'Food', starterHintZh: '辣椒素 / 痛觉 / 码头船工 / 社交' },
  { id: 'vending_machine', wordZh: '自动贩卖机', wordEn: 'Vending Machine', emoji: '🧃', domainZh: '科技', domainEn: 'Tech', starterHintZh: '投币 / 无人零售 / 机器人 / 机械齿轮' },
  { id: 'streetlight_moth', wordZh: '路灯下的飞蛾', wordEn: 'Moth Under Streetlight', emoji: '🦋', domainZh: '自然', domainEn: 'Nature', starterHintZh: '趋光性 / 月亮导航 / 盲目 / 演算法陷阱' },
  { id: 'old_nokia', wordZh: '老式诺基亚', wordEn: 'Classic Nokia', emoji: '📱', domainZh: '科技', domainEn: 'Tech', starterHintZh: '砸核桃 / 贪吃蛇 / 耐用性 / 计划报废' },
  { id: 'mosquito_2am', wordZh: '凌晨两点的蚊子', wordEn: '2AM Mosquito', emoji: '🦟', domainZh: '动物', domainEn: 'Animal', starterHintZh: '嗡嗡声 / 声波频率 / 生态链 / 吸血鬼' },
  { id: 'half_banana', wordZh: '发黑的香蕉', wordEn: 'Overripe Banana', emoji: '🍌', domainZh: '饮食', domainEn: 'Food', starterHintZh: '乙烯气体 / 发酵 / 放射性钾 / 时间流逝' },
  { id: 'wooden_pencil', wordZh: '削断的铅笔', wordEn: 'Snapped Pencil', emoji: '✏️', domainZh: '学习', domainEn: 'Study', starterHintZh: '石墨 / 金刚石 / 碳元素 / 考试压力' },
  { id: 'laundry_chair', wordZh: '堆满衣服的椅子', wordEn: 'The Laundry Chair', emoji: '🪑', domainZh: '日常', domainEn: 'Daily', starterHintZh: '熵增定律 / 拖延症 / 量子叠加 / 家具进化' },
  { id: 'plastic_bag', wordZh: '风中飞舞的塑料袋', wordEn: 'Floating Plastic Bag', emoji: '🛍️', domainZh: '环境', domainEn: 'Ecology', starterHintZh: '空气动力学 / 微塑料 / 深海海沟 / 电影美学' },
  { id: 'rooftop_watertank', wordZh: '天台水箱', wordEn: 'Rooftop Water Tank', emoji: '🏙️', domainZh: '城市', domainEn: 'City', starterHintZh: '水压重力 / 港片镜头 / 城市供水 / 罗马高架渠' },
  { id: 'popcorn', wordZh: '电影院爆米花', wordEn: 'Cinema Popcorn', emoji: '🍿', domainZh: '影视', domainEn: 'Media', starterHintZh: '淀粉受热膨胀 / 商业模式 / 玉米传遍世界 / 工业农业' },
  { id: 'fridge_light', wordZh: '冰箱里的小灯', wordEn: 'Fridge Light', emoji: '🧊', domainZh: '物理', domainEn: 'Physics', starterHintZh: '关门后亮不亮 / 薛定谔的猫 / 制冷剂 / 冰河世纪' },
  { id: 'rubber_duck', wordZh: '浴室小黄鸭', wordEn: 'Rubber Duck', emoji: '🦆', domainZh: '趣味', domainEn: 'Fun', starterHintZh: '小黄鸭调试法 / 洋流漂流 / 浮力 / 塑料工业' },
  { id: 'karaoke_mic', wordZh: 'KTV 话筒', wordEn: 'Karaoke Mic', emoji: '🎤', domainZh: '娱乐', domainEn: 'Entertainment', starterHintZh: '混响回声 / 声带振动 / 社恐与社牛 / 原始篝火合唱' },
  { id: 'lego_brick', wordZh: '脚底踩到的乐高', wordEn: 'Stepping on a Lego', emoji: '🧱', domainZh: '趣味', domainEn: 'Fun', starterHintZh: '压强公式 / 神经痛觉 / 模块化设计 / 乐高积木帝国' },
  { id: 'paper_plane', wordZh: '纸飞机', wordEn: 'Paper Airplane', emoji: '✈️', domainZh: '童年', domainEn: 'Childhood', starterHintZh: '机翼升力 / 莱特兄弟 / 造纸术 / 课间教室' },
  { id: 'midnight_ramen', wordZh: '泡面里的蔬菜包', wordEn: 'Instant Noodle Veggies', emoji: '🍜', domainZh: '饮食', domainEn: 'Food', starterHintZh: '冻干技术 / 航天食品 / 脱水复活 / 三体浸泡' },
  { id: 'traffic_light', wordZh: '永远变红的红绿灯', wordEn: 'Endless Red Light', emoji: '🚦', domainZh: '交通', domainEn: 'Transit', starterHintZh: '墨菲定律 / 波长穿透力 / 城市调度算法 / 耐心极限' },
  { id: 'cactus', wordZh: '电脑旁的仙人掌', wordEn: 'Desk Cactus', emoji: '🌵', domainZh: '自然', domainEn: 'Nature', starterHintZh: '防辐射谣言 / 沙漠储水 / 针状叶进化 / 办公室养生' },
  { id: 'old_library', wordZh: '旧书的味道', wordEn: 'Smell of Old Books', emoji: '📚', domainZh: '文化', domainEn: 'Culture', starterHintZh: '木质素分解 / 香草醛 / 嗅觉记忆 / 亚历山大图书馆' },
  { id: 'dice', wordZh: '二十面骰子', wordEn: '20-Sided Die', emoji: '🎲', domainZh: '游戏', domainEn: 'Games', starterHintZh: '概率论 / 柏拉图立体 / 跑团命运 / 量子随机性' },
  { id: 'compass', wordZh: '指北针', wordEn: 'Compass', emoji: '🧭', domainZh: '地理', domainEn: 'Geography', starterHintZh: '地磁场 / 大航海时代 / 候鸟导航 / 太阳风暴' },
  { id: 'earbuds_knot', wordZh: '打结的有线耳机', wordEn: 'Tangled Earbuds', emoji: '🎧', domainZh: '日常', domainEn: 'Daily', starterHintZh: '纽结理论 / 拓扑数学 / DNA双螺旋 / 蓝牙无线化' },
  { id: 'cloud_shape', wordZh: '像狗的云', wordEn: 'Dog-Shaped Cloud', emoji: '☁️', domainZh: '自然', domainEn: 'Nature', starterHintZh: '空想性错视 / 大脑模式识别 / 水汽凝结 / 气候循环' },
];

export function pickRandomAdhdSeed(excludeId?: string | null): AdhdSeedWord {
  const pool = excludeId
    ? ADHD_SEED_WORDS.filter((s) => s.id !== excludeId)
    : ADHD_SEED_WORDS;
  const list = pool.length > 0 ? pool : ADHD_SEED_WORDS;
  return list[Math.floor(Math.random() * list.length)] ?? ADHD_SEED_WORDS[0];
}

export function getAdhdSeedById(id?: string | null): AdhdSeedWord | null {
  if (!id) return null;
  return ADHD_SEED_WORDS.find((s) => s.id === id) ?? null;
}
