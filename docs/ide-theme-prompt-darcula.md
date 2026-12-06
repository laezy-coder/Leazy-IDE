# 双主题方案 B：Darcula 骨架 + VS Code 语法

> 相比方案 A（`ide-theme-prompt.md`，VS Code Modern + 暖橙），这版换了骨架：
> **深色取 JetBrains Darcula 的灰阶，浅色取 IntelliJ Light，语法高亮仍用 VS Code 官方 token 色。**
> 两套灰阶在 JetBrains 自己的源文件里就是 `parentTheme` 配对关系（`intellijlaf.theme.json` 里写着 `"parentTheme": "Darcula"`），所以深浅切换时层级逻辑天然一致。

---

## 1. 这版改了什么

| | 方案 A（VS Code） | 方案 B（本文件） |
|---|---|---|
| 深色骨架 | `#181818` / `#1F1F1F` / `#252526` | `#3C3F41` / `#282828` / `#2B2B2B` |
| **亮度方向** | 外框**暗于**编辑面 | 外框**亮于**编辑面 |
| 浅色骨架 | `#F8F8F8` / `#FFFFFF` / `#F3F3F3` | `#F2F2F2` / `#FFFFFF` / `#F7F7F7` |
| 强调色 | 暖橙 `#D97757` 或 VS Code 蓝 | JetBrains 蓝 `#4A88C7` / `#3574F0` |
| 正文 | `#CCCCCC` / `#3B3B3B` | `#BBBBBB`（建议提亮）/ `#000000` |
| 边框 | `#2B2B2B` 很淡 | `#515151` / `#D1D1D1` 明显 |
| 观感 | 扁平、克制、办公软件味 | 有浮雕感、层级重、工具味 |

**最关键的一条：Darcula 和 VS Code 的明暗方向是反的。**

- VS Code：外框 `#181818` **暗**，编辑面 `#1F1F1F` **亮** → 编辑器像一块浮起来的纸。
- Darcula：外框 `#3C3F41` **亮**，编辑面 `#282828` **暗** → 编辑器像凹进桌面的工作区。

改的时候方向别搞混，否则整套会显得"塌"。

---

## 2. 深色 / 浅色配对表（取自官方源）

| 角色 | Darcula（深） | IntelliJ Light（浅） |
|---|---|---|
| 外框：侧栏 / 状态栏 / 工具窗 | `#3C3F41` | `#F2F2F2` |
| 工具窗标题栏 | `#3B4754` | `#E2E6EC` |
| 编辑面 | `#282828` | `#FFFFFF` |
| 列表 / 内容区 | `#2B2B2B` | `#FFFFFF` |
| 弹窗 / 菜单 | `#3C3F41` | `#FFFFFF` |
| 输入框 | `#45494A` | `#FFFFFF` |
| 悬浮层 / 提示条 | `#45494A` | `#F7F7F7` |
| 主分隔线 / 边框 | `#515151` | `#D1D1D1` |
| 对比边框（更暗） | `#323232` | — |
| 控件边框 | `#646464` | `#C4C4C4` |
| 浅边框（菜单内） | `#515151` | `#D9D9D9` |
| 正文（UI） | `#BBBBBB` | `#000000` |
| 编辑器正文 | `#A0A0A0` → 建议 `#C0C0C0` | `#000000` |
| 次要文字 | `#808080` | `#808080` |
| 禁用文字 | `#777777` | `#8C8C8C` |
| 选中底 | `#4B6EAF`（Windows）/ `#2F65CA` | `#2675BF` |
| 未激活选中 | `#0D293E` | `#D5D5D5` |
| 链接 | `#589DF6` | `#2470B3` |
| 聚焦描边 | `#466D94` | `#87AFDA` |
| Tab 下划线 | `#4A88C7` | `#4083C9` |
| 滚动条滑块 | `#6E6E6E` 系 | `#737373` 系 |
| 开关：开 | `#304C80` | `#3871E1` |

