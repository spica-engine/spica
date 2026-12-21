import {useInputRepresenter, Drawer} from "@spica/ui-kit";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useLocation, useNavigate, useParams} from "react-router-dom";
import styles from "./BucketEntryDrawer.module.scss";
import type {BucketType} from "src/store/api/bucketApi";
import type {TypeInputRepresenterError} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import type {RelationStackEntry} from "./relationNavigation";
import {FIELD_REGISTRY} from "../../../domain/fields";
import {
  BucketEntryService,
  describeApiError,
  fieldErrorsFromMessage,
  type IBucketApiClient,
  type ValidationErrors
} from "./services";
import {useBucketEntryForm, useValueProperties} from "./hooks";
import {BucketEntryForm} from "../../molecules/BucketEntryForm";
import {BucketEntryActions} from "../../molecules/BucketEntryActions";
import Confirmation from "../../molecules/confirmation/Confirmation";
import {useCreateBucketEntryMutation, useUpdateBucketEntryMutation} from "../../../store/api/bucketApi";
import AutoRelationFieldInput from "../../molecules/auto-relation-field-input/AutoRelationFieldInput";
import {buildEntryFieldOverrides} from "../../atoms/entry-field-overrides/entryFieldOverrides";
import ErrorBoundary from "../../atoms/error-boundary/ErrorBoundary";
import {FieldIssuesProvider, type FieldIssueReporter} from "../../../contexts/FieldIssuesContext";
import {idOf, keyOf, omitKey, DEFAULT_KEY_FIELD} from "../../../utils/recordKey";
import {useKeyField} from "../../../hooks/useKeyField";
import {formattedMatchesEntry} from "./relationLabelFreshness";
import {isSameFormValue} from "./formValueEquality";
import {useDrawerWidth} from "./useDrawerWidth";

const FOCUSABLE =
  "input:not([type=hidden]):not([tabindex='-1']), textarea, select, [contenteditable='true'], button";

type FieldIssue = {fieldKey: string; message: string};

export interface BucketEntryDrawerProps {
  bucket: BucketType;
  isOpen: boolean;
  onClose: () => void;
  service?: BucketEntryService;
  onEntryCreated?: (entry: any) => void;
  /** When provided, the drawer opens in edit mode with these values pre-filled */
  entry?: Record<string, any> | null;
  /** Present when the user arrived here by following a relation from another document. */
  onBack?: () => void;
}

