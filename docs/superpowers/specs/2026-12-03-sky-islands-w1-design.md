# Sky Islands — W1 垂直切片设计

日期：2026-12-03
状态：待评审

## 一、背景与目标

浮空群岛是一个 H5 单页游戏：驾驶滑翔翼穿越程序化生成的低多边形浮岛群，点亮灯塔。完整设计见项目根目录的 `CLAUDE.md`（六周里程碑）。

本文档只覆盖 **W1 垂直切片**，目标是打通「工程 → 世界生成 → 渲染 → 交互 → 部署」整条链路，得到一个可运行、可验收、可上线的版本。

一句话验收：打开网页，点击锁定鼠标，就能带惯性地在一座有棱面感和四层地貌色的浮岛上空飞行，且推送后 GitHub Pages 可直接访问。

## 二、范围

### 包含

- Vite + TypeScript + Three.js 工程脚手架
- 自研 Perlin 2D 噪声与 fBm 叠加
- 单座浮岛的高度场生成、径向掩码、128×128 地形网格
- 四层顶点色（沙滩 / 草地 / 岩石 / 雪）+ flatShading 棱面感
- 岛体外缘向下的裙边（倒锥形底壳），形成「浮空」外观
- PointerLock 鼠标视角 + 惯性飞行（推力、阻尼、俯冲加速）
- 地形高度碰撞（不穿模）
- 开始界面（点击锁定鼠标）
- GitHub Pages 构建与部署流水线

### 不包含（后续里程碑）

- 多岛布局、chunk 激活/卸载、LOD（W2）
- 树石实例化、云海 shader、天空盒、雾、后处理（W3–W5）
- 昼夜循环、速度感细节、灯塔玩法、HUD、粒子、音效（W5–W6）
- 存档、设置页、移动端触控

W1 不创建上述模块的空壳文件，避免无效代码。

## 三、技术栈与版本

| 项 | 版本 | 说明 |
|---|---|---|
| Node.js | 20.19.4（本机已验证） | 构建环境 |
| Vite | 8.4.1 | 开发服务器与打包 |
| TypeScript | 7.0.2 | 严格模式 |
| three | 0.187.0 | 渲染引擎 |
| @types/three | 0.187.0 | 类型声明（dev） |

不引入任何模型、贴图、字体等外部资源，全部程序化生成。

## 四、目录结构

```
sky-islands/
├─ index.html
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ .gitignore
├─ .github/workflows/deploy.yml
├─ docs/superpowers/specs/2026-12-03-sky-islands-w1-design.md
└─ src/
   ├─ main.ts
   ├─ config.ts
   ├─ core/Engine.ts
   ├─ world/noise.ts
   ├─ world/heightfield.ts
   ├─ world/IslandChunk.ts
   ├─ player/GliderController.ts
   ├─ player/collision.ts
   └─ ui/startScreen.ts
```

## 五、模块设计

### 5.1 噪声 `world/noise.ts`

**职责**：提供可复现的 2D Perlin 噪声和 fBm 叠加。

- 使用 mulberry32 伪随机数生成器，以固定整数 seed 初始化 512 长度的置换表（0–255 洗牌后复制一份），保证同一 seed 每次运行结果完全一致。
- `perlin2(x, y): number`：经典 Perlin 梯度噪声，返回约 `[-1, 1]`。
- `fbm(x, y, octaves = 6): number`：六层叠加，频率每层 ×2，振幅每层 ×0.5，结果归一化到 `[0, 1]`。
- 不依赖任何第三方噪声库。

### 5.2 高度场 `world/heightfield.ts`

**职责**：把噪声压成「岛」的形状，并提供解析采样。

参数（来自 `config.ts`）：

- 岛心 `center = (0, 0)`，半径 `radius = 140`
- 高度振幅 `amplitude = 45`
- seed = 20261203

公式：

```
dx = x - center.x
dz = z - center.z
r  = sqrt(dx² + dz²) / radius
mask     = smoothstep(1.0, 0.6, r)     // 中心 1，边缘 0
height   = fbm(x * 0.012, z * 0.012) * mask * amplitude
```

