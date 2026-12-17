import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, EyeOff, Loader2, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  QuestionDialog,
  TYPE_LABELS,
  type NewType,
  type QuestionDraft,
} from "@/components/admin/QuestionDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  createQuestion,
  deleteQuestion,
  getAdminForm,
  reorderQuestions,
  saveQuestion,
  saveSection,
} from "@/lib/admin.functions";
import type { Question, Section } from "@/lib/form-schema";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/content")({
  component: ContentPage,
});

function SectionHeader({
  section,
  index,
  saving,
  onSave,
}: {
  section: Section;
  index: number;
  saving: boolean;
  onSave: (values: { title: string; description: string; is_active: boolean }) => void;
}) {
  const [title, setTitle] = useState(section.title);
  const [description, setDescription] = useState(section.description);
  const [active, setActive] = useState(section.is_active);
  useEffect(() => {
    setTitle(section.title);
    setDescription(section.description);
    setActive(section.is_active);
  }, [section.title, section.description, section.is_active]);
  const dirty =
    title !== section.title || description !== section.description || active !== section.is_active;

  return (
    <div className="grid gap-3 border-b border-border bg-muted/60 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
      <div className="grid gap-3">
        <p className="eyebrow text-primary">Step {index + 1}</p>
        <div className="grid gap-1.5">
          <label htmlFor={`title-${section.id}`} className="text-xs font-medium text-muted-foreground">
            Step title
          </label>
          <Input
            id={`title-${section.id}`}
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="bg-card font-semibold"
          />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`desc-${section.id}`} className="text-xs font-medium text-muted-foreground">
            Introduction
          </label>
          <Textarea
            id={`desc-${section.id}`}
            rows={2}
            maxLength={400}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="bg-card"
          />
        </div>
      </div>
      <div className="flex items-center gap-4 md:flex-col md:items-end">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <Switch checked={active} onCheckedChange={setActive} /> Shown on the form
        </label>
        <Button
          disabled={!dirty || saving || title.trim() === ""}
          onClick={() => onSave({ title: title.trim(), description: description.trim(), is_active: active })}
        >
          Save step
        </Button>
      </div>
    </div>
  );
}

function ContentPage() {
  const queryClient = useQueryClient();
  const formFn = useServerFn(getAdminForm);
  const saveSectionFn = useServerFn(saveSection);
  const saveQuestionFn = useServerFn(saveQuestion);
  const createQuestionFn = useServerFn(createQuestion);
  const deleteQuestionFn = useServerFn(deleteQuestion);
  const reorderFn = useServerFn(reorderQuestions);

  const form = useQuery({ queryKey: ["admin-form"], queryFn: () => formFn() });
  const [editing, setEditing] = useState<{ sectionId: string; question: Question | null } | null>(null);
  const [deleting, setDeleting] = useState<Question | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-form"] }),
      queryClient.invalidateQueries({ queryKey: ["form-definition"] }),
    ]);
  const failed = () => toast.error("Could not save. Please try again.");

  const sectionSave = useMutation({
    mutationFn: saveSectionFn,
    onSuccess: async () => {
      await refresh();
      toast.success("Step saved.");
    },
    onError: failed,
  });
  const questionSave = useMutation({
    mutationFn: async (input: { sectionId: string; question: Question | null; draft: QuestionDraft }) => {
      const { type, ...content } = input.draft;
      return input.question
        ? saveQuestionFn({ data: { id: input.question.id, ...content } })
        : createQuestionFn({
            data: { section_id: input.sectionId, type: type as NewType, ...content },
          });
    },
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      await refresh();
      setEditing(null);
      toast.success("Question saved.");
    },
    onError: failed,
  });
  const questionDelete = useMutation({
    mutationFn: deleteQuestionFn,
    onSuccess: async () => {
      await refresh();
      toast.success("Question deleted.");
    },
    onError: () => toast.error("Could not delete this question."),
  });
  const reorder = useMutation({ mutationFn: reorderFn, onSuccess: refresh, onError: failed });

  const move = (section: Section, index: number, delta: number) => {
    const ids = section.questions.map((q) => q.id);
    const a = ids[index];
    const b = ids[index + delta];
    if (a === undefined || b === undefined) return;
    ids[index] = b;
    ids[index + delta] = a;
    reorder.mutate({ data: { section_id: section.id, ids } });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Form content</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Edit the wording, options and visibility of every step and question. Changes are live as
          soon as you save.
        </p>
      </div>

      {form.isPending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading form content…
        </div>
      ) : form.isError ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <p className="text-sm text-destructive">The form content could not be loaded.</p>
          <Button variant="outline" className="mt-4" onClick={() => void form.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        form.data.map((section, sectionIndex) => (
          <section key={section.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-panel">
            <SectionHeader
              section={section}
              index={sectionIndex}
              saving={sectionSave.isPending}
              onSave={(values) => sectionSave.mutate({ data: { id: section.id, ...values } })}
            />
            <ul className="divide-y divide-border">
              {section.questions.map((question, index) => (
                <li
                  key={question.id}
                  className={cn(
                    "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3",
                    !question.is_active && "bg-muted/50",
                  )}
                >
                  <div className="min-w-0">
                    <p className={cn("text-sm font-medium", question.is_active ? "text-foreground" : "text-muted-foreground")}>
                      {question.label}
                      {question.required && <span className="ml-1 text-destructive">*</span>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{TYPE_LABELS[question.type] ?? question.type}</span>
                      {question.options.length > 0 && <span>{question.options.length} options</span>}
                      {question.show_if && <span>Shown only after a related answer</span>}
                      {!question.is_active && (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <EyeOff className="size-3" aria-hidden="true" /> Hidden
                        </span>
                      )}
                      {question.is_locked && (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="size-3" aria-hidden="true" /> Always shown
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button variant="ghost" size="icon" aria-label={`Move "${question.label}" up`} disabled={index === 0 || reorder.isPending} onClick={() => move(section, index, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Move "${question.label}" down`} disabled={index === section.questions.length - 1 || reorder.isPending} onClick={() => move(section, index, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Edit "${question.label}"`} onClick={() => setEditing({ sectionId: section.id, question })}>
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete "${question.label}"`}
                      disabled={question.is_locked}
                      onClick={() => setDeleting(question)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-border p-4">
              <Button variant="outline" size="sm" onClick={() => setEditing({ sectionId: section.id, question: null })}>
                <Plus /> Add question
              </Button>
            </div>
          </section>
        ))
      )}

      <QuestionDialog
        open={editing !== null}
        question={editing?.question ?? null}
        saving={questionSave.isPending}
        onClose={() => setEditing(null)}
        onSave={(draft) => editing && questionSave.mutate({ ...editing, draft })}
      />

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this question?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.label}” will be removed from the form. Answers already received are kept.
              To keep the question for later, hide it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleting) questionDelete.mutate({ data: { id: deleting.id } });
                setDeleting(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
