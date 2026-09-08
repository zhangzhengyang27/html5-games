# H5 游戏框架高质量项目示例集

> 调研时点：2026-09-09 | 数据来源：GitHub REST API v3 实时核证 + 各框架 awesome 列表 / 官网 showcase 交叉验证
> 覆盖框架：Phaser / PixiJS / Kaplay / MelonJS / Excalibur / Three.js / Babylon.js / PlayCanvas
> 项目总数：36 个（8 框架 × 3-5 个/框架）

---

## 一、执行摘要

本文档为 H5 游戏框架调研报告的配套补充材料，为调研覆盖的 8 个开源框架各精选 3-5 个高质量 GitHub 游戏项目，作为框架能力佐证和后续开发参考。

### 核心发现

1. **生态繁荣度差异极大**：Three.js（115k stars 引擎）和 Phaser（40k stars）的游戏生态最成熟，高 stars 完整可玩项目丰富；MelonJS、Excalibur、PlayCanvas 因社区规模或商业模式（SaaS 编辑器）限制，GitHub 上开源游戏项目稀少，低 stars 项目居多，已在各框架章节明确标注生态现状。

2. **2D 框架游戏类型分布**：Phaser 以平台跳跃、策略模拟、MMORPG 为主；PixiJS 因纯渲染库定位，多人在线竞技（大逃杀/IO 射击）和音游项目最突出；Kaplay 以 Game Jam 快速原型和经典游戏复刻为主。

3. **3D 框架游戏类型分布**：Three.js 游戏多样性最高，从体素沙盒到坦克装甲模拟、云架构塔防均有覆盖；Babylon.js 项目完成度较高但数量有限；PlayCanvas 因编辑器优先模式，绝大多数游戏托管于 playcanvas.com 平台而非 GitHub。

4. **在线 Demo 覆盖率**：36 个项目中 24 个有可访问的在线 Demo（67%），其中 GitHub Pages 托管占比最高。无 Demo 的项目多为需后端部署的多人游戏或已停止维护的老项目。

### 项目数量与质量总览

| 框架 | 项目数 | Stars 范围 | 有在线 Demo | 生态成熟度 |
|---|---|---|---|---|
| **Phaser** | 5 | 336 – 5,110 | 3/5 | ⭐⭐⭐⭐⭐ |
| **PixiJS** | 5 | 405 – 1,246 | 5/5 | ⭐⭐⭐⭐⭐ |
| **Kaplay** | 4 | 53 – 308 | 1/4 | ⭐⭐⭐ |
| **MelonJS** | 5 | 7 – 1,622 | 4/5 | ⭐⭐ |
| **Excalibur** | 4 | 7 – 16 | 4/4 | ⭐⭐ |
| **Three.js** | 5 | 330 – 6,402 | 5/5 | ⭐⭐⭐⭐⭐ |
| **Babylon.js** | 5 | 22 – 116 | 1/5 | ⭐⭐⭐ |
| **PlayCanvas** | 3 | 0 – 75 | 2/3 | ⭐ |

---

## 二、Phaser

**生态特点**：Phaser 游戏生态以平台跳跃、俯视角射击和策略模拟为主，社区活跃历史悠久，完整可玩项目丰富，多数项目基于 Phaser 3（Phaser 4 于 2026-04 发布，迁移尚在进行中）。

### OpenSC2K

- **GitHub**: https://github.com/nicholas-ochoa/OpenSC2K
- **Stars**: 5,110（查询时点 2026-09-09）
- **简介**: 经典城市建造游戏《SimCity 2000》的开源重制版，等距视角城市模拟
- **技术亮点**: 利用 Phaser 的等距 Tilemap 渲染、场景管理、精灵动画系统、输入交互处理，实现了完整的城市建造、道路铺设、区域划分和模拟循环
- **在线 Demo**: 无（需本地运行）
- **许可证**: GPL-3.0
- **最近更新**: 2020-01-27

### AncientBeast

- **GitHub**: https://github.com/FreezingMoon/AncientBeast
- **Stars**: 1,873（查询时点 2026-09-09）
- **简介**: 回合制策略对战游戏（eSport 向），玩家召唤生物在六边形战场上进行 1v1 / 2v2 对战
- **技术亮点**: Phaser 六边形网格渲染、单位精灵动画与技能特效、回合制状态机、UI 覆盖层（HUD / 卡组 / 升级面板）、热座多人模式
- **在线 Demo**: https://ancientbeast.com
- **许可证**: AGPL-3.0
- **最近更新**: 2026-08-11

### Catch The Cat

- **GitHub**: https://github.com/ganlvtech/phaser-catch-the-cat
- **Stars**: 755（查询时点 2026-09-09）
- **简介**: 经典益智游戏"围住神经猫"的 Phaser 3 实现，玩家在六边形网格上放置障碍围堵小猫
- **技术亮点**: Phaser 六边形网格交互、BFS 寻路算法（AI 猫的逃跑逻辑）、精灵动画与状态切换、简洁的场景与 UI 管理
- **在线 Demo**: https://ganlvtech.github.io/phaser-catch-the-cat/
- **许可证**: MIT
- **最近更新**: 2022-12-25

