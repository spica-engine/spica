/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import React, { useCallback, useRef, useState, Suspense, lazy } from "react";
import { useNavigate } from "react-router-dom";
import type { editor } from "monaco-editor";
import {
  Button,
  Checkbox,
  FlexElement,
  Icon,
  Select,
  StringInput,
  Text,
} from "@spica/ui-kit";
import {
  useCreateWebhookMutation,
  useGetWebhookCollectionsQuery,
  useUpdateWebhookMutation,
  type CreateWebhookRequest,
  type UpdateWebhookRequest,
  type Webhook,
  type WebhookTrigger,
} from "../../../../store/api/webhookApi";
import styles from "./AddWebhookForm.module.scss";
import { idOf } from "../../../../utils/recordKey";
import { naturalCompare } from "../../../../utils/naturalCompare";
import { apiErrorMessage, isValidWebhookUrl, useCollectionLabels } from "./useCollectionLabels";

const Editor = lazy(() => import("@monaco-editor/react").then((m) => ({ default: m.default })));

const TRIGGER_TYPE_OPTIONS = [
  { label: "INSERT", value: "INSERT" },
  { label: "UPDATE", value: "UPDATE" },
  { label: "REPLACE", value: "REPLACE" },
  { label: "DELETE", value: "DELETE" },
] as const;

const DEFAULT_BODY = "{{{ toJSON this }}}";
const BODY_EDITOR_LANGUAGE = "handlebars";

const MONACO_EDITOR_OPTIONS: editor.IStandaloneEditorConstructionOptions = {
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  wordWrap: "on",
  formatOnPaste: true,
  formatOnType: true,
  lineNumbers: "on",
  folding: true,
  automaticLayout: true,
};

type AddWebhookFormProps = {
  onClose: () => void;
  initialWebhook?: Webhook;
};

// Body accepts Handlebars templates (e.g. "{{{ toJSON this }}}") or JSON strings
const isBodyValid = (str: string): boolean => str.trim().length > 0;

