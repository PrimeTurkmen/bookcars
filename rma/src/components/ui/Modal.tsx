"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button, cx } from "./index";
import { useTr } from "@/platform/i18n/client";

const CloseContext = createContext<(() => void) | null>(null);
let openDialogs = 0;
let originalOverflow = "";

const WIDTH = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
} as const;

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  width = "md",
  busy = false,
  protectChanges = false,
  hasChanges = false,
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  width?: keyof typeof WIDTH;
  busy?: boolean;
  protectChanges?: boolean;
  /** For controls that change a value without emitting a native change event. */
  hasChanges?: boolean;
}) {
  const tr = useTr();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLFieldSetElement>(null);
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Native modal dialogs keep focus inside, make the page inert, and restore
  // focus to the opener. The top layer also escapes transformed parent panels.
  useEffect(() => {
    const dialog = dialogRef.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    contentRef.current?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)',
    )?.focus();
    if (openDialogs++ === 0) {
      originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    return () => {
      dialog.close();
      if (--openDialogs === 0) document.body.style.overflow = originalOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (confirmDiscard) keepEditingRef.current?.focus();
    else if (previousFocus.current?.isConnected) previousFocus.current.focus();
  }, [confirmDiscard]);

  useEffect(() => {
    if (!protectChanges || (!dirty && !hasChanges && !busy)) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [protectChanges, dirty, hasChanges, busy]);

  function requestClose() {
    if (busy) return;
    if (protectChanges && (dirty || hasChanges)) {
      previousFocus.current = document.activeElement as HTMLElement | null;
      setConfirmDiscard(true);
    } else onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label={confirmDiscard ? tr("Discard unsaved changes?", "Закрыть без сохранения?") : title}
      aria-modal="true"
      aria-busy={busy}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]):not(:disabled)',
        )).filter((control) => control.getClientRects().length > 0 && control.tabIndex >= 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (confirmDiscard) setConfirmDiscard(false);
        else requestClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) requestClose();
      }}
      className={cx("fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-hidden rounded-card border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-black/45", WIDTH[width])}
    >
      <CloseContext.Provider value={requestClose}>
      <div
        className="flex max-h-[92dvh] flex-col"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line-soft px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-ink">{confirmDiscard ? tr("Discard unsaved changes?", "Закрыть без сохранения?") : title}</h2>
            {!confirmDiscard && subtitle && <div className="mt-0.5 text-sm text-ink-2">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={() => confirmDiscard ? setConfirmDiscard(false) : requestClose()}
            disabled={busy}
            className="shrink-0 rounded-field p-1.5 text-ink-3 transition-colors hover:bg-sunken hover:text-ink-2 disabled:opacity-40"
            aria-label={tr("Close", "Закрыть")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {confirmDiscard && (
          <div className="px-5 py-4">
            <p className="text-sm text-ink-2">{tr("Your changes haven’t been saved. You can keep editing or discard them.", "Изменения не сохранены. Можно продолжить или закрыть без сохранения.")}</p>
            <ModalFooter className="mt-4">
              <button ref={keepEditingRef} type="button" onClick={() => setConfirmDiscard(false)} className="rounded-field border border-line px-3 py-2 text-sm font-medium hover:bg-sunken">{tr("Keep editing", "Продолжить")}</button>
              <Button variant="danger" onClick={onClose}>{tr("Discard changes", "Не сохранять")}</Button>
            </ModalFooter>
          </div>
        )}
        {/* The scroll container is a plain div: `position: sticky` (the pinned action row)
            does not work against a <fieldset> scrollport in Chrome, which left Confirm below
            the fold on a 13-inch screen. The fieldset keeps only its job of disabling the
            form while busy. */}
        <fieldset ref={contentRef} disabled={busy} hidden={confirmDiscard} onChangeCapture={() => setDirty(true)} className={confirmDiscard ? undefined : "contents"}>
          <div className="min-h-0 min-w-0 overflow-y-auto px-5 py-4">
            {children}
          </div>
        </fieldset>
      </div>
      </CloseContext.Provider>
    </dialog>
  );
}

/** Route Cancel through the same unsaved-change guard as Escape and Close. */
export function ModalCancel({ children }: { children?: ReactNode }) {
  const tr = useTr();
  const close = useContext(CloseContext);
  return <Button type="button" variant="secondary" onClick={() => close?.()}>{children ?? tr("Cancel", "Отмена")}</Button>;
}

/** Standard action row at the bottom of a modal form (render inside the <form>). */
export function ModalFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        // Sticky: a form taller than the screen scrolls inside the dialog, and on a laptop the
        // Confirm button was below the fold with no visible scrollbar. The action row stays
        // pinned to the bottom of the dialog (the negative offsets cancel the body's padding).
        "sticky -bottom-4 z-10 -mx-5 -mb-4 mt-1 flex flex-wrap items-center justify-end gap-2 border-t border-line-soft bg-surface px-5 pb-4 pt-4",
        className
      )}
    >
      {children}
    </div>
  );
}

/** Inline error banner for modal forms. */
export function ModalError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mb-4 rounded-field border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
      {children}
    </div>
  );
}
