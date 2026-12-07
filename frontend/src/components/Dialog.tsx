/**
 * Modal surface: centred dialog on desktop, bottom sheet on small screens
 * (thumb-zone first). Handles focus trap, focus restore, Esc, scroll lock,
 * `inert` background, stacked dialogs, and an exit transition.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { pushModalLayer } from "@/lib/hotkeys";
import { IconButton } from "./Button";

const EXIT_MS = 160;
const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const stack: HTMLElement[] = [];

function syncInert() {
  const root = document.getElementById("root");
  if (root) root.inert = stack.length > 0;
  stack.forEach((el, i) => {
    el.inert = i !== stack.length - 1;
  });
  document.documentElement.style.overflow = stack.length > 0 ? "hidden" : "";
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md";
  /** Role "alertdialog" for destructive confirmations. */
  role?: "dialog" | "alertdialog";
  /** "drawer" slides in from the right on desktop (bottom sheet on mobile). */
  variant?: "dialog" | "drawer";
  titleClassName?: string;
}

export function Dialog(props: DialogProps) {
  const [mounted, setMounted] = useState(props.open);
  const [closing, setClosing] = useState(false);

  // Render-phase state adjustment: mount immediately on open.
  if (props.open && !mounted) {
    setMounted(true);
    setClosing(false);
  }
  if (!props.open && mounted && !closing) setClosing(true);

  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, EXIT_MS);
    return () => window.clearTimeout(t);
  }, [closing]);

  if (!mounted) return null;
  return createPortal(<DialogSurface {...props} closing={closing} />, document.body);
}

function DialogSurface({
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  role = "dialog",
  variant = "dialog",
  titleClassName,
  closing,
}: DialogProps & { closing: boolean }) {
  const drawer = variant === "drawer";
  const panelRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const layer = layerRef.current;
    const panel = panelRef.current;
    if (!layer || !panel) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const release = pushModalLayer();
    stack.push(layer);
    syncInert();

    const first = panel.querySelector<HTMLElement>("[data-autofocus]") ?? panel;
    first.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== layer) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const nodes = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (nodes.length === 0) {
        e.preventDefault();
        return;
      }
      const firstNode = nodes[0];
      const lastNode = nodes[nodes.length - 1];
      if (e.shiftKey && (document.activeElement === firstNode || document.activeElement === panel)) {
        e.preventDefault();
        lastNode?.focus();
      } else if (!e.shiftKey && document.activeElement === lastNode) {
        e.preventDefault();
        firstNode?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const idx = stack.indexOf(layer);
      if (idx >= 0) stack.splice(idx, 1);
      layer.inert = false;
      syncInert();
      release();
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div
      ref={layerRef}
      className={cn(
        "fixed inset-0 z-50 flex items-end justify-center",
        drawer ? "sm:items-stretch sm:justify-end" : "sm:items-center sm:p-6",
      )}
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          "absolute inset-0 bg-overlay backdrop-blur-[2px] transition-opacity duration-150",
          closing ? "opacity-0" : "animate-fade-in",
        )}
      />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "relative flex w-full flex-col overflow-hidden border border-line-strong bg-surface shadow-lg outline-none",
          "transition-[opacity,transform] duration-150 ease-out-quint",
          "max-h-[92dvh] rounded-t-2xl pb-safe",
          drawer
            ? "sm:h-dvh sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-2xl sm:border-y-0 sm:border-r-0"
            : cn("sm:rounded-2xl sm:pb-0", size === "sm" ? "sm:max-w-sm" : "sm:max-w-lg"),
          closing
            ? cn("opacity-0", drawer ? "max-sm:translate-y-3 sm:translate-x-6" : "translate-y-3")
            : cn("max-sm:animate-sheet-up", drawer ? "sm:animate-drawer-in" : "sm:animate-scale-in"),
        )}
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-line-strong sm:hidden" />
        <header className="flex items-start justify-between gap-4 px-5 pt-4 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            <h2 id={titleId} className={cn("text-[17px] font-semibold tracking-tight text-fg", titleClassName)}>
              {title}
            </h2>
            {description && (
              <div id={descId} className="mt-1 text-sm text-fg-muted">
                {description}
              </div>
            )}
          </div>
          <IconButton icon="close" label="Close" shortcut="Esc" size="sm" onClick={onClose} className="-mt-0.5 -mr-2" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {children}
        </div>
        {footer && (
          <footer className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
