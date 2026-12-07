import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./Icon";
import { Kbd } from "./Kbd";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName | undefined;
  iconRight?: IconName | undefined;
  /** Keyboard shortcut hint rendered at the trailing edge. */
  kbd?: ReactNode | undefined;
  block?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-accent-fg font-semibold shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(0_0_0/0.3)] hover:bg-accent-hover hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_8px_28px_-8px_var(--wb-accent-glow)]",
  secondary: "bg-surface-2 text-fg border border-line-strong shadow-highlight hover:bg-surface-3",
  ghost: "text-fg-muted hover:text-fg hover:bg-surface-2",
  danger: "bg-danger-soft text-danger border border-danger/25 hover:bg-danger/20",
  success: "bg-success text-fg-inverse font-semibold hover:brightness-110",
};

const SIZES: Record<ButtonSize, string> = {
  // Phones: an invisible 44px-tall hit area around the 32px button (layout unchanged).
  sm: "h-8 gap-1.5 rounded-md px-3 text-[13px] max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:-inset-y-1.5 max-sm:before:content-['']",
  md: "h-10 gap-2 rounded-lg px-4 text-sm",
  lg: "h-13 gap-2.5 rounded-xl px-6 text-[15px]",
};

const ICON_SIZE: Record<ButtonSize, number> = { sm: 15, md: 17, lg: 19 };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, iconRight, kbd, block, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap",
        "transition-[background-color,color,border-color,transform,filter] duration-150 ease-out-quint",
        "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
        VARIANTS[variant],
        SIZES[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={ICON_SIZE[size]} className="-ml-0.5 shrink-0" />}
      {children}
      {iconRight && <Icon name={iconRight} size={ICON_SIZE[size]} className="-mr-1 shrink-0 opacity-70" />}
      {kbd && (
        <Kbd tone={variant === "primary" || variant === "success" ? "inverse" : "default"} className="-mr-1 ml-1">
          {kbd}
        </Kbd>
      )}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Required accessible name. */
  label: string;
  size?: "sm" | "md";
  active?: boolean;
  /** Shortcut displayed in the tooltip. */
  shortcut?: string | undefined;
  filled?: boolean;
  /** Tooltip anchor: centred under the button, or right-aligned for buttons at a container's trailing edge. */
  tooltipAlign?: "center" | "end";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, size = "md", active, shortcut, filled, tooltipAlign = "center", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={cn(
        "group/ib relative inline-flex shrink-0 items-center justify-center rounded-lg",
        "transition-[background-color,color,transform] duration-150 ease-out-quint active:scale-[0.92]",
        "disabled:pointer-events-none disabled:opacity-40",
        size === "md" ? "size-9" : "size-7.5",
        // Phones: an invisible 44px hit area around the 36px button (layout unchanged).
        size === "md" && "max-sm:before:absolute max-sm:before:-inset-1 max-sm:before:content-['']",
        active ? "bg-accent-soft text-accent-text" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size === "md" ? 18 : 15} filled={filled ?? false} />
      <span
        role="tooltip"
        className={cn(
          "pointer-coarse:hidden pointer-events-none absolute top-full z-50 mt-2 translate-y-[-2px]",
          tooltipAlign === "end" ? "right-0" : "left-1/2 -translate-x-1/2",
          "flex items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2 py-1 text-xs whitespace-nowrap text-fg shadow-md",
          "opacity-0 transition-[opacity,transform] delay-0 duration-150",
          "group-hover/ib:translate-y-0 group-hover/ib:opacity-100 group-hover/ib:delay-300",
          "group-focus-visible/ib:translate-y-0 group-focus-visible/ib:opacity-100",
        )}
      >
        {label}
        {shortcut && <Kbd className="h-4 min-w-4 px-1 text-[10px]">{shortcut}</Kbd>}
      </span>
    </button>
  );
});
