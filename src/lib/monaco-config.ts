import { loader } from '@monaco-editor/react'
import type * as Monaco from 'monaco-editor'
import {
  extractPathFragment,
  matchWorkspacePaths,
  snippetsForLanguage,
} from './monaco-snippets'
import { getActiveLocale, translate } from '@/i18n/translate'

type MonacoApi = typeof Monaco

if (typeof window !== 'undefined') {
  loader.config({ paths: { vs: '/monaco-editor/min/vs' } })
}

/** 当前工作区相对路径列表，供 import 路径补全使用。 */
let workspaceFiles: string[] = []

/** 由 AppShell 在工作区变化时调用，更新路径补全数据源。 */
export function registerWorkspaceFiles(files: string[]): void {
  workspaceFiles = files
}

let registered = false

type ThemeRules = Monaco.editor.ITokenThemeRule[]
type ThemeColors = Record<string, string>

const DARK_RULES: ThemeRules = [
  { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
  { token: 'keyword', foreground: '569CD6' },
  { token: 'keyword.control', foreground: 'C586C0' },
  { token: 'storage', foreground: '569CD6' },
  { token: 'string', foreground: 'CE9178' },
  { token: 'regexp', foreground: 'D16969' },
  { token: 'number', foreground: 'B5CEA8' },
  { token: 'constant', foreground: '4FC1FF' },
  { token: 'constant.language', foreground: '569CD6' },
  { token: 'type', foreground: '4EC9B0' },
  { token: 'type.identifier', foreground: '4EC9B0' },
  { token: 'function', foreground: 'DCDCAA' },
  { token: 'variable', foreground: '9CDCFE' },
  { token: 'tag', foreground: '569CD6' },
  { token: 'attribute.name', foreground: '9CDCFE' },
  { token: 'delimiter', foreground: 'CCCCCC' },
  { token: 'predefined', foreground: '4EC9B0' },
  { token: 'invalid', foreground: 'F44747' },
]

const LIGHT_RULES: ThemeRules = [
  { token: 'comment', foreground: '008000', fontStyle: 'italic' },
  { token: 'keyword', foreground: '0000FF' },
  { token: 'keyword.control', foreground: 'AF00DB' },
  { token: 'storage', foreground: '0000FF' },
  { token: 'string', foreground: 'A31515' },
  { token: 'regexp', foreground: '811F3F' },
  { token: 'number', foreground: '098658' },
  { token: 'constant', foreground: '0070C1' },
  { token: 'constant.language', foreground: '0000FF' },
  { token: 'type', foreground: '267F99' },
  { token: 'type.identifier', foreground: '267F99' },
  { token: 'function', foreground: '795E26' },
  { token: 'variable', foreground: '001080' },
  { token: 'tag', foreground: '800000' },
  { token: 'attribute.name', foreground: 'E50000' },
  { token: 'delimiter', foreground: '000000' },
  { token: 'predefined', foreground: '267F99' },
  { token: 'invalid', foreground: 'CD3131' },
]

const DARK_DARCULA_RULES: ThemeRules = DARK_RULES.map((rule) =>
  rule.token === 'delimiter' ? { ...rule, foreground: 'BBBBBB' } : rule,
)

const SOLARIZED_RULES: ThemeRules = [
  { token: 'comment', foreground: '586E75', fontStyle: 'italic' },
  { token: 'keyword', foreground: '859900' },
  { token: 'keyword.control', foreground: '859900' },
  { token: 'storage', foreground: '859900' },
  { token: 'string', foreground: '2AA198' },
  { token: 'regexp', foreground: '2AA198' },
  { token: 'number', foreground: 'D33682' },
  { token: 'constant', foreground: '6C71C4' },
  { token: 'constant.language', foreground: '6C71C4' },
  { token: 'type', foreground: 'B58900' },
  { token: 'type.identifier', foreground: 'B58900' },
  { token: 'function', foreground: '268BD2' },
  { token: 'variable', foreground: 'B58900' },
  { token: 'tag', foreground: '268BD2' },
  { token: 'attribute.name', foreground: 'B58900' },
  { token: 'delimiter', foreground: '839496' },
  { token: 'predefined', foreground: 'CB4B16' },
  { token: 'invalid', foreground: 'DC322F' },
]

const ONE_RULES: ThemeRules = [
  { token: 'comment', foreground: '5C6370', fontStyle: 'italic' },
  { token: 'keyword', foreground: 'C678DD' },
  { token: 'keyword.control', foreground: 'C678DD' },
  { token: 'storage', foreground: 'C678DD' },
  { token: 'string', foreground: '98C379' },
  { token: 'regexp', foreground: '98C379' },
  { token: 'number', foreground: 'D19A66' },
  { token: 'constant', foreground: 'D19A66' },
  { token: 'constant.language', foreground: 'D19A66' },
  { token: 'type', foreground: 'E5C07B' },
  { token: 'type.identifier', foreground: 'E5C07B' },
  { token: 'function', foreground: '61AFEF' },
  { token: 'variable', foreground: 'E06C75' },
  { token: 'tag', foreground: 'E06C75' },
  { token: 'attribute.name', foreground: 'D19A66' },
  { token: 'delimiter', foreground: 'ABB2BF' },
  { token: 'predefined', foreground: '56B6C2' },
  { token: 'invalid', foreground: 'E06C75' },
]

const DARK_COLORS: ThemeColors = {
  'editor.background': '#1F1F1F',
  'editor.foreground': '#CCCCCC',
  'editorLineNumber.foreground': '#6E7681',
  'editorLineNumber.activeForeground': '#CCCCCC',
  'editorGutter.background': '#1F1F1F',
  'editor.lineHighlightBackground': '#FFFFFF0A',
  'editor.selectionBackground': '#264F78',
  'editor.inactiveSelectionBackground': '#264F7866',
  'editorCursor.foreground': '#D97757',
  'editorIndentGuide.background1': '#2B2B2B',
  'editorIndentGuide.activeBackground1': '#4B4B4B',
  'editorBracketMatch.background': '#D977571F',
  'editorBracketMatch.border': '#D9775766',
  'editorWidget.background': '#252526',
  'editorWidget.border': '#303031',
  'editorSuggestWidget.background': '#252526',
  'editorSuggestWidget.border': '#303031',
  'editorSuggestWidget.selectedBackground': '#37373D',
  'editorHoverWidget.background': '#252526',
  'editorHoverWidget.border': '#303031',
  'editor.findMatchBackground': '#9E6A03',
  'editor.findMatchHighlightBackground': '#BB800966',
  'scrollbarSlider.background': '#6E768133',
  'scrollbarSlider.hoverBackground': '#6E768155',
  'scrollbarSlider.activeBackground': '#6E768177',
  'minimap.background': '#1F1F1F',
  'menu.background': '#252526',
  'menu.foreground': '#CCCCCC',
  'menu.selectionBackground': '#37373D',
  'menu.border': '#303031',
  'quickInput.background': '#252526',
  'quickInput.foreground': '#CCCCCC',
  'list.hoverBackground': '#FFFFFF0A',
  'list.activeSelectionBackground': '#37373D',
  'list.inactiveSelectionBackground': '#FFFFFF0A',
  'editor.linkForeground': '#4DAAFC',
}

const LIGHT_COLORS: ThemeColors = {
  'editor.background': '#FFFFFF',
  'editor.foreground': '#3B3B3B',
  'editorLineNumber.foreground': '#6E7681',
  'editorLineNumber.activeForeground': '#1F1F1F',
  'editorGutter.background': '#FFFFFF',
  'editor.lineHighlightBackground': '#0000000A',
  'editor.selectionBackground': '#ADD6FF',
  'editor.inactiveSelectionBackground': '#E5EBF1',
  'editorCursor.foreground': '#B45309',
  'editorIndentGuide.background1': '#D3D3D3',
  'editorIndentGuide.activeBackground1': '#939393',
  'editorBracketMatch.background': '#B4530914',
  'editorBracketMatch.border': '#B4530955',
  'editorWidget.background': '#F3F3F3',
  'editorWidget.border': '#E5E5E5',
  'editorSuggestWidget.background': '#F3F3F3',
  'editorSuggestWidget.border': '#E5E5E5',
  'editorSuggestWidget.selectedBackground': '#E8E8E8',
  'editorHoverWidget.background': '#F3F3F3',
  'editorHoverWidget.border': '#E5E5E5',
  'editor.findMatchBackground': '#FFE08A',
  'editor.findMatchHighlightBackground': '#FFE08A80',
  'scrollbarSlider.background': '#6E76814D',
  'scrollbarSlider.hoverBackground': '#6E768180',
  'scrollbarSlider.activeBackground': '#6E7681A6',
  'minimap.background': '#FFFFFF',
  'menu.background': '#F3F3F3',
  'menu.foreground': '#3B3B3B',
  'menu.selectionBackground': '#E8E8E8',
  'menu.border': '#E5E5E5',
  'quickInput.background': '#F3F3F3',
  'quickInput.foreground': '#3B3B3B',
  'list.hoverBackground': '#0000000A',
  'list.activeSelectionBackground': '#E8E8E8',
  'list.inactiveSelectionBackground': '#0000000A',
  'editor.linkForeground': '#005FB8',
}

const BLUE_DARK_COLORS: ThemeColors = {
  ...DARK_COLORS,
  'editorCursor.foreground': '#0078D4',
  'editorBracketMatch.background': '#0078D41F',
  'editorBracketMatch.border': '#0078D466',
}

const BLUE_LIGHT_COLORS: ThemeColors = {
  ...LIGHT_COLORS,
  'editorCursor.foreground': '#005FB8',
  'editorBracketMatch.background': '#005FB814',
  'editorBracketMatch.border': '#005FB855',
}

const PAPER_LIGHT_COLORS: ThemeColors = {
  ...LIGHT_COLORS,
  'editor.background': '#FAFAF9',
  'editorGutter.background': '#FAFAF9',
  'minimap.background': '#FAFAF9',
  'editorWidget.background': '#F2F2EE',
  'editorSuggestWidget.background': '#F2F2EE',
  'editorHoverWidget.background': '#F2F2EE',
  'menu.background': '#F2F2EE',
  'quickInput.background': '#F2F2EE',
}

const DARCULA_DARK_COLORS: ThemeColors = {
  'editor.background': '#282828',
  'editor.foreground': '#C0C0C0',
  'editorLineNumber.foreground': '#6E6E6E',
  'editorLineNumber.activeForeground': '#D0D0D0',
  'editorGutter.background': '#282828',
  'editor.lineHighlightBackground': '#FFFFFF08',
  'editor.selectionBackground': '#4B6EAF',
  'editor.inactiveSelectionBackground': '#3A3D41',
  'editorCursor.foreground': '#C0C0C0',
  'editorIndentGuide.background1': '#3A3D41',
  'editorIndentGuide.activeBackground1': '#555555',
  'editorBracketMatch.background': '#4A88C71F',
  'editorBracketMatch.border': '#4A88C766',
  'editorWidget.background': '#3C3F41',
  'editorWidget.border': '#515151',
  'editorSuggestWidget.background': '#3C3F41',
  'editorSuggestWidget.border': '#515151',
  'editorSuggestWidget.selectedBackground': '#4C5052',
  'editorHoverWidget.background': '#3C3F41',
  'editorHoverWidget.border': '#515151',
  'editor.findMatchBackground': '#3D6185',
  'editor.findMatchHighlightBackground': '#589DF640',
  'scrollbarSlider.background': '#6E6E6E33',
  'scrollbarSlider.hoverBackground': '#6E6E6E66',
  'scrollbarSlider.activeBackground': '#6E6E6E99',
  'minimap.background': '#282828',
  'menu.background': '#3C3F41',
  'menu.foreground': '#BBBBBB',
  'menu.selectionBackground': '#4B6EAF',
  'menu.border': '#515151',
  'quickInput.background': '#3C3F41',
  'quickInput.foreground': '#BBBBBB',
  'list.hoverBackground': '#4C5052',
  'list.activeSelectionBackground': '#4B6EAF',
  'list.activeSelectionForeground': '#FFFFFF',
  'list.inactiveSelectionBackground': '#4C5052',
  'editor.linkForeground': '#589DF6',
}

const INTELLIJ_LIGHT_COLORS: ThemeColors = {
  'editor.background': '#FFFFFF',
  'editor.foreground': '#000000',
  'editorLineNumber.foreground': '#999999',
  'editorLineNumber.activeForeground': '#000000',
  'editorGutter.background': '#FFFFFF',
  'editor.lineHighlightBackground': '#00000008',
  'editor.selectionBackground': '#A9C9F5',
  'editor.inactiveSelectionBackground': '#EBECF0',
  'editorCursor.foreground': '#000000',
  'editorIndentGuide.background1': '#D1D1D1',
  'editorIndentGuide.activeBackground1': '#B0B0B0',
  'editorBracketMatch.background': '#3574F01A',
  'editorBracketMatch.border': '#3574F055',
  'editorWidget.background': '#FFFFFF',
  'editorWidget.border': '#D1D1D1',
  'editorSuggestWidget.background': '#FFFFFF',
  'editorSuggestWidget.border': '#D1D1D1',
  'editorSuggestWidget.selectedBackground': '#EDF5FC',
  'editorHoverWidget.background': '#F7F7F7',
  'editorHoverWidget.border': '#D1D1D1',
  'editor.findMatchBackground': '#FFD042B3',
  'editor.findMatchHighlightBackground': '#FFD04259',
  'scrollbarSlider.background': '#73737333',
  'scrollbarSlider.hoverBackground': '#73737366',
  'scrollbarSlider.activeBackground': '#73737399',
  'minimap.background': '#FFFFFF',
  'menu.background': '#FFFFFF',
  'menu.foreground': '#000000',
  'menu.selectionBackground': '#2675BF',
  'menu.border': '#D1D1D1',
  'quickInput.background': '#FFFFFF',
  'quickInput.foreground': '#000000',
  'list.hoverBackground': '#EDF5FC',
  'list.activeSelectionBackground': '#2675BF',
  'list.activeSelectionForeground': '#FFFFFF',
  'list.inactiveSelectionBackground': '#D5D5D5',
  'editor.linkForeground': '#2470B3',
}

const SOLARIZED_DARK_COLORS: ThemeColors = {
  ...DARK_COLORS,
  'editor.background': '#002B36',
  'editor.foreground': '#839496',
  'editorLineNumber.foreground': '#586E75',
  'editorLineNumber.activeForeground': '#93A1A1',
  'editorGutter.background': '#002B36',
  'editor.lineHighlightBackground': '#07364280',
  'editor.selectionBackground': '#268BD240',
  'editor.inactiveSelectionBackground': '#268BD220',
  'editorCursor.foreground': '#93A1A1',
  'editorIndentGuide.background1': '#073642',
  'editorIndentGuide.activeBackground1': '#12505E',
  'editorBracketMatch.background': '#268BD21A',
  'editorBracketMatch.border': '#268BD255',
  'editorWidget.background': '#073642',
  'editorWidget.border': '#12505E',
  'editorSuggestWidget.background': '#073642',
  'editorSuggestWidget.border': '#12505E',
  'editorSuggestWidget.selectedBackground': '#0A4250',
  'editorHoverWidget.background': '#073642',
  'editorHoverWidget.border': '#12505E',
  'editor.findMatchBackground': '#B5890055',
  'editor.findMatchHighlightBackground': '#B5890033',
  'scrollbarSlider.background': '#93A1A133',
  'scrollbarSlider.hoverBackground': '#93A1A166',
  'scrollbarSlider.activeBackground': '#93A1A199',
  'minimap.background': '#002B36',
  'menu.background': '#073642',
  'menu.foreground': '#93A1A1',
  'menu.selectionBackground': '#268BD2',
  'menu.border': '#12505E',
  'quickInput.background': '#073642',
  'quickInput.foreground': '#93A1A1',
  'list.hoverBackground': '#0A4250',
  'list.activeSelectionBackground': '#268BD2',
  'list.activeSelectionForeground': '#FFFFFF',
  'list.inactiveSelectionBackground': '#0A4250',
  'editor.linkForeground': '#268BD2',
}

const SOLARIZED_LIGHT_COLORS: ThemeColors = {
  ...LIGHT_COLORS,
  'editor.background': '#FDF6E3',
  'editor.foreground': '#586E75',
  'editorLineNumber.foreground': '#93A1A1',
  'editorLineNumber.activeForeground': '#586E75',
  'editorGutter.background': '#FDF6E3',
  'editor.lineHighlightBackground': '#EEE8D580',
  'editor.selectionBackground': '#268BD233',
  'editor.inactiveSelectionBackground': '#268BD21A',
  'editorCursor.foreground': '#586E75',
  'editorIndentGuide.background1': '#EEE8D5',
  'editorIndentGuide.activeBackground1': '#D9D1BB',
  'editorBracketMatch.background': '#268BD21A',
  'editorBracketMatch.border': '#268BD255',
  'editorWidget.background': '#EEE8D5',
  'editorWidget.border': '#D9D1BB',
  'editorSuggestWidget.background': '#EEE8D5',
  'editorSuggestWidget.border': '#D9D1BB',
  'editorSuggestWidget.selectedBackground': '#E4DDC9',
  'editorHoverWidget.background': '#EEE8D5',
  'editorHoverWidget.border': '#D9D1BB',
  'editor.findMatchBackground': '#B5890040',
  'editor.findMatchHighlightBackground': '#B5890026',
  'scrollbarSlider.background': '#93A1A133',
  'scrollbarSlider.hoverBackground': '#93A1A166',
  'scrollbarSlider.activeBackground': '#93A1A199',
  'minimap.background': '#FDF6E3',
  'menu.background': '#EEE8D5',
  'menu.foreground': '#586E75',
  'menu.selectionBackground': '#268BD2',
  'menu.border': '#D9D1BB',
  'quickInput.background': '#EEE8D5',
  'quickInput.foreground': '#586E75',
  'list.hoverBackground': '#E4DDC9',
  'list.activeSelectionBackground': '#268BD2',
  'list.activeSelectionForeground': '#FFFFFF',
  'list.inactiveSelectionBackground': '#E4DDC9',
  'editor.linkForeground': '#268BD2',
}

const ONE_DARK_COLORS: ThemeColors = {
  ...DARK_COLORS,
  'editor.background': '#282C34',
  'editor.foreground': '#ABB2BF',
  'editorLineNumber.foreground': '#636D83',
  'editorLineNumber.activeForeground': '#ABB2BF',
  'editorGutter.background': '#282C34',
  'editor.lineHighlightBackground': '#2C313A',
  'editor.selectionBackground': '#3E4451',
  'editor.inactiveSelectionBackground': '#3E445180',
  'editorCursor.foreground': '#528BFF',
  'editorIndentGuide.background1': '#3B4048',
  'editorIndentGuide.activeBackground1': '#4B5263',
  'editorBracketMatch.background': '#61AFEF1A',
  'editorBracketMatch.border': '#61AFEF55',
  'editorWidget.background': '#21252B',
  'editorWidget.border': '#3E4451',
  'editorSuggestWidget.background': '#21252B',
  'editorSuggestWidget.border': '#3E4451',
  'editorSuggestWidget.selectedBackground': '#2C313A',
  'editorHoverWidget.background': '#21252B',
  'editorHoverWidget.border': '#3E4451',
  'editor.findMatchBackground': '#D19A6655',
  'editor.findMatchHighlightBackground': '#D19A6633',
  'scrollbarSlider.background': '#4B526333',
  'scrollbarSlider.hoverBackground': '#4B526366',
  'scrollbarSlider.activeBackground': '#4B526399',
  'minimap.background': '#282C34',
  'menu.background': '#21252B',
  'menu.foreground': '#ABB2BF',
  'menu.selectionBackground': '#2C313A',
  'menu.border': '#3E4451',
  'quickInput.background': '#21252B',
  'quickInput.foreground': '#ABB2BF',
  'list.hoverBackground': '#2C313A',
  'list.activeSelectionBackground': '#2C313A',
  'list.activeSelectionForeground': '#FFFFFF',
  'list.inactiveSelectionBackground': '#2C313A',
  'editor.linkForeground': '#61AFEF',
}

const ONE_LIGHT_COLORS: ThemeColors = {
  ...LIGHT_COLORS,
  'editor.background': '#FAFAFA',
  'editor.foreground': '#383A42',
  'editorLineNumber.foreground': '#9D9D9F',
  'editorLineNumber.activeForeground': '#383A42',
  'editorGutter.background': '#FAFAFA',
  'editor.lineHighlightBackground': '#F2F2F299',
  'editor.selectionBackground': '#D0D7FF',
  'editor.inactiveSelectionBackground': '#E5E5E6',
  'editorCursor.foreground': '#526FFF',
  'editorIndentGuide.background1': '#E5E5E6',
  'editorIndentGuide.activeBackground1': '#D0D0D1',
  'editorBracketMatch.background': '#4078F21A',
  'editorBracketMatch.border': '#4078F255',
  'editorWidget.background': '#FFFFFF',
  'editorWidget.border': '#DBDBDC',
  'editorSuggestWidget.background': '#FFFFFF',
  'editorSuggestWidget.border': '#DBDBDC',
  'editorSuggestWidget.selectedBackground': '#EAEAEB',
  'editorHoverWidget.background': '#FFFFFF',
  'editorHoverWidget.border': '#DBDBDC',
  'editor.findMatchBackground': '#C1840140',
  'editor.findMatchHighlightBackground': '#C1840126',
  'scrollbarSlider.background': '#A0A1A733',
  'scrollbarSlider.hoverBackground': '#A0A1A766',
  'scrollbarSlider.activeBackground': '#A0A1A799',
  'minimap.background': '#FAFAFA',
  'menu.background': '#FFFFFF',
  'menu.foreground': '#383A42',
  'menu.selectionBackground': '#EAEAEB',
  'menu.border': '#DBDBDC',
  'quickInput.background': '#FFFFFF',
  'quickInput.foreground': '#383A42',
  'list.hoverBackground': '#EAEAEB',
  'list.activeSelectionBackground': '#EAEAEB',
  'list.activeSelectionForeground': '#383A42',
  'list.inactiveSelectionBackground': '#F0F0F0',
  'editor.linkForeground': '#4078F2',
}

/** 与全局设计 token 对齐的 Monaco 主题（深/浅 × 暖橙/蓝色/纸感）。 */
export function defineEditorThemes(monaco: MonacoApi): void {
  monaco.editor.defineTheme('leazy-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: DARK_RULES,
    colors: DARK_COLORS,
  })

  monaco.editor.defineTheme('leazy-light', {
    base: 'vs',
    inherit: true,
    rules: LIGHT_RULES,
    colors: LIGHT_COLORS,
  })

  monaco.editor.defineTheme('leazy-dark-blue', {
    base: 'vs-dark',
    inherit: true,
    rules: DARK_RULES,
    colors: BLUE_DARK_COLORS,
  })

  monaco.editor.defineTheme('leazy-light-blue', {
    base: 'vs',
    inherit: true,
    rules: LIGHT_RULES,
    colors: BLUE_LIGHT_COLORS,
  })

  monaco.editor.defineTheme('leazy-light-paper', {
    base: 'vs',
    inherit: true,
    rules: LIGHT_RULES,
    colors: PAPER_LIGHT_COLORS,
  })

  monaco.editor.defineTheme('leazy-darcula', {
    base: 'vs-dark',
    inherit: true,
    rules: DARK_DARCULA_RULES,
    colors: DARCULA_DARK_COLORS,
  })

  monaco.editor.defineTheme('leazy-intellij-light', {
    base: 'vs',
    inherit: true,
    rules: LIGHT_RULES,
    colors: INTELLIJ_LIGHT_COLORS,
  })

  monaco.editor.defineTheme('leazy-solarized-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: SOLARIZED_RULES,
    colors: SOLARIZED_DARK_COLORS,
  })

  monaco.editor.defineTheme('leazy-solarized-light', {
    base: 'vs',
    inherit: true,
    rules: SOLARIZED_RULES,
    colors: SOLARIZED_LIGHT_COLORS,
  })

  monaco.editor.defineTheme('leazy-one-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: ONE_RULES,
    colors: ONE_DARK_COLORS,
  })

  monaco.editor.defineTheme('leazy-one-light', {
    base: 'vs',
    inherit: true,
    rules: ONE_RULES,
    colors: ONE_LIGHT_COLORS,
  })
}

