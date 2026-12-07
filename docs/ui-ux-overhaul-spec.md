# diary-twitter（随想）· UI/UX 设计系统、开源研究与验收规范

> 设计基准：如果 Apple、Notion 与 Linear 共同接管 Twitter，并将其重塑为只服务于一个人、可使用数十年的私人思想记录工具。

---

## 1. 开源项目源码级研究记录

以下研究面向具体架构决策，严格遵循“只吸收真正有价值的设计与原理，不盲目引入重型依赖”的原则。

| 参考项目 | 关键源文件 / 模块 | 核心实现原理 | 适用场景 | 迁移成本与风险 | 本次采用策略 |
| --- | --- | --- | --- | --- | --- |
| **Phanpy** (`cheeaun/phanpy`) | `src/components/status.jsx`, `src/pages/home.jsx`, `src/components/timeline.jsx` | 低干扰时间流排版：弱化次级操作按钮、减少同一作者连续出现的元数据噪音、用细分割线与留白替代重卡片；媒体网格使用固定比例盒避免 CLS。 | 个人阅读流、连续发帖与长文舒适阅读 | 极低（设计模式直接融入 `PostRow` / `PostImages`）；风险是过度隐藏会破坏老用户习惯，故保留标准模式并提供「沉浸阅读」切换。 | **已吸收**：标准模式去重 `@handle` 与私密帖无意义心形图标；新增 `focus` 沉浸阅读模式。 |
| **Memos** (`usememos/memos`) | `web/src/components/MemoEditor/`, `web/src/components/ActivityCalendar/` | 私人记录优先（Private-first）心智：极简输入框、快捷键提交、12 周活动热力图展示个人写作节奏而非社交虚荣指标。 | 私人日记写作与个人统计 | 低；无需引入后端改动，全部由 TinyBase 本地数据计算。 | **已吸收**：新增 `src/lib/diaryStats.ts` 与「我的记录」默认统计页（连续天数、12 周热力图、私密/公开占比、时段分布）。 |
| **Bluesky** (`bluesky-social/social-app`) | `src/view/com/composer/`, `src/view/com/util/images/Gallery.tsx` | 串帖（Thread）编辑器用连接线串联节点；多图画廊采用统一外圆角 + 内部 `2px` 细缝的编辑式拼图（1/2/3/4 张差异化构图）。 | 串帖写作与图片流 | 低；仅重构 `PostImages.tsx` 布局，保持 `blobs.ts` 与压缩链路不变。 | **已吸收**：`PostImages.tsx` 统一外圆角拼图（1 宽幅 / 2 并排 / 3 不对称 1+2 / 4 宫格）+ 破图优雅回退。 |
| **Elk** (`elk-zone/elk`) | `components/nav/NavSide.vue`, `composables/settings/` | 桌面三栏冷静信息密度：左侧窄导航栏 + 中栏内容流 + 右栏辅助工作区；使用极细发丝分割线和等宽快捷键提示。 | 桌面端 1280px+ 沉浸工作台 | 低；复用现有 `DesktopRail` + `DesktopPanel` 架构，仅优化比例、层级与全局快捷键。 | **已吸收**：`DesktopRail.tsx`（220px）、`DesktopPanel.tsx`（380px）与 `src/app/shortcuts.ts`。 |
| **StoryPad** (`theachoem/storypad`) | `lib/views/home/`, `lib/views/calendar/` | 日记本的温润气质与日历回顾动线：按月历快速定位某日随想，弱化社交平台视觉符号。 | 锁屏、品牌标识、日历回顾 | 极低；替换主界面 X Logo 为个人专属 `JournalMark` 单色印记。 | **已吸收**：`LockScreen.tsx`、`HomePane.tsx`、`DesktopRail.tsx` 使用 `JournalMark` +「随想」；平台 Logo 仅出现在外部同步语境。 |
| **Stackflow** (`daangn/stackflow`) | `packages/plugin-basic-ui`, `AppScreen` 生命周期 | 移动端原生推进式转场；需注意 `AppScreen` 在转场结束后会给下层注入 `display: none` 导致滚动容器重建。 | iOS PWA 栈式导航 | 已有核心依赖，**必须保留** `globals.css` 中 `[data-stackflow-component-name="AppScreen"] { display: block !important; }`。 | **保持并强化**：不改动既有路由栈与返回守卫，确保滑动位置零丢失。 |
| **Vaul** (`emilkowalski/vaul`) | `src/index.tsx` (`onDrag`, `onRelease`, damping formula) | 1:1 跟手下拉拖拽关闭抽屉：向上过拖施加阻尼阻力（`dampedOffset`），向下按拖拽距离线性插值背景遮罩透明度，按位移阈值或速度（velocity）决定关闭或弹性回弹。 | 移动端底部操作菜单 `ActionSheet` | 极低；抽离 45 行纯物理函数 `src/lib/sheetPhysics.ts`（零额外依赖，附单元测试）。 | **已吸收**：`ActionSheet.tsx` 支持 1:1 跟手拖拽关闭、拖拽把手、桌面居中弹窗呈现。 |
| **Base UI** (`mui/base-ui`) | `packages/react/src/dialog/`, `switch/` | 无障碍原语规范：`role="dialog"`, `aria-modal`, `role="switch"`, `Escape` 关闭、键盘焦点管理与明确的 `:focus-visible` 焦点环。 | 弹窗、开关、标签页、导航 | 极低；直接落实标准 ARIA 语义与键盘处理，无需额外依赖包。 | **已吸收**：覆盖 `ActionSheet`、`ImageLightbox`、`SettingsActivity`、`CalendarActivity`、`StatsPane`。 |
| **Motion** (`motiondivision/motion`) | Spring & iOS easing presets (`[0.32, 0.72, 0, 1]`) | 短促自然的物理缓动（`--ease-ios`, `--ease-spring`），所有动效尊重 `prefers-reduced-motion: reduce`。 | 抽屉、进度环、按压反馈 | 零包体积增加（纯 CSS 自定义属性 + `transform`/`opacity` GPU 合成）。 | **已吸收**：`globals.css` 定义 `--ease-ios` 与 `--ease-spring`，`ProgressRing` 使用春缓动。 |
| **Phosphor Icons** (`phosphor-icons/core`) | `assets/regular/`, `assets/fill/` | 24×24 统一光学网格、一致的 `1.65px` 圆角描边与选中态实心/加重区分，绝不混用杂乱描边粗细或 Emoji 替代功能图标。 | 全站统一图标体系 | 极低；直接在 `src/components/Icon.tsx` 统一所有 SVG 几何与描边规范。 | **已吸收**：重写 `Icon.tsx`，新增 `bookOpen`/`lock`/`globe`/`arrowUp`/`JournalMark`。 |
| **React Virtuoso** (`petyosi/react-virtuoso`) | `packages/react-virtuoso/src/sizeSystem.ts` | 高度估算与滚动补偿在变高图文流 + iOS Safari 惯性滑屏下极易触发跳动（本项目历史 commit `7f46349` 已实测验证并移除虚拟列表）。 | 超长列表性能评估 | **高风险（反模式）**：iOS Safari 惯性滑屏中补偿 `scrollTop` 会导致卡顿和掉帧。 | **明确不引入**：保留 `Timeline.tsx` 原生滚动 + 分批增量渲染（`INITIAL_ROWS=16`, `PRELOAD_PX=2200`, `startTransition`）。 |
| **Visx** (`airbnb/visx`) | `packages/visx-shape`, `packages/visx-scale` | 数据图表纯数学几何层与 SVG 渲染层解耦：支持带 `null` 缺口的折线分段、正负柱状图共用零基线、无外部重型图表库包体积。 | 统计折线图、涨粉柱状图、热力图 | 极低；自建纯数学引擎 `src/lib/chartMath.ts`（附单元测试）+ 轻量 SVG `StatsParts.tsx`。 | **已吸收**：缺口真实断开不伪造 0、正负柱共用清晰零线、全站数字启用 `tabular-nums`。 |

