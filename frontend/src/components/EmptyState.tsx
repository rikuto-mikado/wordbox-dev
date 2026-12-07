import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./Icon";

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "danger";
  className?: string;
}

export function EmptyState({ icon, title, description, action, tone = "neutral", className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center animate-fade-in", className)}>
      <div
        className={cn(
          "mb-4 grid size-11 place-items-center rounded-xl border",
          tone === "danger" ? "border-danger/25 bg-danger-soft text-danger" : "border-line-strong bg-surface-2 text-fg-muted",
        )}
      >
        <Icon name={icon} size={20} />
      </div>
      <p className="text-[15px] font-semibold text-fg">{title}</p>
      {description && <div className="mt-1.5 max-w-sm text-sm text-pretty text-fg-muted">{description}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
