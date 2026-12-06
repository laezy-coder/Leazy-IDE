# 黑白双主题提示词包（Leazy IDE）

> 这里说的「黑白」= **深色（dark）+ 浅色（light）两套完整界面配色**，不是纯灰阶。
> 用法：把 §4「提示词正文」里那个 ```text 代码块**整段**复制给要改代码的 AI（Claude Code / Codex / Cursor 都行），它会照着改 `globals.css` 和 `monaco-config.ts`。

---

## 1. 先拆解：主流 IDE 的「黑白」到底是什么

| IDE | 黑白主题 | 实际配色量级 | 真正值得抄的 |
|---|---|---|---|
| **VS Code** | Dark Modern / Light Modern | 编辑器 `#1F1F1F` / `#FFFFFF`；外框 `#181818` / `#F8F8F8`；边界 `#2B2B2B` / `#E5E5E5`；强调 `#0078D4` / `#005FB8` | **三档灰阶 + 单一强调色 + 完整语义 token**，是「黑白」的事实标准 |
| **Dev-C++** | 默认白底（Classic）、Twilight 深色预设 | 白底黑字，配色托盘是 Windows 16 色 VGA（`#000000 #800000 #008000 #808000 #000080 #800080 #008080 #C0C0C0 #808080 #FF0000 #00FF00 #FFFF00 #0000FF #FF00FF #00FFFF #FFFFFF`） | **高对比直觉**：白底、关键字加粗、色少而饱和 |
| **Claude Code** | `dark` / `light`（另有 daltonized、ANSI 变体） | 暖中性底 + 陶土橙 `#D77757`；用户消息蓝 `#7AB4E8`；转圈蓝 `#6598FF`；警告 `#FABE04`；品牌色 `#D97757 #6A9BCC #788C5D #141413 #FAF9F5 #B0AEA5 #E8E6DC` | **暖调中性**：不刺眼、长时间读不累，橙是唯一强调 |
| **Codex CLI** | 内置 32 套 TextMate 主题，`/theme` 切换，无唯一默认黑/白 | 走 `.tmTheme`，不自带固定 hex | **TUI 克制感**：无渐变、无阴影、1px 实线、单色强调、等宽优先 |

> 为什么它们都不是纯灰阶：语法高亮至少要有 4 个可区分的类别（关键字 / 字符串 / 类型 / 注释）。纯灰阶只能靠明度拉开，长时间看容易疲劳、也难一眼分类型。所以「抄黑白」抄的是**灰阶层级和克制感**，不是「没有颜色」。

另外两个关键结论：

1. **层级只靠「亮度差 + 1px 边框」**，不靠阴影。VS Code 外框比编辑面暗一档（`#181818` vs `#1F1F1F`），浅色反过来（`#F8F8F8` vs `#FFFFFF`）。
2. **文字对比度是全套的地基**：VS Code 深色正文 `#CCCCCC` on `#1F1F1F` ≈ **10.2:1**，次要 `#9D9D9D` ≈ **6.2:1**，行号 `#6E7681` ≈ **3.6:1**（只做装饰）。浅色 `#3B3B3B` on `#FFFFFF` ≈ **11.2:1**，次要 `#616161` ≈ **6.2:1**。

---

## 2. 你项目现在的接口（改哪里）

| 位置 | 现状 | 改法 |
|---|---|---|
| `src/app/globals.css` L13–80 | `:root,.dark` + `.light` 两段 CSS 变量 | **只换值**，变量名不动 |
| `src/lib/monaco-config.ts` L26–140 | `defineEditorThemes()` 里 `leazy-dark` / `leazy-light` | **只换 rules/colors 的值**，键名不动 |
| `tailwind.config.ts` | 颜色全部映射到 `var(--*)` ✅ | 不用改；但 `boxShadow.panel/menu/float` 里硬编码了 rgba 黑，浅色模式偏重，建议一并变量化 |
| `AppShell.tsx` / `EditorPane.tsx` | 切 `<html class="dark|light">`、按 theme 选 Monaco 主题 | **不要改** |

也就是说：这两套色板落下去，全局（含 Tailwind 类）自动生效，组件一行都不用动。

---

## 3. 色板总览（详细值见 §4，提示词里自带）

