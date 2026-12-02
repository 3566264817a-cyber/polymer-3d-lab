<div align="center">

<img src="./docs/assets/cover.jpg" alt="Polymer3DLab Hero Cover" width="100%" />

# 高分子 3D 互动实验室（Polymer3DLab v2.0）

**在浏览器里 60fps 亲手拉扯 3D 高分子链看断键回弹、调温度跨过 Tg 让脆塑料瞬间变软，还能亲眼看 3D 打印机喷头怎么把热丝挤出、冷却、翘边甚至一层层掰裂！**  
**零安装 · 零 API Key · 100% 浏览器本地实时物理计算 · 永久开源免费**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![3D Engine](https://img.shields.io/badge/3D_Engine-Three.js_Verlet_%2B_FDM_60fps-06b6d4.svg)](#-三大旗舰-3d-互动实验室)
[![Tests](https://img.shields.io/badge/Tests-24%2F24_Vitest_Passed-10b981.svg)](#-本地运行与验证)
[![Materials Data](https://img.shields.io/badge/Data-NIST_%2F_TDS_Traceable-f59e0b.svg)](#-内置-8-种真实工程高分子与-3d-打印耗材)

[🚀 打开网页直接做实验（GitHub Pages）](https://3566264817a-cyber.github.io/polymer-3d-lab/) · [🧪 拉扯分子链](#-实验室-1拉扯分子链拉伸与断键) · [🖨️ 3D 打印翘边模拟](#-实验室-23d-打印翘边与层裂模拟) · [⚡ 同屏对照](#-实验室-3冷热--双材料同屏对比)

</div>

---

## 💡 为什么做这个项目？（全部说人话）

- **对材料 / 高分子 / 化工 / 机械专业师生**：课本里的「玻璃化转变温度 `Tg`」「链段蠕动」「结晶片晶锚点」「冷拉细颈」「脆性断键」全是枯燥的 2D 静态黑白图，而专业分子动力学软件上手门槛极高；
- **对百万 3D 打印创客与玩家**：面对 PLA、PETG、ABS、TPU、PA6、PC 一堆耗材，不懂分子在喷头和热床之间怎么冷却收缩，每次翘边、层间开裂、脆断只能靠玄学调参。

**Polymer3DLab v2.0** 用纯浏览器实时物理引擎把抽象的高分子变成**人人 5 秒看懂、动手就能玩**的 3D 实验台！

---

## 🔥 三大旗舰 3D 互动实验室

### 🧪 实验室 1：拉扯分子链（拉伸与断键）

![实验室 1：Verlet 3D 高分子链拉伸与断键](./docs/assets/demo-3d.png)

- **真 3D 珠簧动力学求解器**：28 条缠结长链（728 颗链珠 / 700 根化学键）基于 Zero-GC `VerletPolymerEngine` 实时计算热振动、链间排斥、结晶片晶锚固与**超限逐根断键火花飞溅**；
- **温度滑块直接标出 `Tg` 与 `Tm` 彩色竖线**：一拖跨过 `Tg` 瞬间解冻变软；升温超过 `Tm`，钴蓝结晶片晶真实熔解；
- **实时联动双曲线**：下方同步刷新 **拉力–拉伸曲线（σ–ε，带断裂标记与悬停读数）** 与 **软硬–温度主曲线（E–T）**，并可切换「全局机位 / 微距钻链 / 断口特写」。

---

### 🖨️ 实验室 2：3D 打印翘边与层裂模拟（翻车 vs 一键治好）

| ❌ 冷床无封箱 + 强风：四角狂翘 `5.13 mm`、焊接仅 `39.4%` | ✅ 105°C 热床 + 60°C 封箱 + 降风扇：压平至 `0.04 mm`、焊接 `99.2%` |
| :---: | :---: |
| ![ABS 冷床无封箱翘边翻车](./docs/assets/demo-fdm-warp.png) | ![ABS 封箱热床压平完美打印](./docs/assets/demo-fdm-fixed.png) |

- **会动的 CoreXY 龙门直驱喷头**：12 层 × 480 段真实逐层挤出路径，肉眼直击 **250°C 橙金炽热料丝在几秒内冷却跌破 `Tg` 变成深宝蓝** 的立体热梯度；
- **真实翘曲与 Reptation 层间焊接**：基于跨 `Tg` 热收缩梯度与分子链跨层蠕动扩散积分，实时计算 **边角翘曲高度（mm）** 与 **层间焊接强度（%）**；弱结合层自动亮起红色裂纹警示，调高热床/开启封箱/加 Brim 裙边实时压平！

---

### ⚡ 实验室 3：冷热 / 双材料同屏对比

![实验室 3：冷热 PLA 同屏双视口对比](./docs/assets/demo-compare.png)

- **单帧循环左右同步拉扯**：内置 3 组震撼对比（`25°C 冷 PLA vs 75°C 热 PLA`、`25°C PLA vs TPU`、`-60°C 液氮冰冻 TPU vs 25°C 弹性 TPU`），支持任选 8 种塑料与任意温度同屏 PK；
- **动态微观解读卡片**：左右下方说明卡严格跟随各自当前温度与物理状态实时刷新（例如 `25°C` 冻僵 `128/700` 断键脆断 vs `75°C` 跨过 `Tg` 细颈狂拉不断），5 秒让外行彻底秒懂高分子！

---

### 📊 一张图选塑料（Ashby）& 🎯 30 秒闯关小实验

![Ashby 交互选材图](./docs/assets/demo-ashby.png)

- **交互式 Ashby 散点图**：一张图看懂 8 种工程塑料的 **耐热上限 (`Tg`) vs 室温软硬 (`模量 E`)**，悬停看大白话特性、点击直接跳入 3D 拉伸或打印模拟；
- **3 个可通关的趣味小实验**：
  1. **第 1 关 · 救活脆 PLA**：把室温一掰就断的 PLA 加热跨过 `Tg`，不断裂拉长超 `60%`；
  2. **第 2 关 · 压平 ABS 翘边**：调好热床、封箱与风扇，把翘边压到 `≤ 0.30 mm` 且层间焊接 `≥ 85%` 撒花解锁；
  3. **第 3 关 · 冻脆软橡胶 TPU**：把防摔手机壳材料降温至 `Tg (-35°C)` 以下冻成硬玻璃并拉断！
- **科研/教学生产力工具栏**：右上角支持 **一键高清 PNG 截图**、**一键录制 5 秒 WebM 演示视频**、**一键复制带全部实验参数的 URL Hash 分享链接**（老师发给学生点开即复现现场）以及 **中/英双语一键切换**。

---

## 📦 内置 8 种真实工程高分子与 3D 打印耗材

| 材料 | 大白话生活印象 | 变软温度 `Tg` | 熔点 `Tm` / 流动温度 | 室温特点 | 公开物性参考源 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **PLA** | 最常用 3D 打印耗材、吸管 | `60 °C` | `175 °C` | 刚硬好打印、室温脆断 | NatureWorks 4043D / Bambu Lab TDS |
| **PETG** | 高韧 3D 打印结构件 | `80 °C` | 无定形 (~215°C) | 高韧抗摔、吸湿易拉丝 | Eastman Eastar / Bambu PETG-HF TDS |
| **ABS** | 乐高积木、耐热工程外壳 | `105 °C` | 无定形 (~225°C) | 耐热抗冲、收缩大需封箱 | SABIC Cycolac TDS / Polymer Handbook |
| **TPU** | 手机壳、鞋底、柔性打印 | `-35 °C` | `195 °C` | 室温已处高弹态、超强回弹 | BASF Elastollan / Bambu TPU 95A TDS |
| **HDPE** | 牛奶桶、市政耐压给水管 | `-120 °C` | `132 °C` | ~72% 高结晶度、超长细颈 | NIST Polymer Ref / Callister |
| **PA6** | 静音齿轮、PA-CF 碳纤基材 | `50 °C` | `220 °C` | 氢键强韧耐磨、打印必烘干 | BASF Ultramid B3S TDS / Polymer Handbook |
| **PS** | 一次性透明塑料杯、培养皿 | `100 °C` | 无定形 (~190°C) | 大苯环卡死链段、典型脆断 | NIST WebBook / Rubinstein |
| **PC** | 头盔面罩、防弹透明隔板 | `147 °C` | 无定形 (~265°C) | 超高耐热 + 极强抗锤击韧性 | Covestro Makrolon 2405 TDS |

> ⚠️ **学术边界声明**：本项目的 3D Verlet 珠簧链与 FDM 热力学引擎采用**教学级粗粒化唯象模型（Coarse-Grained Phenomenological Model）**以实现浏览器 60fps 交互直觉教学，并非全原子分子动力学（MD）或工业级有限元求解器；所有基础物性均附带公开 TDS / 权威手册来源，不可用于工程结构安全校核。

---

## 🚀 本地运行与验证

```bash
git clone https://github.com/3566264817a-cyber/polymer-3d-lab.git
cd polymer-3d-lab
npm install

# 启动本地开发服务器
npm run dev

# 运行 TypeScript 严苛检查、24 条物理与压测单测、生产构建
npm run typecheck && npm test && npm run build
```

---

## 📄 开源协议

MIT License · 欢迎所有材料/高分子/机械专业师生与 3D 打印创客免费用于课堂演示、实验科普与二次开发！