### Reldens

- **GitHub**: https://github.com/damian-pastorini/reldens
- **Stars**: 580（查询时点 2026-09-09）
- **简介**: 开源 MMORPG 平台，支持多人在线角色扮演，包含完整的 NPC 对话、战斗、背包、技能和地图系统
- **技术亮点**: Phaser 多人同步架构、Tilemap 大地图与场景切换、Arcade 物理碰撞、NPC AI 与对话树、背包/装备/技能系统、客户端-服务器通信层
- **在线 Demo**: https://demo.reldens.com/
- **许可证**: MIT
- **最近更新**: 2026-09-06

### PokeMMO

- **GitHub**: https://github.com/aaron5670/PokeMMO-Online-Realtime-Multiplayer-Game
- **Stars**: 336（查询时点 2026-09-09）
- **简介**: 实时多人在线宝可梦 MMO 游戏，支持玩家在地图中自由移动、遭遇野生宝可梦、与其他玩家互动
- **技术亮点**: Phaser 3 俯视角 Tilemap 渲染、角色移动与碰撞、实时多人同步（Colyseus.io 后端）、宝可梦战斗系统、Webpack + TypeScript 工程化
- **在线 Demo**: 无
- **许可证**: WTFPL
- **最近更新**: 2026-03-22

---

## 三、PixiJS

**生态特点**：PixiJS 作为纯 2D 渲染库，游戏项目通常配合 Matter.js 物理、Howler.js 音频、Colyseus / Socket.io 多人通信等库使用，生态中以多人在线竞技和音游类项目最为突出。

### Bemuse

- **GitHub**: https://github.com/bemusic/bemuse
- **Stars**: 1,246（查询时点 2026-09-09）
- **简介**: Web 端在线节奏音游（类似 Beatmania / IIDX），支持下落式音符判定、谱面编辑和在线排行
- **技术亮点**: PixiJS 高性能音符渲染与滚动、WebAudio 音频解码与精确同步、自定义着色器实现视觉特效、React + Redux 管理 UI 状态、粒子系统
- **在线 Demo**: https://bemuse.ninja/
- **许可证**: AGPL-3.0
- **最近更新**: 2026-08-28

### DuckHunt-JS

- **GitHub**: https://github.com/MattSurabian/DuckHunt-JS
- **Stars**: 632（查询时点 2026-09-09）
- **简介**: 经典 NES 光枪游戏《Duck Hunt》的 HTML5 移植版，支持鼠标/触屏瞄准射击
- **技术亮点**: PixiJS 精灵动画（鸭子飞行/被击中）、碰撞检测（瞄准点与鸭子包围盒）、场景状态管理（菜单/游戏/结算）、WebAudio 音效、Canvas 回退渲染
- **在线 Demo**: https://duckhuntjs.com
- **许可证**: MIT
- **最近更新**: 2026-06-30

### Suroi

- **GitHub**: https://github.com/HasangerGames/suroi
- **Stars**: 500（查询时点 2026-09-09）
- **简介**: 开源 2D 大逃杀游戏（受 surviv.io 启发），俯视角多人对战，支持武器拾取、物资搜刮和缩圈机制
- **技术亮点**: PixiJS 俯视角场景与摄像机跟随、大量实体的高效渲染（对象池）、多人实时同步（自定义 WebSocket 协议）、武器/装备/物资系统、地图生成与毒圈机制
- **在线 Demo**: https://suroi.io
- **许可证**: GPL-3.0
- **最近更新**: 2026-08-12

### TOSIOS (The Open-Source IO Shooter)

- **GitHub**: https://github.com/halftheopposite/TOSIOS
- **Stars**: 445（查询时点 2026-09-09）
- **简介**: 开源浏览器多人 IO 射击游戏，玩家在竞技场中对战，支持角色自定义和排行榜
- **技术亮点**: PixiJS 竞技场渲染与粒子特效、Colyseus 多人房间同步、客户端预测与服务器权威架构、武器系统与伤害判定、角色外观自定义、Monorepo 工程结构
- **在线 Demo**: https://tosios.online
- **许可证**: MIT
- **最近更新**: 2026-04-02

### Rotten-Soup

- **GitHub**: https://github.com/Larkenx/Rotten-Soup
- **Stars**: 405（查询时点 2026-09-09）
- **简介**: Roguelike 地牢探险游戏，程序化生成地牢，包含战斗、背包、技能和角色成长系统
- **技术亮点**: PixiJS Tilemap 渲染与地牢迷雾（Fog of War）、程序化地牢生成算法、Vue + Vuetify 构建 UI 面板（背包/技能/日志）、rot.js 提供 Roguelike 工具函数、Tiled 地图编辑器集成
- **在线 Demo**: https://rotten-soup.larkenx.me
- **许可证**: GPL-3.0
- **最近更新**: 2026-07-01