---

## 2. 独立视觉设计系统规范

### 2.1 三主题色彩 Token（`src/styles/globals.css`）

| 语义角色 | CSS 变量 | 浅色 Light（纯白 × Apple/Notion） | 深色 Dark（OLED 沉浸黑） | 禅意 Zen（宣纸 × 苔绿） |
| --- | --- | --- | --- | --- |
| 主背景 | `--color-x-dark` | `#ffffff` | `#000000` | `#f5f0e8` |
| 次级表面 | `--color-x-darker` | `#f7f7f8` | `#111214` | `#ede7dc` |
| 主文字 | `--color-x-fg` | `#111315` | `#edeef0` | `#26231d` |
| 辅助文字 | `--color-x-gray` | `104 112 118` | `138 143 152` | `125 116 101` |
| 发丝分割线 | `--color-x-border` | `#ebebed` | `#1e2024` | `#dfd8ca` |
| 轻触悬停 | `--color-x-hover` | `#f9f9fa` | `#0d0e10` | `#efe9de` |
| 唯一强调色 | `--color-x-blue` | `0 113 227` (`#0071e3`) | `56 152 255` (`#3898ff`) | `79 125 101` (`#4f7d65`) |
| 图表主色 | `--chart-bar` | `#0071e3` | `#3898ff` | `#36805a` |

