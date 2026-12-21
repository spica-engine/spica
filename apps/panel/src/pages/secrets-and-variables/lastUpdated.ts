import {idOf, type SystemRecord} from "../../utils/recordKey";
import {timestampFromId} from "../../utils/idTimestamp";

export function lastUpdated(record: SystemRecord & {updated_at?: string}): string {
  const time = record.updated_at ? Date.parse(record.updated_at) : timestampFromId(idOf(record));
  if (time === undefined || Number.isNaN(time)) return "—";
  return new Date(time).toLocaleString();
}
