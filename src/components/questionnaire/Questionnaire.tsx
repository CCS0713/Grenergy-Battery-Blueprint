import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Loader2, Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/Logo";
import {
  isVisible,
  validateQuestions,
  type AnswerValue,
  type Answers,
  type Section,
} from "@/lib/form-schema";
import { submitQuestionnaire } from "@/lib/questionnaire.functions";
import { cn } from "@/lib/utils";

import { FileUpload, type UploadItem } from "./FileUpload";
import { QuestionField } from "./QuestionField";

const DRAFT_KEY = "grenergy-questionnaire-draft-v1";

export function Questionnaire({ sections }: { sections: Section[] }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [files, setFiles] = useState<UploadItem[]>([]);
  const [honeypot, setHoneypot] = useState("");
  const [reference, setReference] = useState<string | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [hadDraft, setHadDraft] = useState(false);
  const sessionRef = useRef<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const submitFn = useServerFn(submitQuestionnaire);
  const submit = useMutation({ mutationFn: submitFn });

  const getSessionId = () => {
    if (!sessionRef.current) sessionRef.current = crypto.randomUUID();
    return sessionRef.current;
  };

  // Restore a draft saved on this device.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw) as { answers?: Answers; step?: number };
        if (draft.answers && typeof draft.answers === "object" && Object.keys(draft.answers).length > 0) {
          setAnswers(draft.answers);
          const restored = Math.min(Math.max(draft.step ?? 0, 0), sections.length - 1);
          setStep(restored);
          setMaxStep(restored);
          setHadDraft(true);
        }
      }
    } catch {
      // A broken draft is ignored.
    }
    setDraftLoaded(true);
  }, [sections.length]);

  useEffect(() => {
    if (!draftLoaded || reference) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ answers, step }));
    } catch {
      // Storage may be unavailable; the form still works.
    }
  }, [answers, step, draftLoaded, reference]);

  const current = sections[step];
  const allQuestions = useMemo(() => sections.flatMap((s) => s.questions), [sections]);
  const visibleQuestions = current ? current.questions.filter((q) => isVisible(q, answers)) : [];
  const isLast = step === sections.length - 1;
  const uploading = files.some((f) => f.status === "uploading");

  const setAnswer = (key: string, value: AnswerValue | undefined) => {
    setAnswers((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const focusFirstError = (keys: string[]) => {
    requestAnimationFrame(() => {
      const first = keys[0];
      const node = first
        ? cardRef.current?.querySelector<HTMLElement>(`[data-question="${first}"]`)
        : null;
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "center" });
        node.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
      }
    });
  };

  const goTo = (index: number) => {
    setStep(index);
    setMaxStep((m) => Math.max(m, index));
    requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      cardRef.current?.focus({ preventScroll: true });
    });
  };

  const validateStep = () => {
    if (!current) return true;
    const { errors: stepErrors } = validateQuestions(current.questions, answers);
    setErrors(stepErrors);
    const keys = current.questions.map((q) => q.key).filter((k) => k in stepErrors);
    if (keys.length > 0) {
      focusFirstError(keys);
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (validateStep()) goTo(step + 1);
  };

  const handleSubmit = async () => {
    const { errors: allErrors } = validateQuestions(allQuestions, answers);
    if (Object.keys(allErrors).length > 0) {
      setErrors(allErrors);
      const target = sections.findIndex((s) => s.questions.some((q) => q.key in allErrors));
      if (target !== -1 && target !== step) setStep(target);
      const section = sections[target === -1 ? step : target];
      focusFirstError(section ? section.questions.map((q) => q.key).filter((k) => k in allErrors) : []);
      toast.error("Please complete the highlighted answers.");
      return;
    }
    if (uploading) {
      toast.error("Please wait until your files have finished uploading.");
      return;
    }
    if (files.some((f) => f.status === "error")) {
      toast.error("Please remove the files that failed to upload.");
      return;
    }
    try {
      const result = await submit.mutateAsync({
        data: {
          sessionId: getSessionId(),
          website_url: honeypot,
          answers,
          files: files.flatMap((f) =>
            f.path ? [{ path: f.path, name: f.name, size: f.size, type: f.type }] : [],
          ),
        },
      });
      if (result.ok) {
        setReference(result.reference);
        try {
          window.localStorage.removeItem(DRAFT_KEY);
        } catch {
          // Nothing to clear.
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setErrors(result.errors);
        const target = sections.findIndex((s) => s.questions.some((q) => q.key in result.errors));
        if (target !== -1) setStep(target);
        toast.error(result.message);
      }
    } catch {
      toast.error("We could not send your answers. Please check your connection and try again.");
    }
  };

  const reset = () => {
    setAnswers({});
    setErrors({});
    setFiles([]);
    setStep(0);
    setMaxStep(0);
    setReference(null);
    setHadDraft(false);
    sessionRef.current = null;
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Nothing to clear.
    }
  };

  const sectionComplete = (section: Section) =>
    Object.keys(validateQuestions(section.questions, answers).errors).length === 0;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="relative overflow-hidden bg-brand-gradient text-primary-foreground">
        <div className="grid-lines absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-5 sm:px-6 sm:pb-16">
          <div className="flex items-center justify-between gap-4">
            <Logo inverted />
            <span className="eyebrow hidden text-primary-foreground/80 sm:block">LiFePO4 battery solutions</span>
          </div>
          <div className="mt-10 max-w-3xl sm:mt-14">
            <p className="eyebrow text-brand-green">Customer requirements</p>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-5xl">
              Battery Requirements Questionnaire
            </h1>
            <p className="mt-4 max-w-2xl text-base text-primary-foreground/85 sm:text-lg">
              Tell us about your project so we can recommend the right LiFePO4 battery. If you are
              unsure about anything, choose “Not sure / Please recommend” and our team will advise.
            </p>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-6 w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        {reference ? (
          <section
            aria-live="polite"
            className="mx-auto max-w-2xl rounded-xl border border-border bg-card p-8 text-center shadow-panel sm:p-12"
          >
            <CheckCircle2 className="mx-auto size-14 text-success" aria-hidden="true" />
            <h2 className="mt-5 text-2xl font-bold text-foreground sm:text-3xl">
              Thank you — your requirements were received
            </h2>
            <p className="mt-3 text-muted-foreground">
              Please keep your reference number in case you need to get in touch about this enquiry.
            </p>
            <p className="mx-auto mt-6 w-fit rounded-md border border-border bg-muted px-5 py-3 font-mono text-lg font-medium tracking-wider text-foreground">
              {reference}
            </p>
            <Button variant="outline" className="mt-8" onClick={reset}>
              Submit another enquiry
            </Button>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
            <nav aria-label="Questionnaire steps" className="hidden lg:block">
              <ol className="sticky top-6 rounded-xl border border-border bg-card p-3 shadow-panel">
                {sections.map((section, index) => {
                  const reachable = index <= maxStep;
                  const done = index < maxStep && index !== step && sectionComplete(section);
                  return (
                    <li key={section.id}>
                      <button
                        type="button"
                        disabled={!reachable}
                        aria-current={index === step ? "step" : undefined}
                        onClick={() => goTo(index)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                          index === step
                            ? "bg-secondary font-semibold text-secondary-foreground"
                            : reachable
                              ? "text-foreground hover:bg-muted"
                              : "cursor-not-allowed text-muted-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs",
                            done
                              ? "bg-brand-green text-primary-foreground"
                              : index === step
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          {done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
                        </span>
                        <span className="min-w-0 truncate">{section.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <div
              ref={cardRef}
              tabIndex={-1}
              className="scroll-mt-4 rounded-xl border border-border bg-card shadow-panel focus-visible:outline-hidden"
            >
              <div className="border-b border-border px-5 py-5 sm:px-8 sm:py-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="eyebrow text-primary">
                    Step {step + 1} of {sections.length}
                  </p>
                  {hadDraft && (
                    <button
                      type="button"
                      onClick={reset}
                      className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    >
                      Clear saved answers
                    </button>
                  )}
                </div>
                <div
                  className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label="Questionnaire progress"
                  aria-valuemin={1}
                  aria-valuemax={sections.length}
                  aria-valuenow={step + 1}
                >
                  <div
                    className="h-full rounded-full bg-brand-green transition-all duration-300"
                    style={{ width: `${((step + 1) / sections.length) * 100}%` }}
                  />
                </div>
                <h2 className="mt-5 text-2xl font-bold text-foreground">{current?.title}</h2>
                {current?.description && (
                  <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
                    {current.description}
                  </p>
                )}
              </div>

              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isLast) void handleSubmit();
                  else handleNext();
                }}
              >
                <div className="grid gap-x-6 gap-y-7 px-5 py-6 sm:grid-cols-2 sm:px-8 sm:py-8">
                  {visibleQuestions.map((question) =>
                    question.type === "file" ? (
                      <FileUpload
                        key={question.id}
                        question={question}
                        items={files}
                        setItems={setFiles}
                        getSessionId={getSessionId}
                      />
                    ) : (
                      <QuestionField
                        key={question.id}
                        question={question}
                        value={answers[question.key]}
                        error={errors[question.key]}
                        onChange={(value) => setAnswer(question.key, value)}
                      />
                    ),
                  )}
                  {/* Hidden from people; automated spam fills it in. */}
                  <div className="hidden" aria-hidden="true">
                    <label>
                      Leave this field empty
                      <input
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-border bg-muted/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={step === 0 || submit.isPending}
                    onClick={() => goTo(step - 1)}
                  >
                    <ArrowLeft /> Back
                  </Button>
                  {isLast ? (
                    <Button type="submit" size="lg" disabled={submit.isPending || uploading}>
                      {submit.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                      {submit.isPending ? "Sending…" : "Submit requirements"}
                    </Button>
                  ) : (
                    <Button type="submit" size="lg">
                      Next <ArrowRight />
                    </Button>
                  )}
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo />
          <p>Your answers are sent securely to the Grenergy team and are not shared publicly.</p>
        </div>
      </footer>
    </div>
  );
}
