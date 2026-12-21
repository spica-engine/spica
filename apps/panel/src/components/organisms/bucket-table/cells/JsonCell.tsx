import React, {useCallback, useEffect, useRef, useState} from 'react'
import type {CellRendererProps} from '../types'
import {Popover, Button, FlexElement} from '@spica/ui-kit'
import Editor from '@monaco-editor/react'
import type {editor} from 'monaco-editor'
import {useCellState} from '../useCellSelection'
import {emptyCellLabel} from "./cellDisplay";
import styles from './Cells.module.scss'
import {buildMergePatchValue, summarizeJson} from './cellDisplay'

const JSON_EDITOR_LANGUAGE = 'json'
const POPOVER_WIDTH = 400
const POPOVER_HEIGHT = 400
const JSON_INDENT_SPACES = 2

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(' ')

// A circular structure makes JSON.stringify throw; String(val) would then leak the
// literal "[object Object]", so fall back to a neutral placeholder for objects/arrays.
const safeStringFallback = (val: any): string =>
  typeof val === 'object' && val !== null ? (Array.isArray(val) ? '[…]' : '{…}') : String(val)

const valueToJsonString = (val: any): string => {
  if (val === null || val === undefined) {
    return ''
  }
  try {
    return JSON.stringify(val, null, JSON_INDENT_SPACES)
  } catch {
    return safeStringFallback(val)
  }
}

interface JsonParseResult {
  success: boolean
  value?: any
  error?: string
}

const parseJson = (jsonStr = ''): JsonParseResult => {
  if (!jsonStr.trim()) {
    return {success: true, value: null}
  }
  try {
    return {success: true, value: JSON.parse(jsonStr)}
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Invalid JSON'
    }
  }
}

const getMonacoEditorOptions = (): editor.IStandaloneEditorConstructionOptions => ({
  minimap: {enabled: false},
  scrollBeyondLastLine: false,
  wordWrap: 'on',
  formatOnPaste: true,
  formatOnType: true,
  lineNumbers: 'on',
  folding: true,
  automaticLayout: true
})

export const JsonCell: React.FC<CellRendererProps> = ({value, onChange, propertyKey, rowId}) => {
  const {isSelected, isEditing, select, requestEdit, exitEdit} = useCellState(rowId, propertyKey)
  const [editValue, setEditValue] = useState<string>(() => valueToJsonString(value))
  const [jsonError, setJsonError] = useState<string | null>(null)
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)

  // Reseed the editor from the committed value each time edit mode opens so a
  // cancelled edit never leaks into the next session.
  useEffect(() => {
    if (isEditing) {
      setEditValue(valueToJsonString(value))
      setJsonError(null)
    }
  }, [isEditing, value])

  const handleEditorChange = useCallback((next: string | undefined = '') => {
    setEditValue(next)
    if (!next.trim()) {
      setJsonError(null)
      return
    }
    const result = parseJson(next)
    setJsonError(result.success ? null : result.error || 'Invalid JSON')
  }, [])

  const handleSave = useCallback(() => {
    const result = parseJson(editValue)
    if (!result.success) {
      setJsonError(result.error || 'Invalid JSON')
      return
    }
    onChange(buildMergePatchValue(value, result.value))
    setJsonError(null)
    exitEdit()
  }, [editValue, onChange, value, exitEdit])

  const handleCancel = useCallback(() => {
    setEditValue(valueToJsonString(value))
    setJsonError(null)
    exitEdit()
  }, [value, exitEdit])

  const monacoOptions = getMonacoEditorOptions()
  const displayText = summarizeJson(value)

  return (
    <Popover
      open={isEditing}
      onClose={handleCancel}
      content={
        <div className={styles.complexEditorPopover} onClick={e => e.stopPropagation()}>
          <FlexElement dimensionX="fill" dimensionY="fill" gap={8} direction="vertical">
            <FlexElement
              dimensionX={POPOVER_WIDTH}
              dimensionY={POPOVER_HEIGHT}
              className={styles.monacoEditorWrapper}
              onKeyDown={e => {
                e.stopPropagation()
                if (e.key === 'Escape') {
                  e.preventDefault()
                  handleCancel()
                } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  handleSave()
                }
              }}
            >
              <Editor
                defaultLanguage={JSON_EDITOR_LANGUAGE}
                value={editValue}
                onChange={handleEditorChange}
                onMount={editorInstance => {
                  editorRef.current = editorInstance
                  editorInstance.updateOptions(monacoOptions)
                  requestAnimationFrame(() => {
                    editorInstance.setScrollPosition({scrollTop: 0, scrollLeft: 0})
                    editorInstance.setPosition({lineNumber: 1, column: 1})
                    editorInstance.revealLine(1)
                    editorInstance.focus()
                  })
                }}
                options={monacoOptions}
              />
            </FlexElement>

            {jsonError ? (
              <span className={styles.jsonEditorError}>{jsonError}</span>
            ) : (
              <span className={styles.editorHint}>Esc to cancel · Ctrl/⌘+Enter to save</span>
            )}

            <FlexElement dimensionX="fill" alignment="rightCenter" gap={8}>
              <Button variant="filled" onClick={handleCancel}>
                Cancel
              </Button>
              <Button variant="solid" onClick={handleSave} disabled={!!jsonError}>
                Save
              </Button>
            </FlexElement>
          </FlexElement>
        </div>
      }
      containerProps={{dimensionX: 'fill', dimensionY: 'fill', className: styles.cellShellContainer}}
      childrenProps={{dimensionX: "fill", dimensionY: "fill", ...emptyCellLabel(value, propertyKey)}}
    >
      <span
        className={cx(styles.readDisplay, isSelected && styles.cellSelected)}
        title={valueToJsonString(value) || undefined}
        onClick={e => {
          e.stopPropagation()
          isSelected ? requestEdit() : select()
        }}
        onDoubleClick={e => {
          e.stopPropagation()
          requestEdit()
        }}
      >
        <span className={styles.cellText}>{displayText}</span>
      </span>
    </Popover>
  )
}
