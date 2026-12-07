import { cn } from "@/lib/cn";

/** Shimmer placeholder that mirrors final layout so nothing shifts on load. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton rounded-md", className)} />;
}