---

## 四、Kaplay（原 Kaboom.js）

**生态特点**：Kaplay 生态以快速原型和 Game Jam 作品为主，项目体量普遍较轻但玩法完整。2024 年从 Kaboom 更名为 Kaplay 后，大量老项目仍标注 kaboom 关键词，搜索时需同时覆盖两个名称。

### Mario (Kaboom.js)

- **GitHub**: https://github.com/kubowania/mario
- **Stars**: 308（查询时点 2026-09-09）
- **简介**: 经典《超级马里奥》平台跳跃游戏的 Kaboom.js 复刻版，包含关卡、敌人、金币和终点旗杆
- **技术亮点**: Kaboom 重力与跳跃物理、Tilemap 平台碰撞、敌人 AI（乌龟/蘑菇巡逻）、金币收集与计分、精灵动画（行走/跳跃/死亡）、场景切换
- **在线 Demo**: 无（可通过 Kaboom Playground 加载运行）
- **许可证**: 未声明（仓库无 LICENSE 文件）
- **最近更新**: 2023-06-23

### 2D Portfolio (Kaboom)

- **GitHub**: https://github.com/JSLegendDev/2d-portfolio-kaboom
- **Stars**: 217（查询时点 2026-09-09）
- **简介**: 将个人开发者作品集做成可操控的 2D 游戏，玩家角色在场景中行走，与不同 NPC/物体交互查看项目介绍和技能信息
- **技术亮点**: Kaboom 场景管理与角色移动、对话气泡系统、交互触发（区域碰撞检测）、精灵动画与 Tween 过渡、多场景地图设计、响应式画布适配
- **在线 Demo**: https://jslegenddev.github.io/portfolio/
- **许可证**: MIT
- **最近更新**: 2024-11-12

### Zelda (Kaboom.js)

- **GitHub**: https://github.com/kubowania/zelda
- **Stars**: 79（查询时点 2026-09-09）
- **简介**: 经典《塞尔达传说》俯视角动作 RPG 的 Kaboom.js 实现，包含地牢探索、战斗和道具收集
- **技术亮点**: Kaboom 俯视角八方向移动、剑攻击与碰撞判定、敌人 AI（巡逻/追击）、房间/地牢场景切换、生命值与道具系统、精灵动画
- **在线 Demo**: 无
- **许可证**: 未声明（仓库无 LICENSE 文件）
- **最近更新**: 2021-09-20

> 备注：stars 低于 200，为 Kaplay 生态中经典游戏复刻系列的一部分，代码结构清晰适合学习。

### JavaScript Metroidvania

- **GitHub**: https://github.com/JSLegendDev/JavaScript-Metroidvania
- **Stars**: 53（查询时点 2026-09-09）
- **简介**: 类银河恶魔城（Metroidvania）平台动作游戏，包含能力解锁、地图探索和 Boss 战
- **技术亮点**: Kaboom 平台跳跃物理与二段跳/冲刺等能力门控、大地图连通房间设计、敌人与 Boss 战斗、生命值/能量系统、场景过渡与小地图
- **在线 Demo**: 无
- **许可证**: MIT
- **最近更新**: 2024-05-17

> 备注：stars 低于 200，为 Kaplay 生态中少有的完整银河恶魔城类型游戏，有配套 YouTube 开发教程系列。

---

## 五、MelonJS

**生态特点**：MelonJS 社区规模较小（引擎本身 6.4k stars，npm 周下载仅 758），高质量完整游戏项目数量有限。除经典 Flappy Bird 移植外，多数项目 stars 较低。以下项目均为完整可玩游戏，低 stars 项目反映该框架生态现状。

### Clumsy Bird

- **GitHub**: https://github.com/ellisonleao/clumsy-bird
- **Stars**: 1,622（查询时点 2026-09-09）
- **简介**: 知名 Flappy Bird 的 MelonJS 移植版，点击屏幕控制小鸟穿越管道障碍
- **技术亮点**: MelonJS 物理引擎（重力/碰撞）、精灵动画（小鸟翅膀扇动/死亡）、无限滚动背景与管道生成、计分系统、音频管理、实体-组件架构
- **在线 Demo**: http://ellisonleao.github.io/clumsy-bird/
- **许可证**: GPL-3.0
- **最近更新**: 2018-04-13

### CommandoJS

- **GitHub**: https://github.com/commandojs/CommandoJS
- **Stars**: 39（查询时点 2026-09-09）
- **简介**: C64 经典游戏《Commando》（战场之狼）的 HTML5 重制版，俯视角奔跑射击游戏
- **技术亮点**: MelonJS 俯视角角色移动与射击、敌人 AI 与波次生成、手雷投掷与爆炸特效、卷轴地图与关卡设计、精灵动画（CoffeeScript 编写逻辑层）
- **在线 Demo**: http://commandojs.org
- **许可证**: MIT
- **最近更新**: 2012-08-17

