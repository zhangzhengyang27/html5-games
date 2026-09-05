/**
 * 游戏演示 — 本地元数据配置
 *
 * 由原「视觉演示」（ui_visual_demos 表 game 引擎）改造而来：
 * 剔除 4 个 3D 效果 + 2 个 CSS 动画后保留 15 个可玩的小游戏，再新增「打砖块」，共 16 款，
 * 源码落盘 `src/views/games/`，列表页与详情页完全依靠本地配置 + 磁盘 .vue 渲染，不依赖后端。
 */

/** 游戏类型：益智 / 棋牌 / 动作 / 休闲 */
export type GameCategory = 'puzzle' | 'board' | 'action' | 'casual'

export interface LocalGame {
  id: string
  /** 游戏类型（侧边栏分类维度） */
  category: GameCategory
  /** 固定为 game，供详情页 VisualDemo 类型消费 */
  engine: string
  /** 固定为 showcase，供详情页 VisualDemo 类型消费 */
  library: string
  title: string
  description: string
  tags: string[]
  /** 来源分组：核心精选 / Canvas Test 整理 / 专题灵感 */
  group: string
  difficulty: string
  sortOrder: number
}

export interface GameCategoryMeta {
  id: GameCategory
  name: string
  icon: string
  /** 分类主题色（用于卡片 hover 边框/标题，CSS 颜色字符串） */
  color: string
  description: string
}

/** 游戏类型元数据（顺序即侧边栏展示顺序） */
export const localGameCategories: GameCategoryMeta[] = [
  {
    id: 'puzzle',
    name: '益智',
    icon: 'ms:extension',
    color: '#8b5cf6',
    description: '考验脑力与策略的棋盘、拼图与合并玩法。',
  },
  {
    id: 'board',
    name: '棋牌',
    icon: 'ms:grid_on',
    color: '#f59e0b',
    description: '经典对弈棋类，支持双人对战。',
  },
  {
    id: 'action',
    name: '动作',
    icon: 'ms:sports_esports',
    color: '#f43f5e',
    description: '需要操作与反应速度的射击、跑酷与闯关玩法。',
  },
  {
    id: 'casual',
    name: '休闲',
    // 注意：不可用 ms:catching_pokemon —— 该连字在 material-symbols@0.45.8 字体中缺失，
    // 会以字面文本渲染并撑破侧栏（已实测），此处选用语义相近的 toys
    icon: 'ms:toys',
    color: '#14b8a6',
    description: '轻松上手、随时来一局的经典街机小游戏。',
  },
]

export const localGameCategoryMap = new Map(localGameCategories.map((c) => [c.id, c]))

