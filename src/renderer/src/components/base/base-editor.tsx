import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import CssWorker from 'monaco-editor/language/css/css.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker?worker'
import YamlWorker from 'monaco-yaml/yaml.worker?worker'
import { configureMonacoYaml, type MonacoYaml, type MonacoYamlOptions } from 'monaco-yaml'
import metaSchemaEn from '@renderer/assets/schemas/meta-json-scheme-en.json'
import metaSchemaRu from '@renderer/assets/schemas/meta-json-scheme-ru.json'
import pac from 'types-pac/pac.d.ts?raw'
import { useTheme } from 'next-themes'
import { nanoid } from 'nanoid'
import React from 'react'
import i18n, { t } from 'i18next'

// Use local worker files in both dev and packaged Electron windows.
globalThis.MonacoEnvironment = {
  getWorker(_module, label) {
    switch (label) {
      case 'yaml':
        return new YamlWorker()
      case 'typescript':
      case 'javascript':
        return new TypeScriptWorker()
      case 'css':
      case 'less':
      case 'scss':
        return new CssWorker()
      case 'json':
        return new JsonWorker()
      default:
        return new EditorWorker()
    }
  }
}

type Language = 'yaml' | 'javascript' | 'css' | 'json' | 'text'

interface Props {
  value: string
  originalValue?: string
  diffRenderSideBySide?: boolean
  readOnly?: boolean
  language: Language
  onChange?: (value: string) => void
}

type SchemaLocale = 'en' | 'ru'

const SCHEMA_BY_LOCALE: Record<SchemaLocale, unknown> = {
  en: metaSchemaEn,
  ru: metaSchemaRu
}

const resolveSchemaLocale = (lng: string | undefined): SchemaLocale =>
  lng === 'ru-RU' ? 'ru' : 'en'

let pacExtraLibConfigured = false
let configuredLocale: SchemaLocale | null = null
// monaco-yaml allows one configured instance: a locale change updates it
let monacoYaml: MonacoYaml | null = null

const monacoInitialization = (): void => {
  const locale = resolveSchemaLocale(i18n.language)
  if (configuredLocale === locale) return

  const insertPrefixDescription = t('editor.schema.insertPrefix')
  const appendSuffixDescription = t('editor.schema.appendSuffix')
  const forceOverrideDescription = t('editor.schema.forceOverride')

  const yamlOptions: MonacoYamlOptions = {
    validate: true,
    enableSchemaRequest: true,
    schemas: [
      {
        uri: `http://example.com/meta-json-scheme-${locale}.json`,
        fileMatch: ['**/*.clash.yaml'],
        // @ts-ignore // type JSONSchema7
        schema: {
          ...(SCHEMA_BY_LOCALE[locale] as object),
          patternProperties: {
            '\\+rules': {
              type: 'array',
              $ref: '#/definitions/rules',
              description: insertPrefixDescription
            },
            'rules\\+': {
              type: 'array',
              $ref: '#/definitions/rules',
              description: appendSuffixDescription
            },
            '\\+proxies': {
              type: 'array',
              $ref: '#/definitions/proxies',
              description: insertPrefixDescription
            },
            'proxies\\+': {
              type: 'array',
              $ref: '#/definitions/proxies',
              description: appendSuffixDescription
            },
            '\\+proxy-groups': {
              type: 'array',
              $ref: '#/definitions/proxy-groups',
              description: insertPrefixDescription
            },
            'proxy-groups\\+': {
              type: 'array',
              $ref: '#/definitions/proxy-groups',
              description: appendSuffixDescription
            },
            '^\\+': {
              type: 'array',
              description: insertPrefixDescription
            },
            '\\+$': {
              type: 'array',
              description: appendSuffixDescription
            },
            '!$': {
              type: 'object',
              description: forceOverrideDescription
            }
          }
        }
      }
    ]
  }
  if (monacoYaml) {
    void monacoYaml.update(yamlOptions)
  } else {
    monacoYaml = configureMonacoYaml(monaco, yamlOptions)
  }

  if (!pacExtraLibConfigured) {
    monaco.typescript.javascriptDefaults.addExtraLib(pac, 'pac.d.ts')
    pacExtraLibConfigured = true
  }
  configuredLocale = locale
}

// *.clash.yaml models get the mihomo schema from monaco-yaml
const modelUri = (prefix: string, language: Language): monaco.Uri =>
  monaco.Uri.parse(`${prefix}${nanoid()}.${language === 'yaml' ? 'clash' : ''}.${language}`)