对外接口：

- `sampleHeight(x, z): number` —— 世界坐标处的绝对高度，供网格生成与碰撞共用。
- `islandRadius()`、`islandCenter()` —— 供网格范围与裙边使用。

网格生成和碰撞必须调用同一个函数，避免视觉与碰撞不一致。

### 5.3 地形网格 `world/IslandChunk.ts`

**职责**：生成单岛几何体、顶点色和材质。

- 平面尺寸 `2 × radius`，分段 `128 × 128`，旋转到水平面（`rotateX(-π/2)`）。
- 逐顶点调用 `sampleHeight` 设置 Y。
- 顶点色按归一化高度分层，归一化分母取网格实际最高点 `maxY`（先采样一遍求值），确保四层地貌都能出现；阈值与颜色：

| 区间（归一化高度） | 地貌 | 颜色 |
|---|---|---|
| < 0.18 | 沙滩 | `#e8d5a3` |
| 0.18–0.55 | 草地 | `#8fbc5a` |
| 0.55–0.80 | 岩石 | `#8a7f72` |
| ≥ 0.80 | 雪 | `#f5f7fa` |

- 在阈值附近做约 0.02 的线性过渡，避免色带生硬。
- 材质：`MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 })`。
- 几何体计算法线后再交给材质。

**裙边**：

- 读取地形最外一圈顶点，构造三圈向下收窄的环：半径 ×0.85 / ×0.60 / ×0.25，Y 分别下降 `amplitude × 0.5`、`amplitude × 1.0`、`amplitude × 1.4`。
- 最内圈收拢为岛底中心一点，形成倒锥底壳。
- 裙边顶点色取岩石色向深褐渐变，与地形的岩石层衔接。
- 裙边与地形顶面合并为一个 mesh（同一材质），减少 draw call。

### 5.4 飞行控制 `player/GliderController.ts`

**职责**：PointerLock 视角 + 惯性速度矢量。

- 使用 `PointerLockControls`（`three/addons/controls/PointerLockControls.js`）管理鼠标视角。
- 玩家位置由控制器持有的 `THREE.Vector3` 维护，每帧同步到相机。
- 输入：W/S 沿相机视线方向推进，A/D 沿相机右向量的水平投影平移，Space 上升，Shift 下降。
- 所有输入方向先合成、再归一化（长度不为 0 时），避免斜向移动比正向更快。
- 速度更新：

```
accel = 输入方向合成 * pushAccel
velocity += accel * dt
velocity *= pow(damping, dt * 60)     // 帧率无关阻尼
position += velocity * dt
```

建议初值：`pushAccel = 60`、`damping = 0.98`、垂直推力 `40`。

- 因为 W/S 沿视线方向（含俯仰），低头加速、抬头减速的「俯冲/拉升」手感自然产生。
- 相机 FOV 固定 60（速度 FOV 变化留到 W5）。
- 初始出生点约 `(0, amplitude + 60, center.z + 240)`，朝向岛心，保证首屏能看到全岛。
- 暴露 `position`、`lock()`、`isLocked`；视角方向通过 `controls` 访问。

### 5.5 碰撞 `player/collision.ts`

**职责**：把玩家限制在地表之上。

- 每帧调用 `sampleHeight(position.x, position.z)`。
- 仅在岛体投影范围内（`isInsideIsland`，水平距离 ≤ `radius`）执行碰撞。
- 记录上一帧的 `prevY` 与 `prevGround`；只有上一帧位于地表上方时（`prevY >= prevGround + clearance`）才夹持，避免从岛下方进入时被瞬移抬到山顶。
- 岛外不做碰撞，允许玩家下探到岛体下方观察裙边。
- `minY = height + clearance`（clearance = 2）。
- 若 `position.y < minY`：`position.y = minY`，若竖直速度 < 0 则清零。
- 不处理水平方向的阻挡，只要不穿入山体即可。

### 5.6 渲染引擎 `core/Engine.ts`

**职责**：renderer、scene、camera、resize、主循环。

