import {useEffect, useRef, useState} from "react";
import {RichTextInput} from "@spica/ui-kit";
import type {TypeChangeEvent} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import FieldShell from "../field-shell/FieldShell";
import styles from "./RichTextFieldInput.module.scss";

interface RichTextFieldInputProps {
  fieldKey: string;
  title?: string;
  description?: string;
  value?: string;
  placeholder?: string;
  onChange?: (event: TypeChangeEvent<string>) => void;
}

const EMPTY_PARAGRAPH = "<p></p>";

const normalize = (value: unknown) =>
  typeof value === "string" && value.length ? value : EMPTY_PARAGRAPH;

/**
 * The ui-kit editor reads its value only when it mounts and focuses itself on mount.
 * It is remounted whenever the form value changes from outside (prefill, reset), and
 * focus it grabbed on its own is given back so the drawer opens at the top.
 */
const RichTextFieldInput = ({
  fieldKey,
  title,
  description,
  value,
  placeholder,
  onChange
}: RichTextFieldInputProps) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef(normalize(value));
  const userInteracted = useRef(false);
  const [editorVersion, setEditorVersion] = useState(0);

  useEffect(() => {
    const incoming = normalize(value);
    if (incoming === lastEmitted.current) return;
    lastEmitted.current = incoming;
    setEditorVersion(version => version + 1);
  }, [value]);

  useEffect(() => {
    if (userInteracted.current) return;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement as HTMLElement | null;
      if (active && wrapperRef.current?.contains(active)) active.blur();
    });
    return () => cancelAnimationFrame(frame);
  }, [editorVersion]);

  return (
    <FieldShell label={title} description={description}>
      <div
        ref={wrapperRef}
        className={styles.editor}
        onPointerDown={() => {
          userInteracted.current = true;
        }}
        onKeyDown={() => {
          userInteracted.current = true;
        }}
      >
        <RichTextInput
          key={editorVersion}
          value={lastEmitted.current}
          placeHolder={placeholder}
          onChange={next => {
            lastEmitted.current = normalize(next);
            onChange?.({key: fieldKey, value: next});
          }}
        />
      </div>
    </FieldShell>
  );
};

export default RichTextFieldInput;