- **克制原则**：禁止大面积灰色重卡片、无意义渐变、装饰性状态胶囊（pill badges）、厚左侧色条（`border-l-4`）以及廉价重阴影；信息层级依靠纯白/发丝线/字重/留白建立。

### 2.2 排版与数字规范

- 优先系统无衬线字体（PingFang SC / SF Pro），保留 `思源黑体` 与 `宋体` 切换，保留 `--font-scale`（0.9 / 1 / 1.15 / 1.3）四档字号。
- 深色模式下对 `body` 施加 `letter-spacing: 0.005em` 光学补偿，缓解黑底白字视觉粘连。
- 正文采用 `leading-[1.68]`（沉浸模式 `leading-[1.78]`），长文字阅读数小时不拥挤。
- 所有时间、计数、百分比、热力图与图表刻度统一启用 `tabular-nums` 等宽数字。

### 2.3 图标与品牌边界

- 全站功能图标统一在 `src/components/Icon.tsx` 的 `24×24` 光学网格下绘制，默认 `strokeWidth={1.65}`，选中态加重或切换实心。
- 主应用身份为个人印记 `JournalMark` +「随想」；`XLogo`、`SubstackLogo`、`ThreadsLogo` 严格仅用于外部同步开关、已发布外部链接及外部平台统计语境。

---

## 3. 核心交互与架构升级要点

1. **首页双模式与即时检索（`HomePane.tsx` / `PostRow.tsx` / `ReplyListItem.tsx`）**：
   - 标准模式：保留熟悉的时间流节奏，移除每行重复的 `@username` 与私密帖上无意义的外部点赞心形；私密帖在信息流默认静默（`XDeliveryStatus` 仅在待发/发送中/失败/已同步时显现，详情页保留手动同步入口）。
   - 沉浸阅读模式（`focus`）：一键切换或设置页调整，隐去重复头像、用户名与底部操作栏，保留温和时间戳与长文留白。
   - 渐进式搜索与筛选（`src/lib/feedFilter.ts`）：按 `/` 或点搜索图标展开，支持关键字（正文+追加）及「全部 / 收藏 / 含图 / 已公开」快速过滤。
2. **编辑器私密/公开意图契约（`Composer.tsx`）**：
   - 底部常驻清晰意图状态行：未勾选外部平台时明确显示锁形图标 +「仅私密保存在日记本」；勾选任一平台时切换为地球图标 +「将同步至 X / Substack / Threads」，平台字数/发图提示仅对已选目标渐进出现。
   - 完整保留 iOS `flushSync` 聚焦防跳动、`useKeyboardViewport` 软键盘适配与草稿自动保留。
