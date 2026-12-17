import { statusLabel } from "@/lib/form-schema";
import { cn } from "@/lib/utils";

const STYLES: Record<string, string> = {
  new: "border-primary/30 bg-secondary text-secondary-foreground",
  in_review: "border-border bg-muted text-foreground",
  quoted: "border-brand-green/40 bg-accent text-accent-foreground",
  follow_up: "border-destructive/30 bg-destructive/5 text-destructive",
  won: "border-success bg-success text-success-foreground",
  closed: "border-border bg-card text-muted-foreground",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        STYLES[status] ?? STYLES["closed"],
      )}
    >
      {statusLabel(status)}
    </span>
  );
}