export const localGames: LocalGame[] = [
  {
    id: 'connect-pipe-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '接水管',
    description: '旋转管道把水泵与终点连通，水流实时检测，连通即过关进入下一关。',
    tags: ['Canvas Test 整理'],
    group: 'Canvas Test 整理',
    difficulty: '',
    sortOrder: 0,
  },
  {
    id: 'flappy-people-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: 'Flappy People',
    description: '点击起跳、穿越管道缝隙的经典 Flappy，含最高分记录与音效。',
    tags: ['Canvas Test 整理'],
    group: 'Canvas Test 整理',
    difficulty: '',
    sortOrder: 1,
  },
  {
    id: 'gobang',
    category: 'board',
    engine: 'game',
    library: 'showcase',
    title: '五子棋',
    description: 'Canvas 五子棋，支持双人对弈与人机对战（内置攻防启发式 AI），含悔棋与胜负记录。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 2,
  },
  {
    id: 'plane-shooter-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '飞机大战',
    description: '纵版飞机大战：方向键移动、Z/C 转向，拾取火力/加速/无敌/炸弹道具，波次生存。',
    tags: ['Canvas Test 整理'],
    group: 'Canvas Test 整理',
    difficulty: '',
    sortOrder: 3,
  },
  {
    id: 'racer-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '极速飞车',
    description: '伪 3D 街机赛车：60 秒限时距离挑战，加速过弯，冲击最远距离纪录。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 4,
  },
  {
    id: 'running-man-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '无尽跑酷',
    description: '横版无尽跑酷：跳跃跨越平台、收集金币，含生命、距离与最高分记录。',
    tags: ['Canvas Test 整理'],
    group: 'Canvas Test 整理',
    difficulty: '',
    sortOrder: 5,
  },
  {
    id: 'shot-ball-physics',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '泡泡风暴',
    description: '物理弹球点击爆破：连击加成、金色奖励球，误点红色炸弹扣分，堆到危险线丢命。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 6,
  },
  {
    id: 'snake',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '贪吃蛇',
    description: '经典贪吃蛇：越吃越快，含限时金果、等级与最高分记录。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 7,
  },
  {
    id: 'snooker-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '花式桌球',
    description: '拖拽瞄准击球的物理桌球：清空全部彩球即获胜，比拼最少杆数。',
    tags: ['Canvas Test 整理'],
    group: 'Canvas Test 整理',
    difficulty: '',
    sortOrder: 8,
  },
  {
    id: 'special-2048-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '2048',
    description: '经典 2048：滑动合并数字，支持 3×3 到 6×6 棋盘，含最高分记录与音效。',
    tags: ['专题灵感'],
    group: '专题灵感',
    difficulty: '',
    sortOrder: 9,
  },
  {
    id: 'special-look-def-color',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '看你有多色',
    description:
      '找出颜色不同的色块：关卡越高网格越大、色差越小，含倒计时、生命、连击与最高分记录。',
    tags: ['专题灵感'],
    group: '专题灵感',
    difficulty: '',
    sortOrder: 10,
  },
  {
    id: 'special-man-down100',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '是男人就下 100 层',
    description: '纵向平台生存：不断下落踩平台，避开尖刺与碎裂块，比拼下到的层数。',
    tags: ['专题灵感'],
    group: '专题灵感',
    difficulty: '',
    sortOrder: 11,
  },
  {
    id: 'special-tank-battle',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '坦克大战',
    description: '经典 Battle City 坦克战：方向键移动、空格开火，波次消灭敌方坦克，含砖墙与钢墙。',
    tags: ['专题灵感'],
    group: '专题灵感',
    difficulty: '',
    sortOrder: 12,
  },
  {
    id: 'tetris-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '俄罗斯方块',
    description: '带得分、等级、计时与下一个方块提示的经典俄罗斯方块玩法。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 13,
  },
  {
    id: 'video-puzzle',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '视频拼图',
    description: '把动画视频切成碎片，拖拽吸附归位完成拼图，比拼步数与用时。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 14,
  },
  {
    id: 'breakout-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '打砖块',
    description: '经典 Breakout：反弹小球击碎砖块，含计分、生命、5 关与最高分记录。',
    tags: ['核心精选'],
    group: '核心精选',
    difficulty: '',
    sortOrder: 15,
  },
  {
    id: 'pixi-fireworks',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '粒子烟花',
    description:
      'PixiJS 粒子系统演示：点击舞台发射烟花，升空炸开成带重力与淡出的粒子，借鉴开源粒子烟花实现。',
    tags: ['PixiJS', '粒子'],
    group: 'PixiJS 精选',
    difficulty: '',
    sortOrder: 16,
  },
  {
    id: 'pixi-pong',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '弹球对战',
    description: 'PixiJS 版 Pong：鼠标 / ↑↓ 控制左挡板，对战带追踪延迟的 AI，先得 7 分获胜。',
    tags: ['PixiJS', '街机'],
    group: 'PixiJS 精选',
    difficulty: '',
    sortOrder: 17,
  },
  {
    id: 'pixi-invaders',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '太空侵略者',
    description:
      'PixiJS 版 Space Invaders：移动发射消灭成群外星人，外星人推进加速并随机还击，波浪式进阶。',
    tags: ['PixiJS', '射击'],
    group: 'PixiJS 精选',
    difficulty: '',
    sortOrder: 18,
  },
]

export const localGamesMap = new Map(localGames.map((g) => [g.id, g]))

export function localGameFileName(id: string): string {
  return `${id}.vue`
}