> 备注：stars 低于 200，为 MelonJS 生态中少有的完整可玩游戏，作为经典重制项目收录。项目年代较早（2012），代码风格偏老。

### Bounce Tales Clone

- **GitHub**: https://github.com/abdellatifAhammad/bounce_tales
- **Stars**: 23（查询时点 2026-09-09）
- **简介**: 诺基亚经典游戏《Bounce Tales》的 JavaScript 移植版，控制小球在关卡中跳跃、收集道具、击败 Boss
- **技术亮点**: MelonJS 平台跳跃物理、多关卡设计与障碍物系统、道具与能力强化、Boss 战、移动端/桌面端响应式适配、GitHub Pages 部署
- **在线 Demo**: https://abdellatifahammad.github.io/bounce_tales/
- **许可证**: MIT
- **最近更新**: 2023-10-19

> 备注：stars 低于 200，为 MelonJS 生态中近年更新的完整可玩游戏，有在线 Demo 可直接体验。

### Labyrinth

- **GitHub**: https://github.com/codeKonami/labyrinth
- **Stars**: 9（查询时点 2026-09-09）
- **简介**: 迷宫生存游戏，玩家在随机生成的迷宫中探索、收集资源并躲避危险
- **技术亮点**: MelonJS 迷宫生成算法、俯视角角色移动与碰撞、资源拾取与库存、敌人/陷阱系统、场景光照与氛围渲染
- **在线 Demo**: https://codekonami.github.io/labyrinth/
- **许可证**: MIT
- **最近更新**: 2018-02-09

> 备注：stars 低于 200，为 MelonJS 生态中少有的完整可玩游戏，有在线 Demo 可直接体验。

### miniRAID_melon

- **GitHub**: https://github.com/Fairy-Neko/miniRAID_melon
- **Stars**: 7（查询时点 2026-09-09）
- **简介**: 基于 MelonJS 的 WebGL 2D RPG 游戏，包含队伍战斗、装备掉落和角色成长
- **技术亮点**: MelonJS WebGL 渲染模式、回合制/即时战斗系统、队伍管理与角色切换、装备与属性系统、UI 面板（血条/菜单/对话框）、Tiled 地图集成
- **在线 Demo**: https://fairy-neko.github.io/miniRAID_melon/
- **许可证**: MIT
- **最近更新**: 2022-11-22

> 备注：stars 低于 200，为 MelonJS 生态中少有的完整可玩 RPG 游戏，有在线 Demo 可直接体验。

---

## 六、Excalibur

**生态特点**：Excalibur 社区规模较小（引擎本身 2.3k stars），GitHub 上高质量完整游戏项目稀缺。以官方维护的 sample 游戏为主力，代码结构规范、持续更新；社区独立游戏多为 Game Jam 作品且 stars 极低（<10）。以下项目 stars 均低于 100，系 Excalibur 开源生态现状所致。

### sample-platformer

- **GitHub**: https://github.com/excaliburjs/sample-platformer
- **Stars**: 16（查询时点 2026-09-09）
- **简介**: 横版平台跳跃游戏，展示角色移动、跳跃、碰撞检测等核心平台游戏机制
- **技术亮点**: Excalibur 场景管理、Actor 碰撞系统、Tilemap 地图、输入处理、相机跟随、TypeScript + Webpack 构建
- **在线 Demo**: http://excaliburjs.com/sample-platformer/
- **许可证**: 未明确指定（同组织其他 sample 均为 BSD-2-Clause）
- **最近更新**: 2026-09-07

### sample-jelly-jumper

- **GitHub**: https://github.com/excaliburjs/sample-jelly-jumper
- **Stars**: 15（查询时点 2026-09-09）
- **简介**: 高保真横版平台跳跃游戏，物理参数灵感来自《超级马里奥世界》
- **技术亮点**: 精细物理调优（加速度/减速度/跳跃惯性曲线）、Tiled 地图编辑器集成、游戏手柄支持、烟雾粒子特效、Vite 构建、161 次提交
- **在线 Demo**: http://excaliburjs.com/sample-jelly-jumper/
- **许可证**: BSD-2-Clause
- **最近更新**: 2024-09-24

### sample-shootemup

- **GitHub**: https://github.com/excaliburjs/sample-shootemup
- **Stars**: 12（查询时点 2026-09-09）
- **简介**: 竖版弹幕射击游戏（Shmup），玩家控制飞船射击波次敌人
- **技术亮点**: 子弹系统与碰撞检测、敌人生成器与波次管理、粒子爆炸效果、音效系统、Webpack 构建、157 次提交、持续依赖更新
- **在线 Demo**: https://excaliburjs.com/sample-shootemup
- **许可证**: BSD-2-Clause
- **最近更新**: 2026-09-07

