import {useCallback, useEffect, useRef, useState} from "react";

type ClipboardSource = string | (() => Promise<string>);

async function writeToClipboard(source: ClipboardSource) {
  if (typeof source == "string") {
    return navigator.clipboard.writeText(source);
  }

  // Safari drops the user gesture across an await, so async text has to be handed over as a
  // pending ClipboardItem instead of being awaited before writeText.
  if (typeof ClipboardItem != "undefined" && ClipboardItem.supports?.("text/plain") !== false) {
    const blob = source().then(text => new Blob([text], {type: "text/plain"}));
    return navigator.clipboard.write([new ClipboardItem({"text/plain": blob})]);
  }

  return navigator.clipboard.writeText(await source());
}

export function useClipboard(resetAfterMs = 2000) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (source: ClipboardSource) => {
      clearTimeout(timer.current);
      try {
        await writeToClipboard(source);
        setStatus("copied");
      } catch {
        setStatus("failed");
      }
      timer.current = setTimeout(() => setStatus("idle"), resetAfterMs);
    },
    [resetAfterMs]
  );

  return {status, copied: status == "copied", copy};
}