const BucketEntryDrawer = ({
  bucket,
  isOpen,
  onClose,
  service: injectedService,
  onEntryCreated,
  entry,
  onBack
}: BucketEntryDrawerProps) => {
  const isEditMode = entry != null;
  const keyField = useKeyField(idOf(bucket)!) ?? DEFAULT_KEY_FIELD;
  const entryKey = keyOf(entry, keyField);
  const drawerWidth = useDrawerWidth();

  const navigate = useNavigate();
  const location = useLocation();
  const {bucketId: currentBucketId = "", entryId: currentEntryId = ""} = useParams<{
    bucketId: string;
    entryId: string;
  }>();

  const [createBucketEntry] = useCreateBucketEntryMutation();
  const [updateBucketEntry] = useUpdateBucketEntryMutation();

  const bodyRef = useRef<HTMLDivElement>(null);
  const labelReadyReappliedRef = useRef(false);
  const issuesRef = useRef<Map<string, FieldIssue>>(new Map());
  const sessionSignatureRef = useRef<string | null>(null);
  const isDirtyRef = useRef(false);
  const [sessionId, setSessionId] = useState(0);
  const [isDirty, setIsDirtyState] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

  const setIsDirty = useCallback((dirty: boolean) => {
    isDirtyRef.current = dirty;
    setIsDirtyState(dirty);
  }, []);

  const apiClient: IBucketApiClient = useMemo(
    () => ({
      createEntry: (bucketId: string, data: Record<string, any>) =>
        createBucketEntry({bucketId, data}).unwrap()
    }),
    [createBucketEntry]
  );

  const service = useMemo(
    () => injectedService || new BucketEntryService(FIELD_REGISTRY, apiClient),
    [injectedService, apiClient]
  );

  const formattedProperties = useValueProperties(bucket, isEditMode ? entry : null);
  const propertyKeys = useMemo(
    () => Object.keys(formattedProperties).join(","),
    [formattedProperties]
  );

  const [formState, formActions] = useBucketEntryForm({
    properties: formattedProperties,
    requiredFields: bucket.required || [],
    service
  });

  const reportIssue: FieldIssueReporter = useCallback((fieldKey, message, sourceId) => {
    if (message) issuesRef.current.set(sourceId, {fieldKey, message});
    else issuesRef.current.delete(sourceId);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      sessionSignatureRef.current = null;
      return;
    }
    const signature = String(entryKey ?? "");
    if (sessionSignatureRef.current === signature && isDirtyRef.current) return;
    sessionSignatureRef.current = signature;
    labelReadyReappliedRef.current = false;
    issuesRef.current.clear();
    setIsDirty(false);
    setSubmitError(null);
    setPendingLeave(null);
    formActions.setErrors({});
    if (isEditMode && entry) formActions.setValue(omitKey(entry, keyField));
    else formActions.reset();
    setSessionId(id => id + 1);
  }, [isOpen, entryKey, propertyKeys]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      const body = bodyRef.current;
      if (!body) return;
      body.scrollTop = 0;
      body.querySelector<HTMLElement>(FOCUSABLE)?.focus({preventScroll: true});
    }, 120);
    return () => window.clearTimeout(timer);
  }, [isOpen, sessionId]);

  // useInputRepresenter only re-reads relation labels when the value changes, so the
  // entry is re-applied once every relation's async labels have loaded.
  useEffect(() => {
    if (labelReadyReappliedRef.current || !isOpen || !isEditMode || !entry) return;
    if (isDirtyRef.current) return;

    const relationEntries = Object.entries(formattedProperties).filter(
      ([, p]) => (p as any)?.type === "relation"
    );
    if (relationEntries.length === 0) return;

    const hasValue = (key: string) => {
      const value = entry[key];
      return (
        value !== undefined &&
        value !== null &&
        value !== "" &&
        !(Array.isArray(value) && value.length === 0)
      );
    };
    const allReady = relationEntries.every(([key, p]) => {
      const state = (p as any)?.relationState;
      if (state?.stateInitialized !== true) return false;
      if (!hasValue(key)) return true;
      return (
        state.initialFormattedValues !== undefined &&
        formattedMatchesEntry(entry[key], state.initialFormattedValues, state.keyField)
      );
    });
    if (!allReady) return;

    labelReadyReappliedRef.current = true;
    const overrides: Record<string, any> = {};
    for (const [key, p] of relationEntries) {
      const formatted = (p as any).relationState?.initialFormattedValues;
      if (formatted === undefined || !hasValue(key)) continue;
      const isOneToMany = (p as any)?.relationType === "onetomany";
      overrides[key] = isOneToMany
        ? Array.isArray(formatted)
          ? formatted
          : [formatted]
        : Array.isArray(formatted)
          ? formatted[0]
          : formatted;
    }

    formActions.setValue({...omitKey(entry, keyField), ...overrides});
  }, [formattedProperties, isOpen, isEditMode, entry]);

  // Latest form value, so change handlers can tell a real edit from an input
  // re-emitting the value it was given (several inputs do this on mount, which
  // used to mark an untouched entry dirty and block the relation-label reapply).
  const formValueRef = useRef(formState.value);
  formValueRef.current = formState.value;

  const handleUserChange = useCallback(
    (next: Record<string, any>) => {
      if (isSameFormValue(formValueRef.current as Record<string, any>, next)) return;
      formActions.setValue(next);
      setIsDirty(true);
      setSubmitError(null);
    },
    [formActions, setIsDirty]
  );

  const guardLeave = useCallback(
    (leave: () => void) => {
      if (isDirty && !isSubmitting) setPendingLeave(() => leave);
      else leave();
    },
    [isDirty, isSubmitting]
  );

  const requestClose = useCallback(() => guardLeave(onClose), [guardLeave, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || pendingLeave) return;
      const active = document.activeElement as HTMLElement | null;
      if (active?.closest("[aria-expanded='true']")) return;
      requestClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, requestClose, pendingLeave]);

  // Following a relation swaps the drawer to the target document. The document we
  // leave is pushed onto a history-state stack so the drawer can offer a Back
  // button; the trail survives browser back/forward and shared deep links.
  const navigateToRelatedDocument = useCallback(
    (targetBucketId: string, documentId: string) => {
      if (!targetBucketId || !documentId) return;
      const previousStack =
        (location.state as {relationStack?: RelationStackEntry[]})?.relationStack ?? [];
      const nextStack: RelationStackEntry[] = currentEntryId
        ? [...previousStack, {bucketId: currentBucketId, entryId: currentEntryId}]
        : previousStack;
      guardLeave(() =>
        navigate(`/bucket/${targetBucketId}/${documentId}`, {state: {relationStack: nextStack}})
      );
    },
    [navigate, currentBucketId, currentEntryId, location.state, guardLeave]
  );

  const typeOverrides = useMemo(
    () =>
      buildEntryFieldOverrides({
        errorClassName: styles.fieldError,
        renderRelation: (props, fieldKey) => {
          const relatedBucketId = props.bucketId ?? (formattedProperties as any)[fieldKey]?.bucketId;
          return (
            <AutoRelationFieldInput
              {...props}
              fieldKey={fieldKey}
              onNavigate={
                relatedBucketId
                  ? (documentId: string) => navigateToRelatedDocument(relatedBucketId, documentId)
                  : undefined
              }
            />
          );
        }
      }),
    [formattedProperties, navigateToRelatedDocument]
  );

  const inputRepresentation = useInputRepresenter({
    properties: formattedProperties,
    onChange: handleUserChange,
    value: formState.value,
    containerClassName: styles.inputFieldContainer,
    errorClassName: styles.fieldError,
    error: formState.errors as TypeInputRepresenterError,
    typeOverrides
  });

  const focusFirstInvalid = useCallback(
    (errors: ValidationErrors) => {
      window.requestAnimationFrame(() => {
        const body = bodyRef.current;
        if (!body) return;
        const id = service.findFirstErrorId(errors, formattedProperties);
        const target =
          (id ? document.getElementById(id) : null) ??
          body.querySelector<HTMLElement>("[aria-invalid='true']");
        if (!target) return;
        target.scrollIntoView({behavior: "smooth", block: "center"});
        target.querySelector<HTMLElement>(FOCUSABLE)?.focus({preventScroll: true});
      });
    },
    [service, formattedProperties]
  );

  const handleSubmit = useCallback(async () => {
    if (isSubmitting) return;
    const requiredFields = bucket.required || [];
    const validation = service.validate(formState.value, formattedProperties, requiredFields);
    const errors: ValidationErrors = {...validation.errors};
    const issues = Array.from(issuesRef.current.values());
    for (const issue of issues) {
      if (issue.fieldKey in formattedProperties && !errors[issue.fieldKey]) {
        errors[issue.fieldKey] = issue.message;
      }
    }

    if (!validation.isValid || issues.length > 0) {
      formActions.setErrors(errors);
      setSubmitError("Some fields need attention before this entry can be saved.");
      focusFirstInvalid(errors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const prepared = service.prepareData(
        formState.value,
        formattedProperties,
        requiredFields,
        isEditMode ? entry : undefined
      );
      if (isEditMode && entryKey) {
        await updateBucketEntry({
          bucketId: idOf(bucket)!,
          entryId: entryKey,
          data: service.toMergePatch(prepared, entry, formattedProperties)
        }).unwrap();
      } else {
        await createBucketEntry({bucketId: idOf(bucket)!, data: prepared}).unwrap();
      }
      setIsDirty(false);
      onEntryCreated?.(true);
      onClose();
    } catch (error) {
      const message = describeApiError(
        error,
        isEditMode ? "Failed to save entry" : "Failed to create entry"
      );
      const fieldErrors = fieldErrorsFromMessage(message, Object.keys(formattedProperties));
      if (Object.keys(fieldErrors).length > 0) {
        formActions.setErrors(fieldErrors);
        focusFirstInvalid(fieldErrors);
      }
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    bucket,
    service,
    formState.value,
    formattedProperties,
    formActions,
    focusFirstInvalid,
    isEditMode,
    entryKey,
    entry,
    updateBucketEntry,
    createBucketEntry,
    setIsDirty,
    onEntryCreated,
    onClose
  ]);

  return (
    <Drawer
      placement="right"
      showCloseButton={false}
      isOpen={isOpen}
      onClose={requestClose}
      size={drawerWidth}
      scrollableContentClassName={styles.scrollableWrapper}
    >
      <div className={styles.drawerContent}>
        <div className={styles.drawerHeader}>
          {onBack && (
            <button
              type="button"
              className={styles.drawerBack}
              onClick={() => guardLeave(onBack)}
              title="Back to previous document"
              aria-label="Back to previous document"
            >
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
          )}
          <div className={styles.drawerHeaderInfo}>
            <div className={styles.drawerTitle}>{isEditMode ? "Edit Entry" : "New Entry"}</div>
            <div className={styles.drawerSubtitle}>
              {bucket.title}&nbsp;·&nbsp;{isEditMode ? "edit document" : "new document"}
              {isEditMode && entryKey && keyField in (bucket.properties ?? {}) ? (
                <>&nbsp;·&nbsp;{entryKey}</>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            className={styles.drawerClose}
            onClick={requestClose}
            aria-label="Close"
            title="Close"
          >
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className={styles.drawerBody} ref={bodyRef}>
          <ErrorBoundary onError={onClose} resetKeys={[isOpen, entryKey]}>
            <FieldIssuesProvider value={reportIssue}>
              <div key={sessionId} className={styles.session}>
                <BucketEntryForm
                  inputRepresentation={inputRepresentation}
                  errors={formState.errors}
                  className={styles.formContent}
                />
              </div>
            </FieldIssuesProvider>
          </ErrorBoundary>
        </div>

        <BucketEntryActions
          onSubmit={handleSubmit}
          onCancel={requestClose}
          isLoading={isSubmitting}
          error={submitError}
          submitButtonText={isEditMode ? "Save changes" : "Save and close"}
        />
      </div>
      {pendingLeave && (
        <Confirmation
          title="Discard changes?"
          description="This entry has unsaved changes. They will be lost."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          showInput={false}
          onConfirm={() => {
            const leave = pendingLeave;
            setPendingLeave(null);
            setIsDirty(false);
            leave();
          }}
          onCancel={() => setPendingLeave(null)}
        />
      )}
    </Drawer>
  );
};

export default BucketEntryDrawer;
