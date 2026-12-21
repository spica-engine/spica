import {useEffect, useState} from "react";
import {useSelector} from "react-redux";
import {selectToken} from "../store";

const SAFE_INLINE_TYPE = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|video\/|audio\/|application\/pdf|text\/plain)/;

export function safeBlobType(type: string | undefined): string {
  if (type && SAFE_INLINE_TYPE.test(type)) return type;
  return "text/plain";
}

export function useAuthorizedObjectUrl(url: string | undefined, contentType?: string) {
  const token = useSelector(selectToken);
  const [objectUrl, setObjectUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<number | string | null>(null);

  useEffect(() => {
    if (!url) {
      setObjectUrl(undefined);
      setError(null);
      return;
    }
    let created: string | undefined;
    let cancelled = false;
    setError(null);
    fetch(url, {headers: token ? {Authorization: `IDENTITY ${token}`} : {}})
      .then(async response => {
        if (!response.ok) throw response.status;
        const data = await response.blob();
        if (cancelled) return;
        created = URL.createObjectURL(new Blob([data], {type: safeBlobType(contentType || data.type)}));
        setObjectUrl(created);
      })
      .catch(reason => {
        if (cancelled) return;
        setObjectUrl(undefined);
        setError(typeof reason === "number" ? reason : "network");
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [url, token, contentType]);

  return {objectUrl, error};
}