补充：IntelliJ Light 有一整套命名灰阶可直接引用 —— `grey01 #6E6E6E`、`grey02 #808080`、`grey03 #8C8C8C`、`grey04 #999999`、`grey05 #ABABAB`、`grey06 #B0B0B0`、`grey07 #BDBDBD`、`grey08 #C4C4C4`、`grey09 #D1D1D1`、`grey10 #D5D5D5`、`grey11 #D9D9D9`、`grey12 #DFDFDF`、`grey13 #E6E6E6`、`grey14 #EBEBEB`、`grey15 #F2F2F2`、`grey16 #F5F5F5`、`grey17 #F7F7F7`、`grey18 #FAFAFA`。

**一处必须修的对比度问题：** Darcula 编辑器正文 `#A0A0A0` 在 `#282828` 上只有 **5.6:1**（VS Code 是 `#CCCCCC` on `#1F1F1F` ≈ 10.2:1）。照抄会显得"糊"。建议提亮到 `#C0C0C0`（≈ 8.9:1），UI 正文 `#BBBBBB` 保留。

**一处可选：** IntelliJ Light 正文是纯黑 `#000000`（21:1），偏硬。想柔和一点可用 `#1A1A1A`；但纯黑是它的原味，不换也成立。

---

## 3. 提示词正文（复制这一段给 AI）