- **深色**：`#181818` 外框 → `#1F1F1F` 编辑面 → `#252526` 浮层，文字 `#CCCCCC`，边界 `#2B2B2B`
- **浅色**：`#F8F8F8` 外框 → `#FFFFFF` 编辑面 → `#F3F3F3` 浮层，文字 `#3B3B3B`，边界 `#E5E5E5`
- **强调色二选一**：默认暖橙（保留 Leazy 现有品牌，最接近 Claude Code 气质）；或 VS Code 蓝（最正统）
- **链接固定蓝**（`#4DAAFC` / `#005FB8`），不跟强调色走 —— 蓝色=可点击是跨 IDE 的肌肉记忆
- **语法高亮**用 VS Code 官方 token 色，深色 12 色 / 浅色 12 色

---

## 4. 提示词正文（复制这一段给 AI）

```text
# 任务
把 Leazy IDE 的界面和代码编辑器升级为统一的「深色 + 浅色」双主题系统，严格按下面给出的色板实现。
这是纯样式改造：不得改变布局、组件结构、交互逻辑、依赖，也不得新增 npm 包。

# 工程上下文
- 技术栈：Electron + Next.js(App Router) + Tailwind + Monaco。
- 设计 token 集中在 src/app/globals.css：`:root, .dark { ... }` 是深色（默认），`.light { ... }` 是浅色。
- Tailwind（tailwind.config.ts）已把颜色全部映射到 `var(--*)`，所以改 CSS 变量即可全局生效。
- Monaco 主题在 src/lib/monaco-config.ts 的 `defineEditorThemes()`：`leazy-dark` / `leazy-light`；`EditorPane.tsx` 按 theme 选主题名。
- 主题状态在 AppShell.tsx，通过 `<html class="dark|light">` 切换并已持久化。这套机制不要动。

# 设计基准
- 骨架抄 VS Code Dark Modern / Light Modern：三档灰阶 + 单一强调色 + 完整语义色。
- 气质取 Claude Code：暖中性、低刺激、橙是唯一强调。
- 对比度直觉取 Dev-C++：白底高对比、字要一眼看清。
- 克制感取 Codex TUI：无渐变、无装饰性阴影、边界 1px 实线。

# 硬性规则
1. 深色不用纯黑 #000000 做大面积背景；浅色不用纯灰做编辑面（编辑面允许 #FFFFFF，但外框必须降一档到 #F8F8F8）。
2. 层级只靠「亮度差 + 1px 边框」，除浮层（菜单/弹窗/提示）外不用阴影表达层级。
3. 对比度：正文 ≥ 7:1，次要文字 ≥ 4.5:1，行号/占位符/图标 ≥ 3:1。改完必须自检。
4. 强调色只用于：焦点环、主按钮、活动标签指示条、光标、当前项指示点。不要用它做正文、大色块、图标底色。
5. 链接固定蓝色语义：深色 #4DAAFC，浅色 #005FB8，不跟强调色走。
6. 语义色（error / warn / ok）不得被强调色替换；错误状态不能只靠颜色区分，必须配图标或文字。
7. 同名 token 在深/浅两套里角色必须完全一致；`:root` 与 `.dark` 取同值。
8. 组件文件里不允许出现新的字面 hex，一律走 var(--*)。
9. 圆角、间距、字号、字体栈不动。
10. Monaco 与全局 token 必须同步：同一个颜色两处出现就要一致，改一处不改另一处视为 bug。

# 色板 A：界面 token（写进 src/app/globals.css）
| CSS 变量 | 深色 | 浅色 | 角色 |
|---|---|---|---|
| --bg-base | #1F1F1F | #FFFFFF | 编辑面 / 主内容底 |
| --bg-panel | #181818 | #F8F8F8 | 侧栏 / 标题栏 / 状态栏 / 面板 |
| --bg-elevated | #252526 | #F3F3F3 | 浮层 / 菜单 / 输入框 |
| --bg-hover | rgba(255,255,255,0.06) | rgba(0,0,0,0.045) | hover 底 |
| --bg-active | rgba(255,255,255,0.10) | rgba(0,0,0,0.075) | 选中 / 按下 |
| --line | #2B2B2B | #E5E5E5 | 主边框 / 分隔线 |
| --line-subtle | #232323 | #EEEEEE | 次级分隔 |
| --fg | #CCCCCC | #3B3B3B | 正文 |
| --fg-muted | #9D9D9D | #616161 | 次要文字 |
| --fg-subtle | #6E7681 | #767676 | 弱文字 / 行号 / 占位符 |
| --accent | #D97757 | #B45309 | 强调（方案 A 暖橙） |
| --accent-hover | #E08C70 | #9A4608 | 强调 hover |
| --accent-fg | #1A0F0B | #FFFFFF | 强调底上的文字 |
| --accent-soft | rgba(217,119,87,0.14) | rgba(180,83,9,0.10) | 选中底 / 焦点底 |
| --ring | rgba(217,119,87,0.55) | rgba(180,83,9,0.45) | 焦点环 |
| --danger | #F85149 | #C72E0F | 错误 |
| --warn | #CCA700 | #BF8803 | 警告 |
| --ok | #3FB950 | #1F883D | 成功 |
| --flow-idle | #6E7681 | #767676 | 流程未开始 |
| --flow-active | #D97757 | #B45309 | 流程进行中 |
| --flow-done | #3FB950 | #1F883D | 流程完成 |
| --flow-error | #F85149 | #C72E0F | 流程出错 |
| --shadow-soft | rgba(0,0,0,0.55) | rgba(15,15,12,0.16) | 浮层阴影 |

强调色备选方案 B（VS Code 蓝，最正统）：只替换 4 个值，其余不动 →
深色 --accent #0078D4 / --accent-hover #026EC1 / --accent-fg #FFFFFF / --accent-soft rgba(0,120,212,0.16) / --ring rgba(0,120,212,0.55)
浅色 --accent #005FB8 / --accent-hover #0258A8 / --accent-fg #FFFFFF / --accent-soft rgba(0,95,184,0.10) / --ring rgba(0,95,184,0.45)

# 色板 B：Monaco 编辑器颜色（defineTheme 的 colors，键名保持现有）
| 键 | 深色 | 浅色 |
|---|---|---|
| editor.background | #1F1F1F | #FFFFFF |
| editor.foreground | #CCCCCC | #3B3B3B |
| editorLineNumber.foreground | #6E7681 | #6E7681 |
| editorLineNumber.activeForeground | #CCCCCC | #1F1F1F |
| editorGutter.background | #1F1F1F | #FFFFFF |
| editor.lineHighlightBackground | #FFFFFF0A | #0000000A |
| editor.selectionBackground | #264F78 | #ADD6FF |
| editor.inactiveSelectionBackground | #264F7866 | #E5EBF1 |
| editorCursor.foreground | #D97757 | #B45309 |
| editorIndentGuide.background1 | #2B2B2B | #D3D3D3 |
| editorIndentGuide.activeBackground1 | #4B4B4B | #939393 |
| editorBracketMatch.background | #D977571F | #B4530914 |
| editorBracketMatch.border | #D9775766 | #B4530955 |
| editorWidget.background | #252526 | #F3F3F3 |
| editorWidget.border | #303031 | #E5E5E5 |
| editorSuggestWidget.background | #252526 | #F3F3F3 |
| editorSuggestWidget.border | #303031 | #E5E5E5 |
| editorSuggestWidget.selectedBackground | #37373D | #E8E8E8 |
| editorHoverWidget.background | #252526 | #F3F3F3 |
| editorHoverWidget.border | #303031 | #E5E5E5 |
| editor.findMatchBackground | #9E6A03 | #FFE08A |
| editor.findMatchHighlightBackground | #BB800966 | #FFE08A80 |
| scrollbarSlider.background | #6E768133 | #6E76814D |
| scrollbarSlider.hoverBackground | #6E768155 | #6E768180 |
| scrollbarSlider.activeBackground | #6E768177 | #6E7681A6 |
| minimap.background | #1F1F1F | #FFFFFF |
| menu.background | #252526 | #F3F3F3 |
| menu.foreground | #CCCCCC | #3B3B3B |
| menu.selectionBackground | #37373D | #E8E8E8 |
| menu.border | #303031 | #E5E5E5 |
| quickInput.background | #252526 | #F3F3F3 |
| quickInput.foreground | #CCCCCC | #3B3B3B |
| list.hoverBackground | #FFFFFF0A | #0000000A |
| list.activeSelectionBackground | #37373D | #E8E8E8 |
| list.inactiveSelectionBackground | #FFFFFF0A | #0000000A |
| editor.linkForeground | #4DAAFC | #005FB8 |

# 色板 C：语法高亮（defineTheme 的 rules，键名保持现有并按需补全）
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
| delimiter | #CCCCCC | #000000 | — |
| predefined | #4EC9B0 | #267F99 | — |
| invalid | #F44747 | #CD3131 | — |

（规则说明：Monaco 按前缀匹配，`keyword` 覆盖所有 `keyword.*`，因此 `keyword.control` 写在后面即可覆盖控制流关键字。）

# 可选变体（默认不做，作为注释留一行说明即可）
- 纸感浅色（中文长时间阅读更舒服）：--bg-base #FAFAF9、--bg-panel #F2F2EE、--bg-elevated #EAEAE4
- AMOLED 深色（OLED 省电）：--bg-base #0A0A0A、--bg-panel #000000、--bg-elevated #171717
- 纯灰阶（仅在用户明确要求「不要任何色相」时启用）：accent #C8C8C8，语法保留明度差 —— comment #8A8A8A / string #C0C0C0 / keyword #D0D0D0 / type #A8A8A8 / function #D8D8D8 / number #BEBEBE。注意此模式可辨识度明显下降。

# 实施步骤
1. 改 src/app/globals.css 两段变量（先深色后浅色），保持变量名与顺序。
2. 把 tailwind.config.ts 里 boxShadow 的硬编码 rgba 换成 var(--shadow-*)，让浅色模式阴影变轻。
3. 改 src/lib/monaco-config.ts 的 rules 与 colors：键名不变，只改值；缺的 token 按色板 C 补。
4. 全文搜索残留的 hex（`#` 后跟 3/6 位）和 `rgb(`/`rgba(` 字面量，组件里的改成 var(--*)。
5. 跑 `npm run typecheck` 与 `npm run lint`，必须零新增报错。
6. 目视验收：深/浅各看一遍文件树、多标签编辑器、命令行面板、菜单、搜索框、Focus 环。
7. 对比度自检：正文、次要文字、行号、链接各测一对，把结果列成表。