3. **Apple Health 风格目标与私人统计圣殿（`GoalsPane.tsx` / `StatsPane.tsx` / `AnalysisPane.tsx`）**：
   - 目标页新增 7 日迷你进度环节奏条，支持快速回看过去 7 天闭环；完整保留行内编辑、中文输入法回车防误触、撤销与昨日未完成结转。
   - 统计页默认首屏升级为「我的记录」（私人写作节奏：今日/本周/连续记录/累计、12 周活动热力图、私密与公开占比、每日写作时段），与「外部公开传播（X / Substack / Threads）」清晰分隔。
4. **原生级手势与桌面三栏键盘工作台（`ActionSheet.tsx` / `ImageLightbox.tsx` / `DesktopRail.tsx` / `DesktopPanel.tsx` / `shortcuts.ts`）**：
   - 底部抽屉支持 1:1 拖拽关闭与速度判别，桌面端转为居中模态窗；灯箱支持 `createPortal` 顶层渲染、纵向拖拽退出与左右切换。
   - 桌面全局快捷键（严格避开输入框与 IME 组合态）：`1–4` 切换主标签、`N` 聚焦写作、`/` 打开首页搜索、`C` 打开日历、`,` 打开设置、`Esc` 从详情回到写作。
   - 移动端底部浮动栏高度收紧至 `56px` 且移除突出圆球，使固定壳层占比远低于视口 15%。

---

## 4. 永久 UI/UX QA 验收矩阵（§14）

| 验证维度 | 核心验收用例 | 自动化 / 实机验证方式 |
| --- | --- | --- |
| **锁屏与安全边界** | 未登录仅渲染口令锁屏，不泄露内容；支持明文密码切换与错误震动/提示。 | Playwright 实测 `r1-lock.png` + `auth.ts` 现有单测 |
| **首页阅读与搜索** | 标准时间流 vs 沉浸阅读一键切换；`/` 打开搜索，关键字与「收藏/含图/已公开」过滤准确；无重复 `@username` 与无意义「未同步 X」噪音。 | `feedFilter.test.ts` + Playwright 桌面与移动端截图巡检 |
| **编辑器与私密契约** | 发私密帖默认提示「仅私密保存在日记本」；勾选外部平台后切换公开提示；`⌘↵` 快速保存；离开再回保留草稿。 | Playwright 真实发文流程 + `publish.test.ts` |
| **目标与复盘** | 新增目标、打卡完成触发进度环与 7 日节奏条更新；撤销与删除正常；中文 IME 回车不误提交。 | `goals.test.ts` + Playwright 真实打卡截图 |
| **图表与数据准确** | 折线图遇到 `null` 缺口真实断开不画 0；正负涨粉柱共用零线；所有数字 `tabular-nums`。 | `chartMath.test.ts` + `diaryStats.test.ts` + Playwright 统计/分析页检查 |
| **抽屉与手势物理** | 上拉阻尼、下拉遮罩渐变与速度/位移关闭阈值正确；桌面居中弹窗、`Esc` 关闭。 | `sheetPhysics.test.ts` + Playwright 菜单交互 |
| **三主题对比度与响应式** | Light（纯白）、Dark（纯黑）、Zen（宣纸苔绿）在 1440×900 桌面三栏与 390×844 手机端均无横向溢出、文字裁切或对比度失效。 | Playwright 全视口多主题截图 + DOM 溢出审计 |
| **桌面快捷键安全** | `1–4`/`N`/`/`/`C`/`,`/`Esc` 精准触发；在 `<input>`、`<textarea>`、IME 组合态或按住 `⌘/Ctrl` 时绝不误拦截。 | `shortcuts.test.ts` + Playwright 键盘事件实测 |
| **iOS Safari 真机限制** | 物理 iPhone PWA 惯性回弹、软键盘顶部贴合与 `navigator.vibrate` / 系统状态栏重绘无法在无头 Chromium 中等效验证。 | 需在真机 iPhone Safari / 添加到主屏幕 PWA 下最终手测确认 |