/** 注册自定义代码片段与工作区文件路径补全（幂等）。 */
export function registerEditorFeatures(monaco: MonacoApi): void {
  if (registered) return
  registered = true

  monaco.languages.registerCompletionItemProvider(
    ['javascript', 'typescript', 'javascriptreact', 'typescriptreact', 'python', 'go', 'rust'],
    {
      provideCompletionItems(model: Monaco.editor.ITextModel, position: Monaco.Position) {
        const word = model.getWordUntilPosition(position)
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        }
        return {
          suggestions: snippetsForLanguage(model.getLanguageId()).map((snippet) => ({
            label: snippet.label,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: snippet.detail,
            documentation: translate(getActiveLocale(), snippet.documentationKey),
            insertText: snippet.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        }
      },
    },
  )

  monaco.languages.registerCompletionItemProvider(
    ['javascript', 'typescript', 'javascriptreact', 'typescriptreact', 'css', 'html', 'markdown'],
    {
      triggerCharacters: ['/', '"', "'", '`'],
      provideCompletionItems(model: Monaco.editor.ITextModel, position: Monaco.Position) {
        const linePrefix = model
          .getLineContent(position.lineNumber)
          .slice(0, position.column - 1)
        const fragment = extractPathFragment(linePrefix)
        if (fragment === null) return { suggestions: [] }
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: position.column - fragment.length,
          endColumn: position.column,
        }
        return {
          suggestions: matchWorkspacePaths(workspaceFiles, fragment).map((path) => ({
            label: path,
            kind: monaco.languages.CompletionItemKind.File,
            insertText: path,
            range,
          })),
        }
      },
    },
  )
}