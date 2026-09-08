/**
 * 游戏演示 — 本地元数据配置
 *
 * 由原「视觉演示」（ui_visual_demos 表 game 引擎）改造而来：
 * 剔除 4 个 3D 效果 + 2 个 CSS 动画后保留 15 个可玩的小游戏，再新增「打砖块」，共 16 款，
 * 后经「主题化改造 + 经典示例填充」扩至 23 款（补充扫雷 / 黑白棋 / 打地鼠 / 记忆翻牌），
 * 再经「GitHub 框架示例集成」扩至 43 款（从 8 框架 36 个调研项目中精选 20 款玩法重写实现），
 * 源码落盘 `src/games/`，列表页与详情页完全依靠本地配置 + 磁盘 .vue 渲染，不依赖后端。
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
  {
    id: 'minesweeper-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '扫雷',
    description:
      '经典扫雷：翻开无雷格、数字推理定位地雷，支持插旗标记、首击安全与一键展开，三档难度。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例填充',
    difficulty: '',
    sortOrder: 19,
  },
  {
    id: 'reversi-game',
    category: 'board',
    engine: 'game',
    library: 'showcase',
    title: '黑白棋',
    description:
      '经典 Reversi 黑白棋：夹住对方棋子即可翻转，支持双人对战与权重启发式 AI，比拼最大胜差。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例填充',
    difficulty: '',
    sortOrder: 20,
  },
  {
    id: 'whack-a-mole-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '打地鼠',
    description:
      '限时敲地鼠：普通 +1、金鼠 +5、炸弹 -3，连击加成随剩余时间加速，冲击最高分。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例填充',
    difficulty: '',
    sortOrder: 21,
  },
  {
    id: 'memory-match-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '记忆翻牌',
    description:
      '翻开卡牌配对消除：4×4 / 4×6 两档棋盘，比拼最少步数与用时，考验记忆力。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例填充',
    difficulty: '',
    sortOrder: 22,
  },
  // ─── GitHub 框架示例集成（20 款，从 8 框架 36 个调研项目中精选玩法重写） ───
  {
    id: 'catch-cat-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '围住神经猫',
    description:
      '六边形网格围堵小猫：点击放置障碍，BFS AI 寻路逃跑，用最少步数完全围住即获胜。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 23,
  },
  {
    id: 'crossy-road-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '过马路',
    description:
      '无尽过马路：躲避汽车、跳原木过河、避火车，格子化跳跃前进，冲击最远距离纪录。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 24,
  },
  {
    id: 'duck-hunt-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '打鸭子',
    description:
      '经典光枪射击画廊：点击射击飞行鸭子，3 发弹药自动换弹，回合递进难度递增。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 25,
  },
  {
    id: 'rhythm-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '节奏音游',
    description:
      '4 轨道下落式音游：D/F/J/K 按键判定 Perfect/Good/Miss，连击倍率加成，程序生成谱面。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 26,
  },
  {
    id: 'bounce-ball-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '弹跳球',
    description:
      '自动弹跳小球平台闯关：普通/易碎/移动/尖刺四种平台，收集金币，3 关挑战。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 27,
  },
  {
    id: 'super-mario-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '超级马里奥',
    description:
      '横版平台跳跃：顶砖块出金币、踩板栗仔和乌龟、可变跳跃高度，旗杆终点，共 2 关。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 28,
  },
  {
    id: 'zelda-adventure-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '塞尔达冒险',
    description:
      '俯视角动作冒险：4×4 房间探索、挥剑扇形攻击、史莱姆/蝙蝠/骷髅敌人、钥匙开门、Boss 房。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 29,
  },
  {
    id: 'commando-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '战场之狼',
    description:
      '俯视角纵向卷轴射击：全向移动+自动射击、手雷清屏、四种敌人、无尽波次生存。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 30,
  },
  {
    id: 'shootemup-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '弹幕射击',
    description:
      '竖版 Shmup：多种敌机弹幕模式（直线/扇形/环形）、火力 3 级散射、每 5 波三阶段 Boss 战。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 31,
  },
  {
    id: 'space-shooter-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '太空射击',
    description:
      '太空射击+资源管理：惯性飞行、氧气/燃料/星币三资源、小行星分裂、波次间升级商店。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 32,
  },
  {
    id: 'hex-strategy-game',
    category: 'board',
    engine: 'game',
    library: 'showcase',
    title: '六边形策略',
    description:
      '回合制六边形战棋：战士/弓手/法师三兵种，Dijkstra 移动范围，vs 启发式 AI 对战。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 33,
  },
  {
    id: 'tactics-game',
    category: 'board',
    engine: 'game',
    library: 'showcase',
    title: '回合制战棋',
    description:
      'Advance Wars 风格方格战棋：步兵/坦克/炮兵三兵种，6 种地形加成，资金生产单位，占领 HQ 获胜。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 34,
  },
  {
    id: 'mini-rpg-game',
    category: 'board',
    engine: 'game',
    library: 'showcase',
    title: '小队 RPG',
    description:
      '回合制 3 人小队 RPG 战斗：战士重击/法师火球 AOE/治疗师单体治疗，5 波递增敌人+Boss。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 35,
  },
  {
    id: 'tower-defense-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '塔防',
    description:
      '经典网格塔防：箭塔/炮塔/冰塔三种防御塔，S 形路径，10 波敌人（含 Boss），建造升级出售。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 36,
  },
  {
    id: 'idle-defense-game',
    category: 'casual',
    engine: 'game',
    library: 'showcase',
    title: '放置塔防',
    description:
      '放置经营+塔防混合：大砍刀/回旋斧/冲锋枪自动武器，肉铺被动收入，20 波僵尸+每 5 波 Boss。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 37,
  },
  {
    id: 'roguelike-dungeon-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '地牢探险',
    description:
      'Roguelike 程序化地牢：房间+走廊生成、Bresenham 视线战争迷雾、实时战斗、10 层 descending、permadeath。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 38,
  },
  {
    id: 'metroidvania-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '银河恶魔城',
    description:
      '横版探索平台动作：二段跳/冲刺能力解锁、能力门控、12 房间互联地图、深渊领主 Boss 战。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 39,
  },
  {
    id: 'maze-survival-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '迷宫生存',
    description:
      'DFS 随机迷宫生存：收集 3 把钥匙开出口、战争迷雾、幽灵敌人巡逻追击、120 秒限时。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 40,
  },
  {
    id: 'fps-raycast-game',
    category: 'action',
    engine: 'game',
    library: 'showcase',
    title: '射线 FPS',
    description:
      'Wolfenstein 风格 DDA 射线投射 3D FPS：精灵敌人+深度缓冲遮挡、僵尸/骷髅 AI、Pointer Lock 鼠标控制。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 41,
  },
  {
    id: 'gravity-orbit-game',
    category: 'puzzle',
    engine: 'game',
    library: 'showcase',
    title: '引力弹弓',
    description:
      '太空引力物理益智：拖拽发射探测器、天体引力弯曲轨迹、预测轨迹辅助瞄准、5 关递进（单行星→三体）。',
    tags: ['GitHub 示例'],
    group: 'GitHub 示例集成',
    difficulty: '',
    sortOrder: 42,
  },
]

export const localGamesMap = new Map(localGames.map((g) => [g.id, g]))

export function localGameFileName(id: string): string {
  return `${id}.vue`
}
