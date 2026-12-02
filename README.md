<div align="center">

<img src="./docs/assets/cover.jpg" alt="Polymer3DLab Hero Cover" width="100%" />

# 高分子 3D 互动实验室（Polymer3DLab）

**在浏览器里 60fps 亲手拉扯 3D 高分子链、调温度跨过 Tg 看材料从硬脆变柔软高弹，顺便用微观视角彻底看懂 3D 打印为什么会翘边和层间开裂！**  
**零安装 · 零 API Key · 100% 浏览器本地 3D 物理交互 · 永久开源免费**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![3D Engine](https://img.shields.io/badge/3D_Engine-Three.js_Instanced_60fps-06b6d4.svg)](#核心互动玩法)
[![Materials Data](https://img.shields.io/badge/Data-NIST_%2F_TDS_Traceable-10b981.svg)](#内置-8-种真实工程高分子与-3d-打印耗材)

[🚀 点开网页直接玩 3D 实验（GitHub Pages）](https://3566264817a-cyber.github.io/polymer-3d-lab/) · [📸 实机 3D 预览](#-实机-3d-界面预览) · [🧪 解决什么痛点](#-为什么做这个项目) · [🖨️ 3D 打印排障实验室](#-核心互动玩法)

</div>

---

## 💡 为什么做这个项目？

- **对材料 / 高分子 / 化工 / 机械专业学生**：《高分子物理》课本里的「玻璃化转变温度 Tg」「链段蠕动」「半结晶片晶取向」「冷拉细颈（Necking）」「银纹脆断」全是枯燥的 2D 静态黑白插图，而专业分子动力学软件（LAMMPS / Materials Studio）上手门槛太高；
- **对百万 3D 打印创客与玩家**：面对 PLA、PETG、ABS、TPU、PA6、PC 一堆耗材，不懂分子层面的收缩与扩散机理，每次翘边、层间开裂、脆断只能玄学瞎调参数。

**Polymer3DLab（高分子 3D 互动实验室）**把这两个世界连在一起：**打开浏览器，亲手拖动温度条和拉力条，亲眼看分子链怎么在 3D 空间里运动、取向、绷红、出细颈甚至啪地拉断！**

---

## 📸 实机 3D 界面预览

![Polymer3DLab 实时 3D 拉伸实验室](./docs/assets/demo-3d.png)

---

## 🧪 核心互动玩法（全部说人话）

1. **60fps 实时 3D 高分子链拉伸沙盒（Three.js 实例化渲染）**
   - 直观区分 **规整折叠结晶片晶（青蓝色）** 与 **缠结无定形长链（彩色）**；
   - 拖动手拉应变滑块或点 **「一键自动拉断实验」**：看样条在中间收窄形成**细颈**、无定形链顺着拉力展开取向、高应力键合处实时泛红发光；低于 Tg 的冷塑料直接「啪」一声脆断回弹！
2. **调温度亲眼跨过 Tg 与 Tm**
   - 拖动温度滑块（`-130°C ~ 280°C`）或一键跳到 `室温 25°C` / `刚好 Tg` / `高弹态` / `熔融态`；
   - 实时看见分子链热运动振幅从“冻住微颤”瞬间苏醒成“自由蠕动”，右侧同步联动 **实时应力–应变曲线（σ–ε）**、**模量–温度主曲线（E–T）** 以及 **WLF 时温等效松弛因子**。
3. **3D 打印翻车微观排障实验室**
   - 内置 4 大高频翻车真相：**为什么会翘边？** / **为什么层纹一掰就裂？** / **为什么 PLA 室温脆断、泡热水就变软？** / **为什么 TPU 能拉超长还回弹？**
   - 每条排障方案配有一键 **「切到 3D 看微观」** 按钮，并给出可直接照抄的喷头/热床/封箱/烘干实操建议。
4. **交互式选材 Ashby 散点图（耐热 Tg vs 室温硬度 E）**
   - 一张图看清 8 种塑料的耐热与软硬分布，点图上任意圆点直接切换 3D 实验室材料。

---

## 📦 内置 8 种真实工程高分子与 3D 打印耗材

| 材料 | 大白话生活印象 | 玻璃化转变 Tg | 熔点 Tm / 流动温度 | 室温特点 | 公开物性参考源 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **PLA** | 最常用 3D 打印耗材、吸管 | `60 °C` | `175 °C` | 刚硬易打印、室温脆断 | NatureWorks 4043D / Bambu Lab TDS |
| **PETG** | 高韧 3D 打印结构件 | `80 °C` | 无定形 (~215°C) | 高韧耐摔、吸湿易拉丝 | Eastman / Bambu Lab PETG-HF TDS |
| **ABS** | 乐高积木、耐热外壳 | `105 °C` | 无定形 (~225°C) | 耐热抗冲、收缩大需封箱 | SABIC Cycolac TDS / Polymer Handbook |
| **TPU** | 手机壳、鞋底、柔性打印 | `-35 °C` | `195 °C` | 室温已处高弹态、超强回弹 | BASF Elastollan / Bambu TPU 95A TDS |
| **HDPE** | 牛奶桶、市政给水管 | `-120 °C` | `132 °C` | ~72% 高结晶度、超长细颈 | NIST Polymer Ref / Callister |
| **PA6** | 静音齿轮、PA-CF 基材 | `50 °C` | `220 °C` | 氢键强韧耐磨、打印必烘干 | BASF Ultramid TDS / Polymer Handbook |
| **PS** | 透明塑料杯、培养皿 | `100 °C` | 无定形 (~190°C) | 大苯环卡死链段、典型脆断 | NIST WebBook / Rubinstein |
| **PC** | 防弹玻璃、头盔面罩 | `147 °C` | 无定形 (~265°C) | 超高耐热 + 极强抗锤击韧性 | Covestro Makrolon TDS |

> ⚠️ **学术边界声明**：本项目的 3D 分子链采用**教学级粗粒化唯象模型（Coarse-Grained Phenomenological Model）**以实现浏览器 60fps 交互直觉教学，并非全原子分子动力学（MD）求解器；所有材料物性均附带公开 TDS / 权威手册来源，严禁将其用于结构安全校核。

---

## 🚀 本地运行与测试

```bash
git clone https://github.com/3566264817a-cyber/polymer-3d-lab.git
cd polymer-3d-lab
npm install
npm run dev

# 运行类型检查与物理不变量单元测试
npm run typecheck && npm test
```

---

## 📄 开源协议

MIT License · 欢迎所有材料/化工/机械专业师生与 3D 打印玩家免费用于课堂演示、科普和二次开发！
