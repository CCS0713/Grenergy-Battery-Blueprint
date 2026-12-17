import { cn } from "@/lib/utils";

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden="true">
        <rect width="64" height="64" rx="14" className={inverted ? "fill-background" : "fill-primary"} />
        <path d="M36 10 18 36h12l-3 18 19-27H33z" className="fill-brand-green" />
      </svg>
      <span
        className={cn(
          "font-display text-lg font-bold tracking-tight",
          inverted ? "text-primary-foreground" : "text-foreground",
        )}
      >
        Grenergy
      </span>
    </span>
  );
}
