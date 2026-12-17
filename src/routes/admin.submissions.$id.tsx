import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Download, FileText, Loader2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { StatusBadge } from "@/components/admin/StatusBadge";
import { formatBytes } from "@/components/questionnaire/FileUpload";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteSubmission,
  getFileUrl,
  getSubmission,
  updateSubmission,
} from "@/lib/admin.functions";
import { STATUSES, formatAnswer, type SubmissionStatus } from "@/lib/form-schema";

export const Route = createFileRoute("/admin/submissions/$id")({
  component: SubmissionPage,
});

function SubmissionPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const getFn = useServerFn(getSubmission);
  const updateFn = useServerFn(updateSubmission);
  const deleteFn = useServerFn(deleteSubmission);
  const fileFn = useServerFn(getFileUrl);

  const detail = useQuery({ queryKey: ["submission", id], queryFn: () => getFn({ data: { id } }) });
  const [notes, setNotes] = useState("");
  const savedNotes = detail.data?.submission.admin_notes;
  useEffect(() => {
    if (savedNotes !== undefined) setNotes(savedNotes);
  }, [savedNotes]);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["submission", id] }),
      queryClient.invalidateQueries({ queryKey: ["submissions"] }),
    ]);
  };

  const update = useMutation({
    mutationFn: updateFn,
    onSuccess: async () => {
      await refresh();
      toast.success("Saved.");
    },
    onError: () => toast.error("Could not save. Please try again."),
  });
  const remove = useMutation({
    mutationFn: deleteFn,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["submissions"] });
      toast.success("Submission deleted.");
      void navigate({ to: "/admin" });
    },
    onError: () => toast.error("Could not delete. Please try again."),
  });
  const openFile = useMutation({
    mutationFn: fileFn,
    onSuccess: ({ url }) => window.location.assign(url),
    onError: () => toast.error("This file could not be opened."),
  });

  const back = (
    <Link to="/admin" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden="true" /> All submissions
    </Link>
  );

  if (detail.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {back}
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading submission…
        </div>
      </div>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <div className="flex flex-col gap-6">
        {back}
        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <p className="font-semibold text-foreground">
            {detail.isError ? "This submission could not be loaded." : "Submission not found."}
          </p>
          {detail.isError && (
            <Button variant="outline" className="mt-4" onClick={() => void detail.refetch()}>
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  const { submission, files, form } = detail.data;
  const answers = submission.answers;
  const knownKeys = new Set(form.flatMap((s) => s.questions.map((q) => q.key)));
  const extraKeys = Object.keys(answers).filter((k) => !knownKeys.has(k));

  return (
    <div className="flex flex-col gap-6">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-foreground">
            {submission.company_name || "Unnamed company"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-mono">{submission.reference_code}</span> · received{" "}
            {new Date(submission.created_at).toLocaleString("en-GB", {
              dateStyle: "long",
              timeStyle: "short",
            })}
          </p>
        </div>
        <StatusBadge status={submission.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          {form.map((section) => {
            const rows = section.questions.filter(
              (q) => q.type !== "file" && answers[q.key] !== undefined,
            );
            if (rows.length === 0) return null;
            return (
              <section key={section.id} className="rounded-xl border border-border bg-card shadow-panel">
                <h2 className="border-b border-border px-5 py-3 text-base font-bold text-foreground">
                  {section.title}
                </h2>
                <dl className="divide-y divide-border">
                  {rows.map((q) => (
                    <div key={q.id} className="grid gap-1 px-5 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6">
                      <dt className="text-sm text-muted-foreground">{q.label}</dt>
                      <dd className="whitespace-pre-wrap break-words text-sm font-medium text-foreground">
                        {formatAnswer(answers[q.key])}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
          {extraKeys.length > 0 && (
            <section className="rounded-xl border border-border bg-card shadow-panel">
              <h2 className="border-b border-border px-5 py-3 text-base font-bold text-foreground">
                Answers to removed questions
              </h2>
              <dl className="divide-y divide-border">
                {extraKeys.map((key) => (
                  <div key={key} className="grid gap-1 px-5 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6">
                    <dt className="font-mono text-xs text-muted-foreground">{key}</dt>
                    <dd className="whitespace-pre-wrap break-words text-sm font-medium text-foreground">
                      {formatAnswer(answers[key])}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-6">
          <section className="rounded-xl border border-border bg-card p-5 shadow-panel">
            <h2 className="text-base font-bold text-foreground">Status</h2>
            <Select
              value={submission.status}
              disabled={update.isPending}
              onValueChange={(value) =>
                update.mutate({ data: { id, status: value as SubmissionStatus } })
              }
            >
              <SelectTrigger aria-label="Submission status" className="mt-3 h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </section>

          <section className="rounded-xl border border-border bg-card p-5 shadow-panel">
            <label htmlFor="admin-notes" className="text-base font-bold text-foreground">
              Internal notes
            </label>
            <p className="mt-1 text-xs text-muted-foreground">Only admins can see these.</p>
            <Textarea
              id="admin-notes"
              rows={7}
              maxLength={5000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-3"
            />
            <Button
              className="mt-3 w-full"
              disabled={update.isPending || notes === submission.admin_notes}
              onClick={() => update.mutate({ data: { id, admin_notes: notes } })}
            >
              {update.isPending && <Loader2 className="animate-spin" />} Save notes
            </Button>
          </section>

          <section className="rounded-xl border border-border bg-card p-5 shadow-panel">
            <h2 className="text-base font-bold text-foreground">Files ({files.length})</h2>
            {files.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No files were attached.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {files.map((file) => (
                  <li key={file.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                    <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{file.file_name}</p>
                      <p className="text-xs text-muted-foreground">{formatBytes(file.size_bytes)}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Download ${file.file_name}`}
                      disabled={openFile.isPending}
                      onClick={() => openFile.mutate({ data: { fileId: file.id } })}
                    >
                      <Download />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="text-destructive hover:text-destructive">
                <Trash2 /> Delete submission
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this submission?</AlertDialogTitle>
                <AlertDialogDescription>
                  The answers, notes and attached files will be removed permanently.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => remove.mutate({ data: { id } })}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </aside>
      </div>
    </div>
  );
}