export const BaseEditor: React.FC<Props> = (props) => {
  const { theme, systemTheme } = useTheme()
  const trueTheme = theme === 'system' ? systemTheme : theme
  const themeName = trueTheme?.includes('light') ? 'vs' : 'vs-dark'
  const {
    value,
    originalValue,
    diffRenderSideBySide = false,
    readOnly = false,
    language,
    onChange
  } = props
  const isDiff = originalValue !== undefined

  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | monaco.editor.IStandaloneDiffEditor>(
    null
  )
  // The edited model: the modified side in a diff
  const modelRef = useRef<monaco.editor.ITextModel>(null)
  const originalModelRef = useRef<monaco.editor.ITextModel>(null)
  // Set while the value prop is written into the model, so it doesn't come back through onChange
  const applyingValueRef = useRef(false)

  const [schemaLocale, setSchemaLocale] = useState<SchemaLocale>(() =>
    resolveSchemaLocale(i18n.language)
  )

  useEffect(() => {
    const handler = (lng: string): void => {
      const next = resolveSchemaLocale(lng)
      setSchemaLocale((prev) => (prev === next ? prev : next))
    }
    i18n.on('languageChanged', handler)
    return () => {
      i18n.off('languageChanged', handler)
    }
  }, [])

  const options = useMemo(
    () => ({
      tabSize: ['yaml', 'javascript', 'json'].includes(language) ? 2 : 4, // Set indentation by language.
      minimap: {
        enabled: document.documentElement.clientWidth >= 1500 // Show minimap scrollbar above a width threshold.
      },
      mouseWheelZoom: true, // Hold Ctrl + wheel to zoom.
      readOnly: readOnly, // Read-only mode.
      renderValidationDecorations: 'on' as 'off' | 'on' | 'editable', // Show validation in read-only mode.
      quickSuggestions: {
        strings: true, // Suggestions for strings.
        comments: true, // Suggestions for comments.
        other: true // Suggestions for other items.
      },
      fontFamily: `Maple Mono NF CN,Fira Code, JetBrains Mono, Roboto Mono, "Source Code Pro", Consolas, Menlo, Monaco, monospace, "Courier New", "Apple Color Emoji", twemoji, "Noto Color Emoji"`,
      fontLigatures: true, // Enable ligatures.
      smoothScrolling: true, // Disable smooth scrolling when animations are off.
      renderSideBySide: diffRenderSideBySide, // Side-by-side diff.
      glyphMargin: false, // Disable glyph margin.
      folding: true, // Enable code folding.
      scrollBeyondLastLine: false, // Prevent scrolling past last line.
      automaticLayout: true, // Auto layout.
      wordWrap: 'on' as const, // Word wrap.
      // Performance options when animations are disabled.
      cursorBlinking: 'blink' as const, // Disable cursor blinking.
      cursorSmoothCaretAnimation: 'off' as const, // Disable caret animation.
      scrollbar: {
        useShadows: true, // Disable scrollbar shadows.
        verticalScrollbarSize: 14, // Reduce scrollbar size.
        horizontalScrollbarSize: 14
      },
      suggest: {
        insertMode: 'insert' as const, // Simplify suggestion insert mode.
        showIcons: true // Disable suggestion icons to reduce rendering.
      },
      hover: {
        enabled: 'on' as const,
        delay: 300
      }
    }),
    [language, readOnly, diffRenderSideBySide]
  )

  // The editor reads these when it is created and on every change, so they are kept current here
  const latestRef = useRef({ value, originalValue, onChange, themeName, options })
  useLayoutEffect(() => {
    latestRef.current = { value, originalValue, onChange, themeName, options }
  })

  // The editor and its models live as long as the language, the diff mode and the schema locale
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    monacoInitialization()
    const latest = latestRef.current
    const construction = { ...latest.options, theme: latest.themeName }

    const model = monaco.editor.createModel(
      latest.value,
      language,
      modelUri(isDiff ? 'modified-' : '', language)
    )
    let original: monaco.editor.ITextModel | null = null
    let editor: monaco.editor.IStandaloneCodeEditor | monaco.editor.IStandaloneDiffEditor
    if (isDiff) {
      original = monaco.editor.createModel(
        latest.originalValue ?? '',
        language,
        modelUri('original-', language)
      )
      const diffEditor = monaco.editor.createDiffEditor(container, construction)
      diffEditor.setModel({ original, modified: model })
      editor = diffEditor
    } else {
      editor = monaco.editor.create(container, { ...construction, model })
    }
    const subscription = model.onDidChangeContent(() => {
      if (!applyingValueRef.current) latestRef.current.onChange?.(model.getValue())
    })

    editorRef.current = editor
    modelRef.current = model
    originalModelRef.current = original
    return () => {
      subscription.dispose()
      editor.dispose()
      model.dispose()
      original?.dispose()
      editorRef.current = null
      modelRef.current = null
      originalModelRef.current = null
    }
  }, [language, isDiff, schemaLocale])

  // A new value prop, e.g. a reloaded file, replaces the text as one undoable edit
  useEffect(() => {
    const editor = editorRef.current
    const model = modelRef.current
    if (!editor || !model || model.getValue() === value) return
    const target = 'getModifiedEditor' in editor ? editor.getModifiedEditor() : editor
    applyingValueRef.current = true
    try {
      target.pushUndoStop()
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null)
      target.pushUndoStop()
    } finally {
      applyingValueRef.current = false
    }
  }, [value])

  useEffect(() => {
    const model = originalModelRef.current
    if (model && originalValue !== undefined && model.getValue() !== originalValue) {
      model.setValue(originalValue)
    }
  }, [originalValue])

  useEffect(() => {
    editorRef.current?.updateOptions(options)
  }, [options])

  // Monaco themes are global
  useEffect(() => {
    monaco.editor.setTheme(themeName)
  }, [themeName])

  return <div ref={containerRef} className="h-full w-full" />
}
