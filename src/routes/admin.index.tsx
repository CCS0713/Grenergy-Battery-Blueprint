import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Download, Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PAGE_SIZE, exportSubmissions, listSubmissions } from "@/lib/admin.functions";
import { buildCsv, downloadBlob } from "@/lib/csv";
import { STATUSES } from "@/lib/form-schema";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: z.string().optional().catch(undefined),
  page: z.number().int().optional().catch(undefined),
  error: z.string().optional().catch(undefined),
  error_description: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/admin/")({
  validateSearch: searchSchema,
  component: SubmissionsPage,
});

function SubmissionsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? "";
  const status = search.status ?? "";
  const page = Math.max(search.page ?? 1, 1);

  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (text === q) return;
    const timer = setTimeout(() => {
      void navigate({
        to: ".",
        search: (prev) => {
          const { q: _q, page: _page, ...rest } = prev;
          return text.trim() ? { ...rest, q: text.trim() } : rest;
        },
        replace: true,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [text, q, navigate]);

  const listFn = useServerFn(listSubmissions);
  const list = useQuery({
    queryKey: ["submissions", q, status, page],
    queryFn: () => listFn({ data: { q, status, page } }),
    placeholderData: keepPreviousData,
  });

  const exportFn = useServerFn(exportSubmissions);
  const [ready, setReady] = useState<{ blob: Blob; name: string; rows: number } | null>(null);
  const exporter = useMutation({
    mutationFn: async () => {
      const started = Date.now();
      const result = await exportFn({ data: { q, status } });
      const blob = new Blob([buildCsv(result.columns, result.rows)], {
        type: "text/csv;charset=utf-8",
      });
      const name = `grenergy-submissions-${new Date().toISOString().slice(0, 10)}.csv`;
      return { blob, name, rows: result.rows.length, fast: Date.now() - started < 900 };
    },
    onSuccess: (file) => {
      if (file.rows === 0) {
        toast.info("There are no submissions to export.");
        return;
      }
      if (file.fast) {
        downloadBlob(file.blob, file.name);
        toast.success(`Exported ${file.rows} submission${file.rows === 1 ? "" : "s"}.`);
      } else {
        setReady(file);
      }
    },
    onError: () => toast.error("The export failed. Please try again."),
  });
  useEffect(() => setReady(null), [q, status]);

  const total = list.data?.total ?? 0;
  const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const counts = list.data?.counts ?? {};
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);

  const setStatus = (value: string) =>
    void navigate({
      to: ".",
      search: (prev) => {
        const { status: _status, page: _page, ...rest } = prev;
        return value ? { ...rest, status: value } : rest;
      },
    });
  const setPage = (value: number) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, page: value }) });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Submissions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {list.data ? `${total} matching · ${allCount} in total` : "Loading…"}
          </p>
        </div>
        {ready ? (
          <Button
            onClick={() => {
              downloadBlob(ready.blob, ready.name);
              setReady(null);
            }}
          >
            <Download /> Download CSV ({ready.rows})
          </Button>
        ) : (
          <Button variant="outline" disabled={exporter.isPending} onClick={() => exporter.mutate()}>
            {exporter.isPending ? <Loader2 className="animate-spin" /> : <Download />}
            Export CSV
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {[{ value: "", label: "All" }, ...STATUSES].map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={status === s.value}
              onClick={() => setStatus(s.value)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                status === s.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label}
              <span className="ml-1.5 font-mono text-xs opacity-80">
                {s.value === "" ? allCount : (counts[s.value] ?? 0)}
              </span>
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search submissions"
            placeholder="Search company, contact, email, reference…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-10 bg-card pl-9"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-panel">
        {list.isError ? (
          <div className="p-10 text-center">
            <p className="text-sm text-destructive">Submissions could not be loaded.</p>
            <Button variant="outline" className="mt-4" onClick={() => void list.refetch()}>
              Try again
            </Button>
          </div>
        ) : list.isPending ? (
          <div className="flex items-center justify-center gap-2 p-16 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading submissions…
          </div>
        ) : list.data.rows.length === 0 ? (
          <div className="p-16 text-center">
            <p className="font-semibold text-foreground">
              {q || status ? "No submissions match these filters" : "No submissions yet"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {q || status
                ? "Try a different search or status."
                : "New enquiries will appear here as soon as customers submit the questionnaire."}
            </p>
          </div>
        ) : (
          <div className={cn("overflow-x-auto", list.isPlaceholderData && "opacity-60")}>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Company</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Country</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Received</th>
                  <th className="px-4 py-3 font-semibold">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.data.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/60">
                    <td className="px-4 py-3">
                      <Link
                        to="/admin/submissions/$id"
                        params={{ id: row.id }}
                        className="font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        {row.company_name || "—"}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-foreground">{row.contact_name}</div>
                      <div className="text-xs text-muted-foreground">{row.email}</div>
                    </td>
                    <td className="px-4 py-3 text-foreground">{row.country}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {new Date(row.created_at).toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                      {row.reference_code}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Page {Math.min(page, pages)} of {pages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
