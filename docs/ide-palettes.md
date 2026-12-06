# 主流 IDE / 主题的黑白配色库

> 全部色值取自**官方仓库源文件**（不是二手 blog、不是记忆）。抓取时间：2026-12-06。
> 分两类：**A. IDE 自己的默认主题**（VS Code / JetBrains / Zed / Dev-C++），**B. 跨 IDE 通用调色板**（Nord / Catppuccin）。

---

## 速查表

| 方案 | 深色编辑面 | 浅色编辑面 | 强调色 | 一句话气质 |
|---|---|---|---|---|
| **VS Code** Dark/Light Modern | `#1F1F1F` | `#FFFFFF` | `#0078D4` / `#005FB8` | 最正统的「黑白」基准 |
| **JetBrains Darcula** | `#282828` | （见 Light.xml） | `#2F65CA` | 深灰蓝、层级最丰富 |
| **Zed** One Dark / One Light | `#282C33` | `#FAFAFA` | `#74ADE8` / `#5C78E2` | 现代、语法色克制 |
| **Nord** | `#2E3440` | `#ECEFF4` | `#88C0D0` | 冷调极简、低饱和 |
| **Catppuccin** Mocha / Latte | `#1E1E2E` | `#EFF1F5` | `#CBA6F7` / `#8839EF` | 柔和、低对比、好看不累 |
| **Dev-C++** 默认 | Twilight 预设 | `#FFFFFF` | 16 色 VGA 托盘 | 白底黑字、高对比 |

---

## A. IDE 默认主题

### 1. VS Code — Dark Modern / Light Modern

| 角色 | 深色 | 浅色 |
|---|---|---|
| 编辑面 | `#1F1F1F` | `#FFFFFF` |
| 外框（侧栏/标题栏/状态栏/面板） | `#181818` | `#F8F8F8` |
| 浮层（菜单/输入框/下拉） | `#252526` | `#F3F3F3` |
| 主边框 | `#2B2B2B` | `#E5E5E5` |
| 浮层边框 / hover 控件 | `#303031` / `#3C3C3C` | `#CECECE` |
| 正文 | `#CCCCCC` | `#3B3B3B` |
| 次要文字 | `#9D9D9D` | `#616161` |
| 弱文字 / 行号 | `#6E7681` | `#767676` |
| 强调 / 焦点 | `#0078D4` | `#005FB8` |
| 链接 | `#4DAAFC` | `#005FB8` |
| 选中底 | `#264F78` | `#ADD6FF` |
| 错误 / 警告 / 成功 | `#F85149` / `#CCA700` / `#2EA043` | `#C72E0F` / `#BF8803` / `#2EA043` |

语法：深色 `keyword #569CD6`、`keyword.control #C586C0`、`string #CE9178`、`comment #6A9955`、`number #B5CEA8`、`type #4EC9B0`、`function #DCDCAA`、`variable #9CDCFE`、`constant #4FC1FF`
浅色：`keyword #0000FF`、`keyword.control #AF00DB`、`string #A31515`、`comment #008000`、`number #098658`、`type #267F99`、`function #795E26`、`variable #001080`、`constant #0070C1`

### 2. JetBrains Darcula

> 来自 `darcula.theme.json`。注意：语法高亮在另一个文件（`Darcula.icls` / Color Scheme 编辑器设置），本次未取，所以下表只有 UI 层。

| 角色 | 值 |
|---|---|
| UI 主背景 | `#3C3F41` |
| 编辑器背景 | `#282828` |
| 编辑器正文 | `#A0A0A0` |
| UI 正文 | `#BBBBBB` |
| 内容区（Content.background） | `#2B2B2B` |
| 输入框 / 表单背景 | `#45494A` |
| 分割线 / 菜单边框 | `#515151` |
| 对比边框 | `#323232` |
| 工具窗标题栏 | `#3B4754` |
| 选中底（Windows） | `#4B6EAF` |
| 选中底（默认） | `#2F65CA` |
| 链接 / 激活 | `#589DF6` |
| 聚焦边框 | `#466D94` / 描边 `#3D6185` |
| Tab 下划线 | `#4A88C7` |
| 滚动条 | `#3F4244` |
| 禁用文字 | `#777777` |
| 开关：开 / 关 | `#304C80` / `#FFFFFF29` |

### 3. Zed — One Dark / One Light

| 角色 | One Dark | One Light |
|---|---|---|
| 编辑面 | `#282C33` | `#FAFAFA` |
| 面板 / 表面 | `#2F343E` | `#EBEBEC` |
| 标题栏 / 状态栏 | `#3B414D` | `#DCDCDD` |
| 工具栏 | `#282C33` | `#FAFAFA` |
| 主边框 / 次级边框 | `#464B57` / `#363C46` | `#C9C9CA` / `#DFDFE0` |
| 正文 | `#DCE0E5` | `#242529` |
| 次要文字 | `#A9AFBC` | `#58585A` |
| 占位符 | `#878A98` | `#7E8086` |
| 强调文字（accent） | `#74ADE8` | `#5C78E2` |
| hover / active 底 | `#363C46` / `#454A56` | `#DFDFE0` / `#CACACA` |
| 行号 / 当前行号 | `#4E5A5F` / `#D0D4DA` | `#B4B4BB` / `#44454B` |
| 搜索命中 | `#74ADE866` | `#5C79E266` |