```text
# 任务
把 Leazy IDE 的界面和编辑器改成统一的「深色 + 浅色」双主题。
深色骨架取 JetBrains Darcula 的灰阶，浅色骨架取 IntelliJ Light 的灰阶，语法高亮用 VS Code 官方 token 色。
纯样式改造：不改布局、组件结构、交互逻辑、依赖，不新增 npm 包。

# 工程上下文
- 技术栈：Electron + Next.js(App Router) + Tailwind + Monaco。
- 设计 token 集中在 src/app/globals.css：`:root, .dark { ... }` 深色（默认），`.light { ... }` 浅色。
- Tailwind（tailwind.config.ts）全部映射到 `var(--*)`，改 CSS 变量即全局生效。
- Monaco 主题在 src/lib/monaco-config.ts 的 `defineEditorThemes()`：`leazy-dark` / `leazy-light`。
- 主题状态在 AppShell.tsx，用 `<html class="dark|light">` 切换并已持久化。这套机制不要动。

# 先记住这条几何关系（最容易改错的地方）
- Darcula 深色：外框（#3C3F41）比编辑面（#282828）**亮**，编辑器是"凹"下去的。
- IntelliJ 浅色：外框（#F2F2F2）比编辑面（#FFFFFF）**暗**，编辑器是"凸"起来的。
- 这两者的方向不同是设计意图，不要为了"统一"把深色也改成外框更暗。

# 硬性规则
1. 层级只靠「亮度差 + 1px 实线边框」，除浮层外不用阴影。
2. 对比度：正文 ≥ 7:1，次要 ≥ 4.5:1，行号/占位 ≥ 3:1；改完自检。
3. 强调色只用于：焦点环、主按钮、活动标签指示条、光标、当前项。
4. 链接固定蓝色语义：深色 #589DF6，浅色 #2470B3。
5. 语义色统一用 VS Code 官方值（因为语法色已是 VS Code 系），不要用 Darcula 的暖黄警告色混搭。
6. 同名 token 在深浅两套里角色必须一致；`:root` 与 `.dark` 同值。
7. 组件文件里不允许出现新的字面 hex，一律 var(--*)。
8. 圆角、间距、字号、字体栈不动。
9. Monaco 与全局 token 必须同步，同一个颜色两处出现就要一致。

# 色板 A：界面 token（写进 src/app/globals.css）
| CSS 变量 | 深色（Darcula） | 浅色（IntelliJ Light） | 角色 |
|---|---|---|---|
| --bg-base | #282828 | #FFFFFF | 编辑面 |
| --bg-panel | #3C3F41 | #F2F2F2 | 侧栏 / 状态栏 / 工具窗 |
| --bg-elevated | #45494A | #F7F7F7 | 弹窗 / 菜单 / 输入框 |
| --bg-hover | rgba(255,255,255,0.07) | rgba(0,0,0,0.045) | hover 底 |
| --bg-active | rgba(255,255,255,0.11) | rgba(0,0,0,0.075) | 选中 / 按下 |
| --line | #515151 | #D1D1D1 | 主边框 / 分隔线 |
| --line-subtle | #323232 | #D9D9D9 | 次级分隔 |
| --fg | #BBBBBB | #000000 | 正文 |
| --fg-muted | #808080 | #808080 | 次要文字 |
| --fg-subtle | #777777 | #8C8C8C | 弱文字 / 行号 / 占位符 |
| --accent | #4A88C7 | #3574F0 | 强调（tab 下划线蓝 / New UI 蓝） |
| --accent-hover | #589DF6 | #2463D4 | 强调 hover |
| --accent-fg | #FFFFFF | #FFFFFF | 强调底上的文字 |
| --accent-soft | rgba(74,136,199,0.20) | rgba(53,116,240,0.12) | 选中底 / 焦点底 |
| --ring | rgba(88,157,246,0.55) | rgba(53,116,240,0.45) | 焦点环 |
| --danger | #F85149 | #C72E0F | 错误 |
| --warn | #CCA700 | #BF8803 | 警告 |
| --ok | #3FB950 | #1F883D | 成功 |
| --flow-idle | #808080 | #808080 | 流程未开始 |
| --flow-active | #4A88C7 | #3574F0 | 流程进行中 |
| --flow-done | #3FB950 | #1F883D | 流程完成 |
| --flow-error | #F85149 | #C72E0F | 流程出错 |
| --shadow-soft | rgba(0,0,0,0.55) | rgba(15,15,12,0.16) | 浮层阴影 |

新增两个可选变量（推荐加，能把 Darcula 的工具窗质感做出来）：
| --tool-window-header | #3B4754 | #E2E6EC | 工具窗标题栏 |
| --editor-surface | #282828 | #FFFFFF | 编辑面（与 bg-base 分开，便于以后单独调） |

# 色板 B：Monaco 编辑器颜色（defineTheme 的 colors，键名保持现有）
| 键 | 深色 | 浅色 |
|---|---|---|
| editor.background | #282828 | #FFFFFF |
| editor.foreground | #C0C0C0 | #000000 |
| editorLineNumber.foreground | #6E6E6E | #999999 |
| editorLineNumber.activeForeground | #D0D0D0 | #000000 |
| editorGutter.background | #282828 | #FFFFFF |
| editor.lineHighlightBackground | #FFFFFF08 | #00000008 |
| editor.selectionBackground | #4B6EAF | #A9C9F5 |
| editor.inactiveSelectionBackground | #3A3D41 | #EBECF0 |
| editorCursor.foreground | #C0C0C0 | #000000 |
| editorIndentGuide.background1 | #3A3D41 | #D1D1D1 |
| editorIndentGuide.activeBackground1 | #555555 | #B0B0B0 |
| editorBracketMatch.background | #4A88C71F | #3574F01A |
| editorBracketMatch.border | #4A88C766 | #3574F055 |
| editorWidget.background | #3C3F41 | #FFFFFF |
| editorWidget.border | #515151 | #D1D1D1 |
| editorSuggestWidget.background | #3C3F41 | #FFFFFF |
| editorSuggestWidget.border | #515151 | #D1D1D1 |
| editorSuggestWidget.selectedBackground | #4C5052 | #EDF5FC |
| editorHoverWidget.background | #3C3F41 | #F7F7F7 |
| editorHoverWidget.border | #515151 | #D1D1D1 |
| editor.findMatchBackground | #3D6185 | #FFD042B3 |
| editor.findMatchHighlightBackground | #589DF640 | #FFD04259 |
| scrollbarSlider.background | #6E6E6E33 | #73737333 |
| scrollbarSlider.hoverBackground | #6E6E6E66 | #73737366 |
| scrollbarSlider.activeBackground | #6E6E6E99 | #73737399 |
| minimap.background | #282828 | #FFFFFF |
| menu.background | #3C3F41 | #FFFFFF |
| menu.foreground | #BBBBBB | #000000 |
| menu.selectionBackground | #4B6EAF | #2675BF |
| menu.border | #515151 | #D1D1D1 |
| quickInput.background | #3C3F41 | #FFFFFF |
| quickInput.foreground | #BBBBBB | #000000 |
| list.hoverBackground | #4C5052 | #EDF5FC |
| list.activeSelectionBackground | #4B6EAF | #2675BF |
| list.activeSelectionForeground | #FFFFFF | #FFFFFF |
| list.inactiveSelectionBackground | #4C5052 | #D5D5D5 |
| editor.linkForeground | #589DF6 | #2470B3 |

# 色板 C：语法高亮（VS Code 官方 token 色）
| token | 深色 | 浅色 | 字体 |
|---|---|---|---|
| comment | #6A9955 | #008000 | italic |
| keyword | #569CD6 | #0000FF | — |
| keyword.control | #C586C0 | #AF00DB | — |
| storage | #569CD6 | #0000FF | — |
| string | #CE9178 | #A31515 | — |
| regexp | #D16969 | #811F3F | — |
| number | #B5CEA8 | #098658 | — |
| constant | #4FC1FF | #0070C1 | — |
| constant.language | #569CD6 | #0000FF | — |
| type | #4EC9B0 | #267F99 | — |
| type.identifier | #4EC9B0 | #267F99 | — |
| function | #DCDCAA | #795E26 | — |
| variable | #9CDCFE | #001080 | — |
| tag | #569CD6 | #800000 | — |
| attribute.name | #9CDCFE | #E50000 | — |
| delimiter | #BBBBBB | #000000 | — |
| predefined | #4EC9B0 | #267F99 | — |
| invalid | #F44747 | #CD3131 | — |

# 实施步骤
1. 改 src/app/globals.css 的 `:root, .dark` 与 `.light` 两段，保持变量名与顺序。
2. 新增 --tool-window-header / --editor-surface 两个变量，并在侧栏标题、编辑区容器上接上。
3. 把 tailwind.config.ts 里 boxShadow 的硬编码 rgba 换成 var(--shadow-*)，让浅色阴影变轻。
4. 改 src/lib/monaco-config.ts 的 rules 与 colors：键名不变，只改值，缺的 token 按色板 C 补。
5. 全文搜索残留 hex 与 rgb( / rgba( 字面量，组件内改成 var(--*)。
6. 跑 `npm run typecheck` 与 `npm run lint`，必须零新增报错。
7. 深/浅各目视一遍：文件树、多标签、命令行、菜单、搜索框、focus 环、工具窗标题栏。

# 交付物
1. 改动文件清单（文件 + 行区间 + 原因）。
2. 深/浅两段最终 CSS 变量块完整贴出。
3. Monaco 两套 rules/colors 最终代码。
4. 对比度自检表：正文 / 次要 / 行号 / 链接，各给对比度值与是否达标。
5. 一句话说明本次深色"外框亮、编辑面暗"，浅色"外框暗、编辑面亮"的方向是否已正确落地。
```

