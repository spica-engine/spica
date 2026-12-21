import {useCallback, useMemo} from "react";
import {useGetBucketsQuery} from "../../../../store/api/bucketApi";
import {idOf} from "../../../../utils/recordKey";

const BUCKET_PREFIX = "bucket_";

export function useCollectionLabels() {
  const {data: buckets = []} = useGetBucketsQuery();

  const bucketTitles = useMemo(() => {
    const counts = new Map<string, number>();
    buckets.forEach(bucket => counts.set(bucket.title, (counts.get(bucket.title) ?? 0) + 1));
    const titles = new Map<string, string>();
    buckets.forEach(bucket => {
      const id = idOf(bucket);
      if (!id) return;
      const duplicate = (counts.get(bucket.title) ?? 0) > 1;
      titles.set(id, duplicate ? `${bucket.title} (…${id.slice(-6)})` : bucket.title);
    });
    return titles;
  }, [buckets]);

  const labelFor = useCallback(
    (collection: string | undefined): string => {
      if (!collection) return "-";
      if (collection.startsWith(BUCKET_PREFIX)) {
        const title = bucketTitles.get(collection.slice(BUCKET_PREFIX.length));
        return title ? `Bucket: ${title}` : `Bucket: ${collection.slice(BUCKET_PREFIX.length)}`;
      }
      return `System: ${collection}`;
    },
    [bucketTitles]
  );

  return {labelFor, isBucketCollection: (collection: string) => collection.startsWith(BUCKET_PREFIX)};
}

export function isValidWebhookUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  const data = (error as {data?: unknown})?.data;
  if (typeof data === "string") return data;
  const message = (data as {message?: unknown})?.message;
  if (Array.isArray(message)) return message.join(", ");
  if (typeof message === "string") return message;
  return (error as {error?: string})?.error ?? fallback;
}
