"use client";
import { useEffect, useRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

/**
 * Caret-safe text inputs for the canvas.
 *
 * A React-controlled `value` can be rewritten under the caret: ReactFlow hands nodes a `data`
 * prop that lags its own store (xyflow #5504) and, even with a perfectly fresh value, React's
 * value write during IME / mobile-autocorrect composition forces the caret to the end ("type
 * one letter, jump to the end"). These inputs are therefore uncontrolled while the user is
 * editing them — React never touches the live value or the caret — and stream edits out via
 * `onInput`. Store changes made elsewhere (undo/redo, Enhance, loading a canvas) are pushed
 * into the DOM only while the input is not focused.
 */
function useCaretSafe<T extends HTMLInputElement | HTMLTextAreaElement>(value: string, onValue: (v: string) => void) {
  const ref = useRef<T | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  // External changes land only while nobody is typing here; while this element has focus the
  // DOM is the user's and React must not touch it. activeElement is the ground truth — synthetic
  // focus handlers are unreliable (and unnecessary) for this.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.value !== value) el.value = value;
  }, [value]);

  // On blur, reconcile with the store in case an external change arrived while the user was
  // editing. A native listener — synthetic blur handlers are as unreliable as focus ones.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reconcile = () => {
      if (el.value !== valueRef.current) el.value = valueRef.current;
    };
    el.addEventListener("blur", reconcile);
    return () => el.removeEventListener("blur", reconcile);
  }, []);

  return {
    ref,
    onInput: (e: { currentTarget: T }) => onValue(e.currentTarget.value),
  };
}

type TextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "defaultValue" | "onChange" | "onInput"> & {
  value: string;
  onValue: (v: string) => void;
};

export function CaretSafeTextarea({ value, onValue, ...rest }: TextareaProps) {
  const safe = useCaretSafe<HTMLTextAreaElement>(value, onValue);
  return <textarea {...rest} ref={safe.ref} defaultValue={value} onInput={safe.onInput} />;
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "onInput"> & {
  value: string;
  onValue: (v: string) => void;
};

export function CaretSafeInput({ value, onValue, ...rest }: InputProps) {
  const safe = useCaretSafe<HTMLInputElement>(value, onValue);
  return <input {...rest} ref={safe.ref} defaultValue={value} onInput={safe.onInput} />;
}