### sample-tactics

- **GitHub**: https://github.com/excaliburjs/sample-tactics
- **Stars**: 7（查询时点 2026-09-09）
- **简介**: 回合制战术角色扮演游戏（灵感来自《Advance Wars》），支持人机对战
- **技术亮点**: A* 寻路算法（最少回合数优化）、回合制战斗系统、随机关卡生成、HTML/Lit UI 叠加层、AI 对手、Parcel 构建、80 次提交
- **在线 Demo**: https://excaliburjs.com/sample-tactics/
- **许可证**: BSD-2-Clause
- **最近更新**: 2026-08-29

---

## 七、Three.js

**生态特点**：Three.js 游戏生态以实验性 3D 作品和创意编程为主，完整商业级游戏较少但技术多样性极高。从经典游戏复刻（Chrome 恐龙、Crossy Road）到复杂模拟（坦克对战、云架构塔防）和体素沙盒，覆盖多种游戏类型。高 stars 项目通常兼具教育价值和游戏性。

### server-survival

- **GitHub**: https://github.com/pshenok/server-survival
- **Stars**: 6,402（查询时点 2026-09-09）
- **简介**: 云架构主题塔防模拟游戏，玩家扮演云架构师构建基础设施、抵御 DDoS 攻击、管理预算与声誉
- **技术亮点**: Three.js 3D 场景可视化、26 种云服务节点、实时指标仪表盘（RPS/错误率/延迟 sparklines）、自动扩缩容与冷启动模拟、熔断/重试/多区域故障转移、GPU 推理批处理与 SLO、三种游戏模式（生存/战役 25 关/沙盒）、原生 ES Modules 无构建步骤
- **在线 Demo**: https://pshenok.github.io/server-survival/
- **许可证**: MIT
- **最近更新**: 2026-08-26

### Expo-Crossy-Road

- **GitHub**: https://github.com/EvanBacon/Expo-Crossy-Road
- **Stars**: 1,150（查询时点 2026-09-09）
- **简介**: 《Crossy Road》经典过马路游戏的 3D 复刻版，支持 iOS / Android / Web 多平台
- **技术亮点**: Three.js 3D 渲染、体素风格美术（MagicaVoxel 建模）、GSAP 动画库、React Native + Expo 跨平台架构、无尽赛道程序化生成、角色解锁系统、Tween 动画
- **在线 Demo**: https://crossyroad.expo.app
- **许可证**: MIT
- **最近更新**: 2026-03-26

### dino3d

- **GitHub**: https://github.com/Priler/dino3d
- **Stars**: 535（查询时点 2026-09-09）
- **简介**: Google Chrome 离线小恐龙游戏的 3D 重制版，WebGL 实验项目
- **技术亮点**: Three.js WebGL 渲染、MagicaVoxel 体素美术（vox.js 解析器）、three-nebula 粒子系统引擎、howler.js 音频、体素地形程序化生成、沙漠场景（蝎子/骷髅/仙人掌）、像素风 UI、低画质/高画质双版本
- **在线 Demo**: http://priler.github.io/dino3d
- **许可证**: GPL-3.0
- **最近更新**: 2026-07-09

### Claude-of-Tanks

- **GitHub**: https://github.com/Kevin-Liu-01/Claude-of-Tanks
- **Stars**: 381（查询时点 2026-09-09）
- **简介**: 《坦克世界》风格的 3D 装甲对战模拟器，纯 Three.js 实现，无第三方游戏引擎
- **技术亮点**: 123 辆程序化生成坦克（0 GLB 外部模型）、20 张可破坏战场、板级装甲穿透计算（倾斜/转正/跳弹/复合装甲/ERA）、物理弹道（重力/散布/后坐力）、内部模块损伤（乘员/弹药架/引擎/燃油/履带）、X 射线击杀回放、5 种游戏模式（标准战/夺旗/区域控制/涡轮球/无尽尸潮）、多人联机房间、固定 60Hz 权威模拟、SMAA/FSR 后处理、四级阴影级联、移动端触控适配
- **在线 Demo**: https://cot.kevinliu.studio
- **许可证**: MIT
- **最近更新**: 2026-09-08

### mine.js

- **GitHub**: https://github.com/shaoruu/mine.js
- **Stars**: 330（查询时点 2026-09-09）
- **简介**: 浏览器端多人体素沙盒引擎（Minecraft 风格），Rust + TypeScript 混合架构
- **技术亮点**: Three.js 体素渲染、多人联机、程序化地形生成、昼夜循环与天空着色器、方块放置/破坏、飞行/行走双模式、聊天系统与玩家列表、Rust（WASM）性能关键路径、TypeScript 游戏逻辑、调试面板（FPS/坐标/内存）
- **在线 Demo**: https://shaoruu.github.io/mine.js/
- **许可证**: MIT
- **最近更新**: 2024-03-23

