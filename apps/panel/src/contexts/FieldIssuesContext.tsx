import {createContext, useContext, useEffect, useId} from "react";

export type FieldIssueReporter = (fieldKey: string, message: string | null, sourceId: string) => void;

const FieldIssuesContext = createContext<FieldIssueReporter | null>(null);

export const FieldIssuesProvider = FieldIssuesContext.Provider;

export function useReportFieldIssue(fieldKey: string, message: string | null) {
  const report = useContext(FieldIssuesContext);
  const sourceId = useId();
  useEffect(() => {
    if (!report) return;
    report(fieldKey, message, sourceId);
  }, [report, fieldKey, message, sourceId]);
  useEffect(() => {
    if (!report) return;
    return () => report(fieldKey, null, sourceId);
  }, [report, fieldKey, sourceId]);
}
