/**
 * @owner Kanan Gasimov
 * email: rio.kenan@gmail.com
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useParams, useNavigate} from "react-router-dom";
import type {KeyboardEvent} from "react";
import {
  functionApi,
  useGetFunctionQuery,
  useGetFunctionIndexQuery,
  useUpdateFunctionIndexMutation,
  useUpdateFunctionMutation,
  useDeleteFunctionMutation,
  useGetFunctionInformationQuery,
  useInjectEnvVarMutation,
  useEjectEnvVarMutation,
  useInjectSecretMutation,
  useEjectSecretMutation,
} from "../../store/api/functionApi";
import type {FunctionTrigger, ResolvedEnvVar, ResolvedSecret} from "../../store/api/functionApi";
import {useAppDispatch} from "../../store/hook";
import Loader from "../../components/atoms/loader/Loader";
import FunctionModal from "../../components/prefabs/navigations/function/FunctionModal";
import FunctionDeleteConfirmation from "./components/FunctionDeleteConfirmation";
import FunctionEditorLayout from "./components/FunctionEditorLayout";
import FunctionEditorPanel, {type SaveFeedback} from "./components/FunctionEditorPanel";
import type {CodeEditorApi, EditorDiagnostic} from "./components/CodeEditor";
import {validateCron} from "./utils/cron";
import FunctionHeader from "./components/FunctionHeader";
import FunctionLogFooter from "./components/FunctionLogFooter";
import FunctionSidebar from "./components/FunctionSidebar";
import styles from "./FunctionPage.module.scss";
import { idOf } from "../../utils/recordKey";

type BuildDiagnostic = {text?: string; message?: string; start?: {line?: number; column?: number}};

function toSaveFeedback(error: unknown): SaveFeedback {
  const data = (error as {data?: unknown})?.data;
  const diagnostics = Array.isArray(data)
    ? data
    : Array.isArray((data as {message?: unknown})?.message)
      ? ((data as {message: unknown[]}).message)
      : null;
  if (diagnostics && diagnostics.length) {
    return {
      kind: "build",
      diagnostics: (diagnostics as BuildDiagnostic[]).map(diagnostic => ({
        line: diagnostic.start?.line ?? 1,
        column: diagnostic.start?.column ?? 1,
        message: diagnostic.text ?? diagnostic.message ?? String(diagnostic),
      })),
    };
  }
  const message =
    typeof data === "string"
      ? data
      : (data as {message?: string})?.message ?? (error as {error?: string})?.error ?? "The code could not be saved.";
  return {kind: "error", message};
}

const IMPORT_REGEX = /^import\s+\*\s+as\s+(\w+)\s+from\s+["']\.\.\/\.\.\/([^/]+)\/\.build["'];?\s*$/gm;

const FunctionPage = () => {
  const {functionId = ""} = useParams<{functionId: string}>();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const {data: fn, isLoading: isFnLoading} = useGetFunctionQuery(functionId, {
    skip: !functionId,
  });
  const {
    data: indexData,
    isLoading: isIndexLoading,
    error: indexError,
  } = useGetFunctionIndexQuery(functionId, {
    skip: !functionId,
  });
  const isIndexMissing = (indexError as {status?: number} | undefined)?.status === 404;
  const editorApiRef = useRef<CodeEditorApi | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedback | null>(null);
  const {data: information} = useGetFunctionInformationQuery();
  const [updateIndex, {isLoading: isIndexSaving}] = useUpdateFunctionIndexMutation();
  const [updateFunction] = useUpdateFunctionMutation();
  const [deleteFunction, {isLoading: isDeleting, error: deleteError}] = useDeleteFunctionMutation();
  const [injectEnvVar] = useInjectEnvVarMutation();
  const [ejectEnvVar] = useEjectEnvVarMutation();
  const [injectSecret] = useInjectSecretMutation();
  const [ejectSecret] = useEjectSecretMutation();

  const [code, setCode] = useState("");
  const [lastSavedCode, setLastSavedCode] = useState("");
  const [lastSaveTime, setLastSaveTime] = useState<Date | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showLogs, setShowLogs] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [localTriggers, setLocalTriggers] = useState<FunctionTrigger[]>([]);
  const [localEnvVars, setLocalEnvVars] = useState<ResolvedEnvVar[]>([]);
  const [localSecrets, setLocalSecrets] = useState<ResolvedSecret[]>([]);
  const [isSidebarSaving, setIsSidebarSaving] = useState(false);
  const [isNameEditing, setIsNameEditing] = useState(false);
  const [editingName, setEditingName] = useState("");

  const serverTriggers = useMemo<FunctionTrigger[]>(() => {
    if (!fn) return [];
    if (Array.isArray(fn.triggers)) return fn.triggers;
    if (fn.triggers) {
      return Object.entries(fn.triggers as Record<string, any>).map(([handler, desc]) => ({
        handler,
        type: desc.type,
        active: desc.active,
        options: desc.options ?? {},
      }));
    }
    return [];
  }, [fn]);

  useEffect(() => {
    setCode("");
    setLastSavedCode("");
    setLastSaveTime(null);
    setSaveFeedback(null);
  }, [functionId]);

  useEffect(() => {
    if (indexData?.index != null) {
      setCode(indexData.index);
      setLastSavedCode(indexData.index);
    }
  }, [indexData]);

  useEffect(() => {
    if (fn) {
      setLocalTriggers(serverTriggers);
      setLocalEnvVars(fn.env_vars ?? []);
      setLocalSecrets(fn.secrets ?? []);
    }
  }, [fn, serverTriggers]);

  const handlers = useMemo(() => {
    const re = /^\s*export +(async +)?function\s+(\w+)\s*\(|^\s*export +(default)\s+(async +)?function\s*\(|^\s*export +(let|var|const)\s*(\w+)\s*=\s*(function\s*)?\(/gm;
    const result: string[] = [];
    let groups;
    while ((groups = re.exec(code)) !== null) {
      if (groups.index === re.lastIndex) re.lastIndex++;
      const names = groups
        .slice(1)
        .filter(Boolean)
        .filter(n => !["async", "const", "var", "let", "function"].includes(n.trim()));
      result.push(...names);
    }
    return result;
  }, [code]);

  const importedFunctionIds = useMemo(() => {
    const ids: string[] = [];
    const re = new RegExp(IMPORT_REGEX.source, IMPORT_REGEX.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(code)) !== null) ids.push(m[2]);
    return ids;
  }, [code]);

  const [extraLibs, setExtraLibs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (importedFunctionIds.length === 0) {
      setExtraLibs({});
      return;
    }

    const subscriptions = importedFunctionIds.map(id =>
      dispatch(functionApi.endpoints.getFunctionIndex.initiate(id))
    );

    Promise.all(subscriptions.map(s => s.unwrap())).then(results => {
      const libs: Record<string, string> = {};
      importedFunctionIds.forEach((id, i) => {
        if (results[i]?.index) libs[id] = results[i].index;
      });
      setExtraLibs(libs);
    }).catch(() => {});

    return () => {
      subscriptions.forEach(s => s.unsubscribe());
    };
  }, [importedFunctionIds, dispatch]);

  const hasUnsavedChanges = code !== lastSavedCode;
  const hasSidebarChanges =
    JSON.stringify(localTriggers) !== JSON.stringify(serverTriggers) ||
    JSON.stringify(localEnvVars) !== JSON.stringify(fn?.env_vars ?? []) ||
    JSON.stringify(localSecrets) !== JSON.stringify(fn?.secrets ?? []);

  const checkSyntax = useCallback(async (): Promise<boolean> => {
    let errors: EditorDiagnostic[] = [];
    try {
      errors = (await editorApiRef.current?.getSyntaxErrors()) ?? [];
    } catch {
      errors = [];
    }
    if (errors.length) {
      setSaveFeedback({kind: "syntax", diagnostics: errors});
      return false;
    }
    return true;
  }, []);

  const saveIndex = useCallback(
    async (id: string) => {
      try {
        await updateIndex({id, index: code}).unwrap();
        setLastSavedCode(code);
        setLastSaveTime(new Date());
        setSaveFeedback(null);
        return true;
      } catch (error) {
        setSaveFeedback(toSaveFeedback(error));
        return false;
      }
    },
    [code, updateIndex]
  );

  const handleSaveIndex = useCallback(async () => {
    if (!functionId || isIndexSaving) return;
    if (!(await checkSyntax())) return;
    await saveIndex(functionId);
  }, [functionId, isIndexSaving, checkSyntax, saveIndex]);

  const handleSaveSidebar = useCallback(async () => {
    if (!fn || !idOf(fn) || isSidebarSaving) return;
    if (hasUnsavedChanges && !(await checkSyntax())) return;
    const invalidSchedule = localTriggers
      .map(trigger => ({trigger, result: trigger.type === "schedule" ? validateCron(trigger.options?.frequency ?? "") : null}))
      .find(({trigger, result}) => (result && !result.valid) || (trigger.type === "schedule" && !trigger.options?.timezone));
    if (invalidSchedule) {
      const reason =
        invalidSchedule.result && !invalidSchedule.result.valid ? invalidSchedule.result.error : "Timezone is required";
      setSaveFeedback({kind: "error", message: `Trigger "${invalidSchedule.trigger.handler ?? "schedule"}": ${reason}`});
      return;
    }
    setIsSidebarSaving(true);
    try {
      const triggersChanged = JSON.stringify(localTriggers) !== JSON.stringify(serverTriggers);

      if (triggersChanged) {
        const triggersMap = localTriggers.reduce<Record<string, any>>((acc, trigger, i) => {
          const key = trigger.handler ?? (i === 0 ? "default" : `handler_${i}`);
          acc[key] = {type: trigger.type, active: trigger.active ?? true, options: trigger.options};
          return acc;
        }, {});

        await updateFunction({
          id: idOf(fn)!,
          body: {name: fn.name, language: fn.language, timeout: fn.timeout, category: fn.category, warmWorkers: fn.warmWorkers, concurrencyPerWorker: fn.concurrencyPerWorker, triggers: triggersMap},
        }).unwrap();
      }

      const serverEnvVarIds = new Set((fn.env_vars ?? []).map(v => idOf(v)!));
      const localEnvVarIds = new Set(localEnvVars.map(v => idOf(v)!));

      for (const v of localEnvVars) {
        if (!serverEnvVarIds.has(idOf(v)!)) {
          await injectEnvVar({functionId: idOf(fn)!, envVarId: idOf(v)!}).unwrap();
        }
      }
      for (const v of fn.env_vars ?? []) {
        if (!localEnvVarIds.has(idOf(v)!)) {
          await ejectEnvVar({functionId: idOf(fn)!, envVarId: idOf(v)!}).unwrap();
        }
      }

      const serverSecretIds = new Set((fn.secrets ?? []).map(s => idOf(s)!));
      const localSecretIds = new Set(localSecrets.map(s => idOf(s)!));

      for (const s of localSecrets) {
        if (!serverSecretIds.has(idOf(s)!)) {
          await injectSecret({functionId: idOf(fn)!, secretId: idOf(s)!}).unwrap();
        }
      }
      for (const s of fn.secrets ?? []) {
        if (!localSecretIds.has(idOf(s)!)) {
          await ejectSecret({functionId: idOf(fn)!, secretId: idOf(s)!}).unwrap();
        }
      }

      if (hasUnsavedChanges) {
        await saveIndex(idOf(fn)!);
      }
    } catch (error) {
      setSaveFeedback(toSaveFeedback(error));
    } finally {
      setIsSidebarSaving(false);
    }
  }, [fn, localTriggers, serverTriggers, localEnvVars, localSecrets, isSidebarSaving, updateFunction, injectEnvVar, ejectEnvVar, injectSecret, ejectSecret, hasUnsavedChanges, checkSyntax, saveIndex]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!functionId) return;
    try {
      await deleteFunction(functionId).unwrap();
      navigate("/dashboard");
    } finally {
      setIsDeleteOpen(false);
    }
  }, [functionId, deleteFunction, navigate]);

  const handleNameEditStart = useCallback(() => {
    if (!fn) return;
    setEditingName(fn.name);
    setIsNameEditing(true);
  }, [fn]);

  const handleNameEditSave = useCallback(async () => {
    if (!fn || !idOf(fn) || !editingName.trim()) {
      setIsNameEditing(false);
      return;
    }
    const newName = editingName.trim();
    if (newName !== fn.name) {
      try {
        await updateFunction({
          id: idOf(fn)!,
          body: {name: newName, language: fn.language, timeout: fn.timeout, category: fn.category, warmWorkers: fn.warmWorkers, concurrencyPerWorker: fn.concurrencyPerWorker, triggers: fn.triggers as any},
        }).unwrap();
      } catch {
        // revert on error
      }
    }
    setIsNameEditing(false);
  }, [fn, editingName, updateFunction]);

  const handleNameEditKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") handleNameEditSave();
      if (e.key === "Escape") setIsNameEditing(false);
    },
    [handleNameEditSave]
  );

  const toggleLogs = useCallback(() => setShowLogs(prev => !prev), []);
  const toggleSidebar = useCallback(() => setShowSidebar(prev => !prev), []);

  const defaultLogHandlerName = useMemo(() => {
    const triggers = fn?.triggers;
    if (Array.isArray(triggers) && triggers.length > 0) {
      return triggers[0].handler ?? "default";
    }
    if (triggers && typeof triggers === "object") {
      const firstKey = Object.keys(triggers)[0];
      if (firstKey) {
        return firstKey;
      }
    }
    return "default";
  }, [fn]);

  const editorLanguage = fn?.language === "typescript" ? "typescript" : "javascript";

  const deleteErrorMessage = deleteError
    ? (deleteError as {data?: {message?: string}; message?: string})?.data?.message ??
      (deleteError as Error)?.message ??
      "Delete failed"
    : undefined;

  if (isFnLoading || isIndexLoading) {
    return (
      <div className={styles.loadingContainer}>
        <Loader />
      </div>
    );
  }

  if (!fn) {
    return <div className={styles.emptyState}>Function not found</div>;
  }

  return (
    <>
      <FunctionEditorLayout
        showSidebar={showSidebar}
        header={
          <FunctionHeader
            functionName={fn.name}
            isNameEditing={isNameEditing}
            editingName={editingName}
            onEditStart={handleNameEditStart}
            onEditingNameChange={setEditingName}
            onEditSave={handleNameEditSave}
            onEditKeyDown={handleNameEditKeyDown}
            onOpenConfiguration={() => setIsEditOpen(true)}
            onSaveCode={handleSaveIndex}
            onToggleSidebar={toggleSidebar}
            showSidebar={showSidebar}
            hasUnsavedChanges={hasUnsavedChanges}
            isSaving={isIndexSaving}
            lastSaveTime={lastSaveTime}
          />
        }
        editor={
          <FunctionEditorPanel
            code={code}
            language={editorLanguage}
            onChange={setCode}
            onSave={handleSaveIndex}
            functionId={functionId}
            extraLibs={extraLibs}
            apiRef={editorApiRef}
            isIndexMissing={isIndexMissing && lastSavedCode === "" && !lastSaveTime}
            feedback={saveFeedback}
            onDismissFeedback={() => setSaveFeedback(null)}
          />
        }
        footer={
          <FunctionLogFooter
            functionId={functionId}
            functionName={fn.name}
            defaultHandlerName={defaultLogHandlerName}
            isOpen={showLogs}
            onToggle={toggleLogs}
          />
        }
        sidebar={
          <FunctionSidebar
            showSidebar={showSidebar}
            code={code}
            functionId={functionId}
            triggers={localTriggers}
            enqueuers={information?.enqueuers ?? []}
            handlers={handlers}
            envVars={localEnvVars}
            secrets={localSecrets}
            hasChanges={hasSidebarChanges}
            isSaving={isSidebarSaving}
            hasUnsavedCodeChanges={hasUnsavedChanges}
            onCodeChange={setCode}
            onTriggersChange={setLocalTriggers}
            onEnvVarsChange={setLocalEnvVars}
            onSecretsChange={setLocalSecrets}
            onSave={handleSaveSidebar}
          />
        }
      />

      <FunctionModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        functionToEdit={fn}
        onSaved={() => setIsEditOpen(false)}
      />

      <FunctionDeleteConfirmation
        isOpen={isDeleteOpen}
        functionName={fn.name}
        loading={isDeleting}
        error={deleteErrorMessage}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setIsDeleteOpen(false)}
      />
    </>
  );
};

export default FunctionPage;