- `WebGLRenderer({ antialias: true })`，`setPixelRatio(min(devicePixelRatio, 2))`。
- `toneMapping = ACESFilmicToneMapping`，`outputColorSpace = SRGBColorSpace`。
- 相机 `PerspectiveCamera(60, aspect, 0.1, 4000)`。
- 场景背景色 `#bfd8e8`（淡蓝）。
- 光照：`DirectionalLight`（白色，强度 1.2，方向约 `(−1, 2, 1)` 归一化）+ `HemisphereLight`（天 `#d7ecff`、地 `#c8b8a0`，强度 1.3）。地面反射色与强度经浏览器验收调亮，用于照亮朝下的岛底裙边；朝上的地形只取天空色，不受影响。
- `resize` 监听更新相机纵横比与渲染尺寸。
- 主循环接收 `dt`，依次调用控制更新、碰撞、渲染。W1 不引入 `Clock.ts` 之外的额外抽象，`Engine` 内用 `THREE.Clock` 计算 delta 即可。

### 5.7 开始界面 `ui/startScreen.ts`

**职责**：满足 PointerLock 的用户手势要求。

- 全屏 HTML 遮罩，标题「浮空群岛」+ 副标题「点击开始飞行」。
- 点击后调用 `controls.lock()` 并隐藏遮罩。
- 监听 `unlock` 事件（Esc 退出时）重新显示遮罩。
- 监听 `pointerlockerror`，在遮罩内显示「无法锁定鼠标，请再点一次或检查浏览器权限」，点击时清空提示。
- 纯 DOM + CSS，不引入 UI 框架。

### 5.8 参数配置 `config.ts`

集中管理以下分组，业务代码不散落魔法数字：

- `world`：seed、岛心、半径、振幅、网格分段
- `terrain`：四层高度阈值、四层颜色、过渡宽度
- `player`：推力、阻尼、垂直推力、clearance、初始位置
- `camera`：FOV、near、far
- `lighting`：主光强度/方向、半球光强度/颜色、背景色

### 5.9 入口 `main.ts`

- 创建 `Engine`、`IslandChunk`、`GliderController`、开始界面。
- 把岛加入场景，注册每帧更新。
- 页面卸载时释放几何体与材质（W1 单岛，主要是保持习惯）。

## 六、部署

- `vite.config.ts` 设置 `base: '/sky-islands/'`。
- `.github/workflows/deploy.yml` 按项目文档：push 到 `main` 时 `npm ci` → `npm run build` → 上传 `dist` → 部署 Pages。
- 仓库为 `github.com/renhao-wan/sky-islands`（公开）。
- 仓库创建后通过 `gh api` 把 Pages 的构建来源设为 GitHub Actions；若 API 不可用，则在仓库 Settings → Pages 手动选择。
- 首次推送后验证 Pages 链接能打开且无 404、无白屏。

## 七、验收标准

1. `npm run dev` 打开即看到一座浮岛，点击后鼠标锁定、可自由飞行。
2. WASD 平移、空格/Shift 升降，移动有惯性；低头前进会加速，抬头会减速。
3. 地形四层颜色清晰可辨，棱面感明显，岛底裙边可见。
4. 俯冲向山体时被地表挡住，不会穿模；飞出岛体投影后可下探到岛体下方观察裙边。
5. `npm run build` 与 `npx tsc --noEmit` 均无错误。
6. 推送 `main` 后 GitHub Pages 链接可直接打开，无白屏。

## 八、风险与对策

| 风险 | 对策 |
|---|---|
| 裙边与地形边缘衔接出现缝隙 | 裙边首圈直接复用地形最外圈顶点坐标，不重新采样 |
| PointerLock 在部分浏览器被拦截 | 必须由点击手势触发；失败时保留遮罩并提示 |
| Pages 白屏 | `base` 固定为 `/sky-islands/`，资源全部走 Vite 相对引用 |
| 阻尼在不同帧率下手感不一致 | 阻尼按 `pow(damping, dt * 60)` 计算，与帧率解耦 |
| 网格与碰撞高度不一致 | 两者共用 `sampleHeight` 与同一组参数 |