---

## 八、Babylon.js

**生态特点**：Babylon.js 社区相对较小但项目完成度通常较高。官方 Playground 平台承载了大量交互式示例，但 GitHub 上有完整源码的游戏项目数量有限。游戏类型覆盖第三人称射击、FPS、太空模拟、放置塔防、多人在线等，部分项目与 Vue 3 等前端框架深度集成。

### wizard-masters

- **GitHub**: https://github.com/ertugrulcetin/wizard-masters
- **Stars**: 116（查询时点 2026-09-09）
- **简介**: 法术题材第三人称射击游戏，玩家掌握法术和战术成为终极巫师
- **技术亮点**: Babylon.js 3D 渲染、ClojureScript 前端（Shadow-CLJS）、Clojure 后端（Firebase + Redis）、多人在线对战、法术系统、GLSL 自定义着色器、物品升级系统
- **在线 Demo**: 无（需本地部署 Clojure 后端）
- **许可证**: MIT
- **最近更新**: 2025-03-22

### Multiplayer BabylonJS Game

- **GitHub**: https://github.com/johannes-do/multiplayer-babylon-js-game
- **Stars**: 112（查询时点 2026-09-09）
- **简介**: 多人在线 3D 游戏，实现服务端与客户端物理引擎同步架构
- **技术亮点**: Babylon.js 3D 物理引擎、服务端权威物理模拟、客户端预测与回滚同步、Node.js 后端、WebSocket 实时通信、玩家角色控制与碰撞、多人房间管理
- **在线 Demo**: 无（原演示服务器为 IP 地址，已不可访问）
- **许可证**: MIT
- **最近更新**: 2022-12-10

### simple-3d-fps

- **GitHub**: https://github.com/TiagoSilvaPereira/simple-3d-fps
- **Stars**: 61（查询时点 2026-09-09）
- **简介**: 第一人称射击游戏，遵循 Clean Code 原则构建，射击骷髅敌人获取分数
- **技术亮点**: Babylon.js FPS 控制器、武器系统（弹药/射击/换弹逻辑）、敌人 AI、生命/弹药/命中数 HUD、天空盒、3D 模型加载（步枪/骷髅）、音效系统（背景音乐 + 音效）、完整 /docs 文档站
- **在线 Demo**: 无（README 提及 Live Preview 但链接已失效）
- **许可证**: 未声明（仓库无 LICENSE 文件）
- **最近更新**: 2019-06-11

> 备注：stars 低于 200 且最后更新于 2019 年，为 Babylon.js 生态中少有的完整 FPS 游戏，代码遵循 Clean Code 原则适合学习架构设计。

### space-truckers

- **GitHub**: https://github.com/jelster/space-truckers
- **Stars**: 60（查询时点 2026-09-09）
- **简介**: 太空货运模拟游戏，玩家规划弹道航线将货物从 A 点运到 B 点，航线受恒星与行星引力弯曲
- **技术亮点**: Babylon.js v6 3D 场景、多体引力物理模拟（弹道受引力弯曲）、三阶段玩法（路线规划/驾驶操控/评分结算）、Webpack 构建、输入系统完整重构、音频系统（背景音乐 + 音效）、UI 菜单系统、351 次提交、设计文档齐全
- **在线 Demo**: 无（原域名 space-truckers.com 已失效）
- **许可证**: BSD-3-Clause
- **最近更新**: 2023-08-27

### fake-whiteout-survival

- **GitHub**: https://github.com/craig7351/fake-whiteout-survival
- **Stars**: 22（查询时点 2026-09-09）
- **简介**: 雪地主题「放置经营 × 塔防」网页游戏，经营肉铺→扩张牧场→自动化生产→盖塔守城，撑过 30 波僵尸即通关
- **技术亮点**: Babylon.js 9 3D 引擎、Vue 3 `<script setup>` + Vite 6 + TypeScript(strict)、thin-instance 数千棵树性能优化、GLB + Draco 压缩 3D 模型、AnimationGroup 动画、粒子系统与漂浮数字、Cloudflare Pages Functions + D1 后端（全球排行榜/留言板/在线人数/累计统计）、11 项成就系统、5 轨背景音乐、3 种武器（大砍刀/回旋斧/冲锋枪）、箭塔/炮塔升级系统、纯前端即可完整游玩
- **在线 Demo**: https://fake-whiteout-survival.pages.dev
- **许可证**: 未指定（NOASSERTION）
- **最近更新**: 2026-07-14

> 备注：stars 低于 200，但项目完成度高、技术栈现代（Vue 3 + Babylon.js 9 + Cloudflare）、持续更新，是 Babylon.js 与 Vue 集成的优秀参考。

---

## 九、PlayCanvas