语法：
| token | One Dark | One Light |
|---|---|---|
| comment | `#5D636F` | `#A2A3A7` |
| keyword | `#B477CF` | `#A449AB` |
| string | `#A1C181` | `#649F57` |
| number | `#BF956A` | `#AD6E25` |
| type | `#6EB4BF` | `#3882B7` |
| function | `#73ADE9` | `#5B79E3` |
| variable | `#ACB2BE` | `#242529` |
| property | `#D07277` | `#D3604F` |
| constant | `#DFC184` | `#C18401` |

### 4. Dev-C++（默认白底）

Dev-C++ 没有主题文件，靠「工具 → 编辑器选项 → 语法」里手调，调色托盘就是 Windows 16 色 VGA：

| 名称 | 值 | 名称 | 值 |
|---|---|---|---|
| Black | `#000000` | White | `#FFFFFF` |
| Maroon | `#800000` | Silver | `#C0C0C0` |
| Green | `#008000` | Gray | `#808080` |
| Olive | `#808000` | Red | `#FF0000` |
| Navy | `#000080` | Lime | `#00FF00` |
| Purple | `#800080` | Yellow | `#FFFF00` |
| Teal | `#008080` | Blue | `#0000FF` |
| Fuchsia | `#FF00FF` | Aqua | `#00FFFF` |

默认范式：白底 `#FFFFFF` + 黑字 `#000000` + 关键字加粗（常配 Navy/Blue）。深色预设叫 **Twilight**。

---

## B. 跨 IDE 通用调色板

### 5. Nord（16 色，官方）

| 变量 | 值 | 变量 | 值 |
|---|---|---|---|
| nord0 | `#2E3440` | nord8 | `#88C0D0` |
| nord1 | `#3B4252` | nord9 | `#81A1C1` |
| nord2 | `#434C5E` | nord10 | `#5E81AC` |
| nord3 | `#4C566A` | nord11 | `#BF616A` |
| nord4 | `#D8DEE9` | nord12 | `#D08770` |
| nord5 | `#E5E9F0` | nord13 | `#EBCB8B` |
| nord6 | `#ECEFF4` | nord14 | `#A3BE8C` |
| nord7 | `#8FBCBB` | nord15 | `#B48EAD` |

用法约定（官方定义）：nord0 底 / nord1-2 浮层 / nord3 注释 / nord4 正文 / nord8 强调 / nord11 错误 / nord13 警告 / nord14 成功。

### 6. Catppuccin — Mocha（深）/ Latte（浅）

| 角色 | Mocha | Latte |
|---|---|---|
| base（编辑面） | `#1E1E2E` | `#EFF1F5` |
| mantle | `#181825` | `#E6E9EF` |
| crust | `#11111B` | `#DCE0E8` |
| surface0 / 1 / 2 | `#313244` / `#45475A` / `#585B70` | `#CCD0DA` / `#BCC0CC` / `#ACB0BE` |
| overlay0 | `#6C7086` | `#9CA0B0` |
| text | `#CDD6F4` | `#4C4F69` |
| subtext1 / 0 | `#BAC2DE` / `#A6ADC8` | `#5C5F77` / `#6C6F85` |
| mauve（主强调） | `#CBA6F7` | `#8839EF` |
| blue | `#89B4FA` | `#1E66F5` |
| peach | `#FAB387` | `#FE640B` |
| green | `#A6E3A1` | `#40A02B` |
| red | `#F38BA8` | `#D20F39` |
| yellow | `#F9E2AF` | `#DF8E1D` |

---

## 选哪套？按你的目标

| 你要的效果 | 选 | 理由 |
|---|---|---|
| 「就是标准 IDE 模样」 | VS Code Modern | 用户认知成本最低，token 最全 |
| 深色要有层次、不冷 | Darcula | `#3C3F41` / `#282828` / `#2B2B2B` 三档，蓝调边框 |
| 现代、成对、语法不刺眼 | Zed One | Dark/Light 严格对称，颜色更收敛 |
| 冷调极简、干净 | Nord | 16 色就够，饱和度低 |
| 柔和、长时间看不累 | Catppuccin | 低对比、带一点紫调 |
| 复古白底、高对比 | Dev-C++ 范式 | 白底 + 16 色，像回到 Turbo C |
| 纸感暖白（中文友好） | 无现成 IDE 默认 | 建议在 VS Code Light 上把编辑面换成 `#FAFAF9` 一类米白 |

---

## 来源

- VS Code：[dark_modern.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_modern.json)、[light_modern.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_modern.json)、[dark_vs.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_vs.json)、[light_vs.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_vs.json)、[dark_plus.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/dark_plus.json)、[light_plus.json](https://raw.githubusercontent.com/microsoft/vscode/main/extensions/theme-defaults/themes/light_plus.json)
- JetBrains：[darcula.theme.json](https://raw.githubusercontent.com/JetBrains/intellij-community/master/platform/platform-resources/src/themes/darcula.theme.json)（同目录有 `Light.xml` / `intellijlaf.theme.json` 对应浅色）
- Zed：[one.json](https://raw.githubusercontent.com/zed-industries/zed/main/assets/themes/one/one.json)（One Dark + One Light 同文件）
- Nord：[nord.css](https://raw.githubusercontent.com/nordtheme/nord/develop/src/nord.css)
- Catppuccin：[palette.json](https://raw.githubusercontent.com/catppuccin/palette/main/palette.json)（v1.8.0，四套：Latte / Frappé / Macchiato / Mocha）
- Dev-C++：[自定义主题颜色解析](https://ask.csdn.net/questions/9095762)、[代码配色教程](https://blog.csdn.net/m0_59867556/article/details/130639784)
