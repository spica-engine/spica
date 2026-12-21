import {Button, FluidContainer, Icon, Modal, Popover, Text} from "@spica/ui-kit";
import {memo, useCallback, useEffect, useState} from "react";
import styles from "./BucketRules.module.scss";
import Editor from "@monaco-editor/react";
import type {BucketType} from "../../../store/api/bucketApi";
import {useUpdateBucketRulesMutation} from "../../../store/api/bucketApi";
import {useRuleEditor} from "../../../hooks/useRuleEditor";
import { idOf } from "../../../utils/recordKey";
import {useKeyField} from "../../../hooks/useKeyField";

type EditorFormProps = {
  bucket: BucketType;
  handleClose: () => void;
};

type BucketRulesProps = {
  bucket: BucketType;
  onClose: () => void;
};

function shortenErrorMessage(message: string, maxTokens = 5): string {
  const regex = /Expected\s+(.*?)\s+but\s+"(.)"\s+found\./;
  const match = message.match(regex);

  if (!match) return message;

  const expectedPart = match[1];
  const foundChar = match[2];

  // Extract all expected tokens (quoted strings or character classes)
  const tokens = [...expectedPart.matchAll(/"[^"]+"|\[[^\]]+\]/g)].map(m => m[0]);

  if (tokens.length <= maxTokens) return message;

  const shortenedTokens = tokens.slice(0, maxTokens).join(", ");
  const hiddenCount = tokens.length - maxTokens;

  return message.replace(
    regex,
    `Expected ${shortenedTokens} ...${hiddenCount} more, but "${foundChar}" found.`
  );
}

const parseRulesFromText = (text: string) => {
  if (!text.trim().startsWith("{") || !text.trim().endsWith("}")) {
    throw new Error("Input must be wrapped in curly braces.");
  }

  const rules = {write: "", read: ""};
  const knownKeys = new Set(["read", "write"]);
  const usedKeys = new Set<string>();

  const pairs = [];
  let i = 0;

  while (i < text.length) {
    if (/[\s{},]/.test(text[i])) {
      i++;
      continue;
    }

    const keyMatch = text.substring(i).match(/^(\w+)\s*:/);
    if (!keyMatch) {
      throw new Error(`Unexpected token at position ${i}: "${text[i]}"`);
    }

    const key = keyMatch[1];
    if (!knownKeys.has(key)) {
      throw new Error(`Unknown key: "${key}"`);
    }

    if (usedKeys.has(key)) {
      throw new Error(`Duplicate key: "${key}"`);
    }

    usedKeys.add(key);
    i += keyMatch[0].length;

    while (i < text.length && /\s/.test(text[i])) {
      i++;
    }

    let value = "";
    let braceCount = 0;
    let parenCount = 0;
    let inString = false;
    let stringChar = "";

    const startPos = i;

    while (i < text.length) {
      const char = text[i];

      if (!inString) {
        if (char === '"' || char === "'") {
          inString = true;
          stringChar = char;
        } else if (char === "(") {
          parenCount++;
        } else if (char === ")") {
          parenCount--;
        } else if (char === "{") {
          braceCount++;
        } else if (char === "}") {
          if (braceCount === 0) break;
          braceCount--;
        } else if (char === "," && braceCount === 0 && parenCount === 0) {
          break;
        } else if (braceCount === 0 && parenCount === 0) {
          const nextKeyMatch = text.substring(i).match(/^\s*\w+\s*:/);
          if (nextKeyMatch) {
            break;
          }
        }
      } else {
        if (char === stringChar && text[i - 1] !== "\\") {
          inString = false;
          stringChar = "";
        }
      }

      i++;
    }

    value = text.substring(startPos, i).trim().replace(/,$/, "");
    rules[key as "read" | "write"] = value;

    pairs.push({key, value});

    // Skip trailing comma
    if (text[i] === ",") i++;
  }

  // Check for leftover junk
  const remaining = text.slice(i).trim();
  if (remaining.length > 0) {
    throw new Error(`Unexpected extra content after parsing: "${remaining}"`);
  }

  return rules;
};

const EditorForm = ({bucket, handleClose}: EditorFormProps) => {
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState<string>(`{ 
    read: ${bucket.acl?.read || 'true==true'},
    write: ${bucket.acl?.write || 'true==true'}
}`);

  const [updateBucketRule, { isLoading: loading, error: apiError }] = useUpdateBucketRulesMutation();

  const documentKeyField = useKeyField(idOf(bucket)!);
  const {language, theme, beforeMount} = useRuleEditor({
    properties: bucket.properties,
    documentId: idOf(bucket)!,
    documentKeyField
  });

  useEffect(() => {
    if (apiError) {
      const message = (apiError as {data?: {message?: string}})?.data?.message;
      setError(typeof apiError === 'string' ? apiError : message || 'An error occurred');
    } else {
      setError(null);
    }
  }, [apiError]);

  useEffect(() => {
    setError(null);
  }, []);

  const handleSubmit = useCallback(
    (value: string) => {
      try {
        const rules = parseRulesFromText(value);

        if (rules.read === undefined || rules.write === undefined) {
          console.error("Could not parse read or write rules");
          setError("Could not parse read or write rules");
          return;
        }

        updateBucketRule({
          bucket,
          newRules: {
            write: rules.write,
            read: rules.read
          }
        }).then((result: any) => {
          if (result.data) {
            handleClose();
            return;
          }

          setError(result.error?.data?.message || "Failed to change bucket rules");
        });
      } catch (error) {
        console.error("Error parsing rules:", error);
        setError(`Error parsing rules: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    [bucket, updateBucketRule, handleClose]
  );

  return (
    <div className={styles.body}>
      <div className={styles.editorContainer}>
        <Editor
          defaultLanguage={language}
          theme={theme}
          value={value}
          onChange={val => setValue(val as string)}
          className={styles.editor}
          beforeMount={beforeMount}
          loading={<div className={styles.editorLoadingSkeleton}/>}
          options={{
            lineNumbers: "off",
            renderLineHighlight: "none",
            overviewRulerLanes: 0,
            minimap: {enabled: false},
            glyphMargin: false,
            folding: false,
            lineDecorationsWidth: 0,
            fontSize: 14,
            lineHeight: 14,
            insertSpaces: true,
            detectIndentation: false,
            fontFamily: "var(--font-family-base)",
            // @ts-expect-error - Monaco types issue
            renderIndentGuides: false,
            suggestLineHeight: 20,
            scrollBeyondLastLine: false,
            wordBasedSuggestions: "off",
            scrollbar: {
              verticalScrollbarSize: 3,
              horizontalScrollbarSize: 3,
              useShadows: false
            },
            stickyScroll: {
              enabled: false
            }
          }}
        />
        {error && (
          <Text variant="danger" className={styles.errorText}>
            {shortenErrorMessage(error)}
          </Text>
        )}
      </div>

      <div className={styles.buttonsContainer}>
        <Button variant="text" onClick={handleClose} disabled={loading}>
          <Icon name="close" size="sm" />
          Cancel
        </Button>

        <Button disabled={loading} loading={loading} onClick={() => handleSubmit(value)}>
          <Icon name="save" size="sm" />
          Apply
        </Button>
      </div>
    </div>
  );
};

const BucketRules = ({bucket, onClose}: BucketRulesProps) => {
  return (
    <Modal onClose={onClose} className={styles.container} isOpen showCloseButton={false}>
      <Modal.Body className={styles.contentContainer}>
        <FluidContainer
          direction="vertical"
          gap={0}
          className={styles.headerContainer}
          prefix={{
            children: (
              <div className={styles.header}>
                <Text className={styles.headerText}>RULES</Text>
                <a
                  href="https://docs.spicaengine.com/buckets/rules/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="help" size="md" className={styles.helpIcon} />
                </a>
              </div>
            )
          }}
          suffix={{
            children: <EditorForm bucket={bucket} handleClose={onClose} />
          }}
        />
      </Modal.Body>
    </Modal>
  );
};

export default memo(BucketRules);