**生态特点**：PlayCanvas 拥有 SaaS 可视化编辑器，绝大多数游戏项目托管在 playcanvas.com 平台而非 GitHub。GitHub 上使用 PlayCanvas 引擎的开源游戏项目极为稀少，且多为实验性作品或课程项目。有完整源码且 stars 较高的项目非常有限——这是 PlayCanvas「编辑器优先、平台托管」商业模式导致的开源生态结构性特点。

### enion

- **GitHub**: https://github.com/ertugrulcetin/enion
- **Stars**: 75（查询时点 2026-09-09）
- **简介**: 兽人与人类之间的史诗级 PvP 3D 多人对战游戏，浏览器端实时多人在线
- **技术亮点**: PlayCanvas 3D 引擎、Clojure / ClojureScript 全栈架构、多人实时对战后端（WebSocket）、物品升级系统、GLSL 自定义着色器、334 次提交、完整前后端分离架构
- **在线 Demo**: 无（需本地部署 Clojure 后端）
- **许可证**: AGPL-3.0
- **最近更新**: 2023-07-23

### HighSpeed

- **GitHub**: https://github.com/ulookuglynoob/HighSpeed
- **Stars**: 2（查询时点 2026-09-09）
- **简介**: 多人气垫船竞速游戏，玩家控制气垫船在快节奏赛道中竞争，收集道具获得优势
- **技术亮点**: PlayCanvas 3D 引擎、Colyseus 多人联机框架、实时多人竞速、道具系统（加速道具）、响应式控制、PWA 支持（manifest.json）、GitHub Pages 部署、有 v1.0.0 Release
- **在线 Demo**: https://ulookuglynoob.github.io/HighSpeed/
- **许可证**: MIT
- **最近更新**: 2024-12-17

> 备注：stars 极低，为 PlayCanvas GitHub 生态中少有的完整可玩多人游戏，有在线 Demo 和正式 Release。

### Sp-ce-Invaderz-Game

- **GitHub**: https://github.com/TheFrogThatIs/Sp-ce-Invaderz-Game
- **Stars**: 0（查询时点 2026-09-09）
- **简介**: 3D 太空射击游戏，玩家驾驶飞船探索多个太空环境，消灭敌人和最终 Boss，收集氧气/燃料/太空货币资源
- **技术亮点**: PlayCanvas 3D 引擎、3 个关卡（外太空/外星行星地表/最终 Boss 战）、资源管理系统（氧气/燃料/太空货币，资源耗尽即死亡）、飞船与武器升级商店、多种敌人类型（太空飞船/陆地外星人/巨型 Boss）、PlayCanvas 平台托管与发布
- **在线 Demo**: https://playcanv.as/p/65Jbd29G/
- **许可证**: 未指定（NOASSERTION）
- **最近更新**: 2022-01-14

> 备注：stars 为 0，为 PlayCanvas GitHub 生态中少有的多关卡完整 3D 游戏，通过 PlayCanvas 平台发布可在线体验。

---

## 十、跨框架项目对比总表

### 按 Stars 排序的 Top 10 项目

| 排名 | 项目名称 | 框架 | Stars | 游戏类型 | 在线 Demo |
|---|---|---|---|---|---|
| 1 | server-survival | Three.js | 6,402 | 塔防模拟 | ✅ |
| 2 | OpenSC2K | Phaser | 5,110 | 城市建造模拟 | ❌ |
| 3 | AncientBeast | Phaser | 1,873 | 回合制策略 | ✅ |
| 4 | Clumsy Bird | MelonJS | 1,622 | 休闲跳跃 | ✅ |
| 5 | Bemuse | PixiJS | 1,246 | 节奏音游 | ✅ |
| 6 | Expo-Crossy-Road | Three.js | 1,150 | 休闲过街 | ✅ |
| 7 | Catch The Cat | Phaser | 755 | 益智 | ✅ |
| 8 | DuckHunt-JS | PixiJS | 632 | 射击 | ✅ |
| 9 | Reldens | Phaser | 580 | MMORPG | ✅ |
| 10 | dino3d | Three.js | 535 | 跑酷 | ✅ |

### 按游戏类型分布

| 游戏类型 | 项目数 | 代表项目 | 涉及框架 |
|---|---|---|---|
| 射击（FPS/俯视角/弹幕） | 7 | Suroi、TOSIOS、simple-3d-fps、sample-shootemup | PixiJS / Babylon.js / Excalibur |
| 平台跳跃 | 6 | Mario、sample-platformer、dino3d、Bounce Tales | Kaplay / Excalibur / Three.js / MelonJS |
| 策略/模拟 | 5 | OpenSC2K、AncientBeast、server-survival、space-truckers | Phaser / Three.js / Babylon.js |
| RPG/MMORPG | 5 | Reldens、PokeMMO、Zelda、miniRAID_melon、sample-tactics | Phaser / Kaplay / MelonJS / Excalibur |
| 休闲/益智 | 4 | Clumsy Bird、Catch The Cat、Expo-Crossy-Road、Bemuse | MelonJS / Phaser / Three.js / PixiJS |
| 3D 沙盒/建造 | 2 | mine.js、Claude-of-Tanks | Three.js |
| 大逃杀/多人竞技 | 2 | Suroi、enion | PixiJS / PlayCanvas |
| 其他（作品集/竞速） | 2 | 2D Portfolio、HighSpeed | Kaplay / PlayCanvas |