export const AddWebhookForm: React.FC<AddWebhookFormProps> = ({ onClose, initialWebhook }) => {
  const navigate = useNavigate();
  const [createWebhook, { isLoading: isCreateLoading }] = useCreateWebhookMutation();
  const [updateWebhook, { isLoading: isUpdateLoading }] = useUpdateWebhookMutation();
  const { data: collections = [] } = useGetWebhookCollectionsQuery();
  const { labelFor, isBucketCollection } = useCollectionLabels();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [urlTouched, setUrlTouched] = useState(false);

  const isEditMode = Boolean(idOf(initialWebhook));
  const isLoading = isCreateLoading || isUpdateLoading;

  const [title, setTitle] = useState(() => initialWebhook?.title ?? "");
  const [url, setUrl] = useState(() => initialWebhook?.url ?? "");
  const [body, setBody] = useState(() => initialWebhook?.body ?? DEFAULT_BODY);
  const [collection, setCollection] = useState(
    () => initialWebhook?.trigger?.options?.collection ?? ""
  );
  const initialType = initialWebhook?.trigger?.options?.type ?? "UPDATE";
  const [type, setType] = useState<WebhookTrigger["options"]["type"]>(initialType);
  const [active, setActive] = useState(() => initialWebhook?.trigger?.active ?? true);
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);

  const bodyError = body.trim() ? null : "Body is required";
  const urlError = !url.trim()
    ? "URL is required"
    : isValidWebhookUrl(url)
      ? null
      : "Enter a full http(s) URL, e.g. https://example.com/hook";
  const saveButtonLabel = (() => {
    if (isLoading) return "Saving...";
    return isEditMode ? "Update" : "Save";
  })();

  const collectionOptions = collections
    .map((c) => ({ label: labelFor(c.id), value: c.id, isBucket: isBucketCollection(c.id) }))
    .sort((a, b) => (a.isBucket === b.isBucket ? naturalCompare(a.label, b.label) : a.isBucket ? -1 : 1))
    .map(({ label, value }) => ({ label, value }));

  const resetForm = useCallback(() => {
    setTitle("");
    setUrl("");
    setBody(DEFAULT_BODY);
    setCollection("");
    setType("UPDATE");
    setActive(true);
  }, []);

  const handleBodyChange = useCallback((value: string | undefined = "") => {
    setBody(value);
  }, []);

  const handleCancel = useCallback(() => {
    resetForm();
    onClose();
  }, [resetForm, onClose]);

  const hasWebhookChanged = useCallback((): boolean => {
    if (!initialWebhook) return true;
    const trimmedTitle = title.trim();
    const trimmedUrl = url.trim();
    const trimmedBody = body.trim();
    return (
      trimmedTitle !== (initialWebhook.title || "") ||
      trimmedUrl !== (initialWebhook.url || "") ||
      trimmedBody !== (initialWebhook.body || "") ||
      collection !== (initialWebhook.trigger?.options?.collection || "") ||
      type !== (initialWebhook.trigger?.options?.type || "UPDATE") ||
      active !== (initialWebhook.trigger?.active ?? true)
    );
  }, [title, url, body, collection, type, active, initialWebhook]);

  const isFormValid =
    title.trim().length > 0 &&
    !urlError &&
    isBodyValid(body) &&
    collection.length > 0 &&
    type.length > 0;

  const isSaveDisabled =
    !isFormValid ||
    isLoading ||
    (isEditMode && !hasWebhookChanged());

  const handleSave = useCallback(async () => {
    if (isEditMode && !hasWebhookChanged()) {
      return;
    }

    const payload: CreateWebhookRequest = {
      title: title.trim(),
      url: url.trim(),
      body: body.trim(),
      trigger: {
        name: "database",
        active,
        options: {
          collection,
          type,
        },
      },
    };

    setSaveError(null);
    try {
      if (isEditMode && idOf(initialWebhook)) {
        const updatePayload: UpdateWebhookRequest = payload;
        await updateWebhook({ id: idOf(initialWebhook)!, body: updatePayload }).unwrap();
        resetForm();
        onClose();
      } else {
        const result = await createWebhook(payload).unwrap();
        resetForm();
        onClose();
        if (idOf(result)) {
          navigate(`/webhook/${idOf(result)!}`);
        }
      }
    } catch (error) {
      setSaveError(apiErrorMessage(error, "The webhook could not be saved."));
    }
  }, [
    title,
    url,
    body,
    collection,
    type,
    active,
    isEditMode,
    initialWebhook,
    hasWebhookChanged,
    createWebhook,
    updateWebhook,
    resetForm,
    onClose,
    navigate,
  ]);

  return (
    <FlexElement dimensionX="fill" direction="vertical" alignment="leftTop" gap={16} className={styles.form}>
      <StringInput
        label="Title"
        value={title}
        onChange={setTitle}
        dimensionX="fill"
      />

      <FlexElement dimensionX="fill" direction="vertical" alignment="leftTop" gap={4}>
        <StringInput
          label="URL"
          value={url}
          onChange={(value: string) => {
            setUrl(value);
            setUrlTouched(true);
          }}
          dimensionX="fill"
        />
        {urlTouched && urlError ? (
          <Text size="small" className={styles.error}>
            {urlError}
          </Text>
        ) : null}
      </FlexElement>

      <FlexElement dimensionX="fill" direction="vertical" alignment="leftTop" gap={4}>
        <Text size="small" className={styles.label}>
          Body
        </Text>
        <FlexElement
          dimensionX="fill"
          dimensionY={200}
          className={styles.monacoEditorWrapper}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Suspense
            fallback={
              <FlexElement dimensionX="fill" dimensionY="fill" alignment="center">
                <Text size="small">Loading editor...</Text>
              </FlexElement>
            }
          >
            <Editor
              defaultLanguage={BODY_EDITOR_LANGUAGE}
              value={body}
              onChange={handleBodyChange}
              onMount={(editor) => {
                editorRef.current = editor;
                editor.updateOptions(MONACO_EDITOR_OPTIONS);
              }}
              options={MONACO_EDITOR_OPTIONS}
            />
          </Suspense>
        </FlexElement>
        {bodyError ? (
          <Text size="small" className={styles.error}>
            {bodyError}
          </Text>
        ) : null}
      </FlexElement>

      <FlexElement dimensionX="fill" direction="vertical" gap={8} alignment="leftTop">
        <Text size="small" className={styles.label}>
          Trigger
        </Text>
      </FlexElement>
      <FlexElement dimensionX="fill" direction="horizontal" alignment="leftTop" gap={8} className={styles.triggerSection}>
        <Select
          options={collectionOptions}
          value={collection}
          onChange={(value) => setCollection(value as string)}
          placeholder="Select bucket or collection"
          dimensionX="fill"
        />
        <Select
          options={TRIGGER_TYPE_OPTIONS.map((option) => ({
            label: option.label,
            value: option.value,
          }))}
          value={type}
          onChange={(value) => setType(value as WebhookTrigger["options"]["type"])}
          placeholder="Select type"
          dimensionX="fill"
        />
        <Checkbox
          label="Active"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
      </FlexElement>

      {saveError ? (
        <Text size="small" className={styles.error} role="alert">
          {saveError}
        </Text>
      ) : null}

      <FlexElement dimensionX="fill" alignment="rightCenter" gap={10} className={styles.actions}>
        <Button variant="solid" color="default" onClick={handleCancel}>
          <Icon name="close" />
          Cancel
        </Button>
        <Button
          variant="solid"
          color="primary"
          onClick={handleSave}
          disabled={isSaveDisabled}
        >
          <Icon name={isEditMode ? "pencil" : "plus"} />
          {saveButtonLabel}
        </Button>
      </FlexElement>
    </FlexElement>
  );
};

export default AddWebhookForm;
