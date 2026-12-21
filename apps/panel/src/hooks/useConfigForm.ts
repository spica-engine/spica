import {useCallback, useEffect, useMemo, useState} from "react";
import isEqual from "lodash/isEqual";
import type {ConfigSchemaProperty} from "../store/api/configApi";
import {useUpdateConfigMutation} from "../store/api/configApi";
import {prepareOptions, sanitizeForSave, setNestedValue} from "../pages/config/configHelpers";
import {validateConfigOptions} from "../pages/config/configValidation";

export type ConfigSaveStatus = {kind: "success" | "error"; message: string} | null;

function describeSaveError(error: unknown): string {
  const data = (error as {data?: {message?: unknown}} | undefined)?.data;
  const message = Array.isArray(data?.message) ? data?.message.join(", ") : data?.message;
  return typeof message === "string" && message ? `Could not save: ${message}` : "Could not save the configuration.";
}

type UseConfigFormParams = {
  module: string | undefined;
  initialOptions: Record<string, unknown> | undefined;
  moduleSchema: ConfigSchemaProperty | undefined;
  is404?: boolean;
  onSaveSuccess?: () => void;
};

export function useConfigForm({module, initialOptions, moduleSchema, is404, onSaveSuccess}: UseConfigFormParams) {
  const [options, setOptions] = useState<Record<string, unknown>>({});
  const [baseline, setBaseline] = useState<Record<string, unknown>>({});
  const [saveStatus, setSaveStatus] = useState<ConfigSaveStatus>(null);
  const [updateConfig, {isLoading: isSaving}] = useUpdateConfigMutation();

  useEffect(() => {
    if (initialOptions) {
      const prepared = prepareOptions(initialOptions, moduleSchema);
      setOptions(prepared);
      setBaseline(prepared);
    } else if (is404) {
      setOptions({});
      setBaseline({});
    }
  }, [initialOptions, moduleSchema, is404]);

  const hasChanges = useMemo(() => !isEqual(options, baseline), [options, baseline]);
  const errors = useMemo(() => validateConfigOptions(moduleSchema, options), [moduleSchema, options]);
  const hasErrors = Object.keys(errors).length > 0;

  const handleUpdate = useCallback((path: string, value: unknown) => {
    setSaveStatus(null);
    setOptions(prev => setNestedValue(prev, path, value));
  }, []);

  const handleSave = useCallback(async () => {
    if (!module || !hasChanges || hasErrors) return;
    const sanitized = sanitizeForSave(options, moduleSchema);
    try {
      await updateConfig({module, options: sanitized}).unwrap();
      const refreshed = prepareOptions(sanitized, moduleSchema);
      setBaseline(refreshed);
      setOptions(refreshed);
      setSaveStatus({kind: "success", message: "Changes saved."});
      onSaveSuccess?.();
    } catch (error) {
      setSaveStatus({kind: "error", message: describeSaveError(error)});
    }
  }, [module, options, hasChanges, hasErrors, updateConfig, moduleSchema, onSaveSuccess]);

  const handleBatchUpdate = useCallback((updater: (prev: Record<string, unknown>) => Record<string, unknown>) => {
    setSaveStatus(null);
    setOptions(updater);
  }, []);

  const handleReset = useCallback((resetOptions?: Record<string, unknown>) => {
    const initial = resetOptions
      ? prepareOptions(resetOptions, moduleSchema)
      : {};
    setOptions(initial);
    setSaveStatus(null);
  }, [moduleSchema]);

  return {
    options,
    setOptions,
    hasChanges,
    isSaving,
    errors,
    hasErrors,
    saveStatus,
    handleUpdate,
    handleBatchUpdate,
    handleSave,
    handleReset
  };
}