---

## 4. 验收清单

- [ ] 深色：侧栏 `#3C3F41` 明显**比**编辑区 `#282828` 亮
- [ ] 浅色：侧栏 `#F2F2F2` 明显**比**编辑区 `#FFFFFF` 暗
- [ ] 深色编辑器正文不是灰蒙蒙的一片（`#C0C0C0` 已生效）
- [ ] 工具窗标题栏在深色下是蓝灰 `#3B4754`，不是普通面板色
- [ ] 边框看得见但不抢戏（`#515151` / `#D1D1D1`）
- [ ] 菜单选中、列表选中用的是蓝底白字，不是半透明灰
- [ ] 语法四类（注释/字符串/类型/关键字）在两种模式下都能一眼分开
- [ ] 焦点环两种底上都清楚
- [ ] 刷新后主题保持，Monaco 跟随切换

---

## 5. 来源

- JetBrains 深色：[darcula.theme.json](https://raw.githubusercontent.com/JetBrains/intellij-community/master/platform/platform-resources/src/themes/darcula.theme.json)
- JetBrains 浅色：[intellijlaf.theme.json](https://raw.githubusercontent.com/JetBrains/intellij-community/master/platform/platform-resources/src/themes/intellijlaf.theme.json)（`"parentTheme": "Darcula"`，即官方承认的深浅配对）
- VS Code 语法色：[dark_vs.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_vs.json)、[light_vs.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_vs.json)、[dark_plus.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_plus.json)、[light_plus.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_plus.json)