# 交付物
1. 改动文件清单（文件 + 行区间 + 一句话原因）。
2. 两段最终的 CSS 变量块（深/浅）完整贴出。
3. Monaco 两套主题的 rules/colors 最终代码。
4. 对比度自检表（4 行：正文 / 次要 / 行号 / 链接，各给 对比度值 和 是否达标）。
5. 一张「深色 vs 浅色」的并排说明（哪些颜色是刻意反相的）。
不要贴无关的重构 diff，不要顺手改业务逻辑。
```

---

## 5. 人工验收清单

改完自己扫一遍，只要有一条不过就退回去。

- [ ] 深色下编辑器、侧栏、状态栏是**三档亮度**，不是一片同色
- [ ] 浅色下外框比编辑面**暗**，而不是一样白
- [ ] 切换主题后 Monaco 高亮立刻跟着变（不需要刷新）
- [ ] 刷新后主题保持（已有持久化）
- [ ] 焦点环在深/浅两种底上都看得见
- [ ] 菜单/补全弹窗在浅色下没有「脏灰」或硬黑阴影
- [ ] 语法高亮里注释、字符串、类型、关键字**四类一眼可分**
- [ ] 错误行、警告行、diff 增删在两种模式下都不刺眼

---

## 6. 资料来源

- VS Code 官方主题源文件（本文全部 VS Code 色值取自这里）：[dark_modern.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_modern.json)、[light_modern.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_modern.json)、[dark_vs.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_vs.json)、[light_vs.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_vs.json)、[dark_plus.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_plus.json)、[light_plus.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_plus.json)
- VS Code 主题变量口径：[Theme Color 文档](https://code.visualstudio.com/api/references/theme-color)
- Dev-C++ 白底默认与设置入口（16 色调色托盘、Classic/Twilight 预设）：[Dev-C++ 自定义主题颜色解析](https://ask.csdn.net/questions/9095762)、[Dev-C++ 代码配色](https://blog.csdn.net/m0_59867556/article/details/130639784)
- Claude Code 语义色（社区从二进制提取，非官方文档）：[ClaudeCode 主题常量](https://pkg.go.dev/github.com/jrniemiec/lore/tui)、[Anthropic 品牌色板](https://github.com/mundizzle/claude-theme)
- Codex CLI 主题机制（内置 tmTheme、`/theme` 切换）：[openai/codex](https://github.com/openai/codex)、[awesome-codex-themes](https://github.com/mcpso/awesome-codex-themes)
