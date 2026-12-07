import { cn } from "@/lib/cn";

export interface KbdProps {
  children: React.ReactNode;
  className?: string;
  /** Visual weight: "default" on surfaces, "inverse" on accent buttons. */
  tone?: "default" | "inverse";
}

/** Keyboard key hint. Hidden on touch-only devices and phone-width screens, where it would be noise. */
export function Kbd({ children, className, tone = "default" }: KbdProps) {
  return (
    <kbd
      className={cn(
        "pointer-coarse:hidden max-sm:hidden inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] px-1.5",
        "font-num text-[10.5px] font-medium leading-none",
        tone === "default" && "border border-line-strong bg-surface-2 text-fg-muted shadow-[0_1px_0_var(--wb-border-strong)]",
        tone === "inverse" && "bg-black/12 text-current",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