### 许可证分布

| 许可证 | 项目数 | 占比 |
|---|---|---|
| MIT | 18 | 50% |
| GPL-3.0 | 5 | 14% |
| AGPL-3.0 | 3 | 8% |
| BSD-2-Clause / BSD-3-Clause | 4 | 11% |
| WTFPL | 1 | 3% |
| 未声明 / NOASSERTION | 5 | 14% |

---

## 十一、数据核证说明

### API 端点

- 仓库详情核证：`GET https://api.github.com/repos/{owner}/{repo}`
- 仓库搜索：`GET https://api.github.com/search/repositories?q={query}&sort=stars&order=desc`
- 限速状态：`GET https://api.github.com/rate_limit`

### 查询时间

- 所有 stars / 许可证 / pushed_at 数据查询于 **2026-09-09**（UTC+8）
- 全部 36 个项目均通过 GitHub REST API v3 独立核证，确认仓库存在且数据准确

### 在线 Demo 验证方法

- 使用 `curl -sL -o /dev/null -w "%{http_code}" --max-time 15 <url>` 检查 HTTP 状态码
- GitHub Pages 域名（`*.github.io`）均返回 HTTP 200
- 部分自定义域名（ancientbeast.com / suroi.io / duckhuntjs.com 等）经 web.fetch 二次确认站点活跃可访问
- 标注"无"的项目为确实没有在线 Demo（需后端部署或仅支持本地运行）

### 候选排除说明

调研过程中共排除约 **20 个**候选项目，主要原因：

1. **非游戏项目**（匹配关键词但实际为框架/库/工具/教程）：phaser-ce-examples、phaser3-typescript、phaser3-rex-notes、PhaserEditor2D-v3、melonjs/boilerplate、melonjs/tutorial-*、vue-babylonjs（Vue 集成库非游戏）、webgamedev（学习资源）等
2. **stars 过低且完成度不足**：多个 Game Jam 作品、单场景 demo
3. **名称混淆**：pwmarcz/kaboom（扫雷游戏，名称巧合非 Kaboom.js 框架）、Leviathan36/kaboom（渗透测试工具）
4. **非开源许可证**：Schevell/Office-Runner（"All rights reserved"）
5. **仓库无实际代码**：danishkhanbx/Drift-A-Web-Cars-Game（仅含 3D 模型资产，README 明确说明 "doesn't have any code"）
6. **项目不完整**：Putrus/Worms3D（提交信息显示动画未实现）
7. **教程级 snippet**：多个入门教程仓库（单场景 demo，无完整游戏循环）

### 交叉验证来源

1. GitHub Search API（topic: phaser-game / pixijs-game / kaboom / melonjs / threejs-game / babylonjs / playcanvas / excalibur）
2. awesome-pixijs 列表（cursedcoder/awesome-pixijs）
3. 各框架 GitHub 组织仓库列表（melonjs/、excaliburjs/、playcanvas/）
4. 各框架官网 showcase 页面
5. 项目 homepage 字段 + 在线 Demo 实际访问验证

---

## 十二、对当前项目的参考价值

### 可直接借鉴的项目

| 当前项目需求 | 推荐参考项目 | 借鉴点 |
|---|---|---|
| 街机/动作类新游戏 | Kaplay Mario / Metroidvania | 轻量物理、Tilemap 碰撞、场景切换模式 |
| 多人在线功能 | TOSIOS / Suroi | Colyseus 多人同步架构、客户端预测模式 |
| 3D 特效/场景 | Three.js dino3d / mine.js | 体素渲染、程序化地形、Three.js 与 TS 集成 |
| 游戏 UI 与 Vue 集成 | Rotten-Soup / fake-whiteout-survival | Vue + 游戏引擎混合架构、UI 面板与游戏画布分离 |
| 物理/碰撞系统 | sample-jelly-jumper | 精细物理参数调优方法 |

### 不建议参考的项目

- **OpenSC2K**（2020 年停更，基于老版本 Phaser）
- **CommandoJS**（2012 年项目，CoffeeScript 代码风格过时）
- **simple-3d-fps**（2019 年停更，Babylon.js 版本过旧）

---

*本文档为 `framework-research-summary.md` 的配套补充材料，与 `2d-frameworks.md`、`3d-engines.md`、`vue-integration-and-decision.md` 共同构成完整的 H5 游戏框架调研体系。*
