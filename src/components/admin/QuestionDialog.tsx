import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Question } from "@/lib/form-schema";

export const TYPE_LABELS: Record<string, string> = {
  text: "Short text",
  email: "Email",
  tel: "Phone",
  textarea: "Long text",
  select: "Dropdown",
  radio: "Single choice",
  multiselect: "Multiple choice",
  file: "File upload",
  consent: "Consent tick box",
};

const NEW_TYPES = ["text", "textarea", "radio", "multiselect", "select"] as const;
export type NewType = (typeof NEW_TYPES)[number];

export type QuestionDraft = {
  type: string;
  label: string;
  help_text: string;
  placeholder: string;
  options: string[];
  required: boolean;
  allow_other: boolean;
  allow_unsure: boolean;
  is_active: boolean;
  width: "full" | "half";
};

const EMPTY: QuestionDraft = {
  type: "text",
  label: "",
  help_text: "",
  placeholder: "",
  options: [],
  required: false,
  allow_other: false,
  allow_unsure: false,
  is_active: true,
  width: "full",
};

type Props = {
  open: boolean;
  question: Question | null;
  saving: boolean;
  onClose: () => void;
  onSave: (draft: QuestionDraft) => void;
};

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 rounded-md border border-border p-3">
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

export function QuestionDialog({ open, question, saving, onClose, onSave }: Props) {
  const [draft, setDraft] = useState<QuestionDraft>(EMPTY);
  const [newOption, setNewOption] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProblem(null);
    setNewOption("");
    setDraft(
      question
        ? {
            type: question.type,
            label: question.label,
            help_text: question.help_text,
            placeholder: question.placeholder,
            options: [...question.options],
            required: question.required,
            allow_other: question.allow_other,
            allow_unsure: question.allow_unsure,
            is_active: question.is_active,
            width: question.width,
          }
        : EMPTY,
    );
  }, [open, question]);

  const set = <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const isChoice = ["select", "radio", "multiselect"].includes(draft.type);
  const isShortText = ["text", "tel"].includes(draft.type);
  const hasPlaceholder = ["text", "email", "tel", "textarea"].includes(draft.type);
  const locked = question?.is_locked ?? false;

  const addOption = () => {
    const value = newOption.trim();
    if (!value) return;
    if (draft.options.includes(value)) {
      setProblem("That option already exists.");
      return;
    }
    set("options", [...draft.options, value]);
    setNewOption("");
    setProblem(null);
  };
  const moveOption = (index: number, delta: number) => {
    const next = [...draft.options];
    const a = next[index];
    const b = next[index + delta];
    if (a === undefined || b === undefined) return;
    next[index] = b;
    next[index + delta] = a;
    set("options", next);
  };

  const save = () => {
    const options = draft.options.map((o) => o.trim()).filter(Boolean);
    if (!draft.label.trim()) return setProblem("Please enter the question text.");
    if (isChoice && options.length === 0) return setProblem("Add at least one option.");
    if (new Set(options).size !== options.length) return setProblem("Each option must be different.");
    setProblem(null);
    onSave({ ...draft, label: draft.label.trim(), options });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{question ? "Edit question" : "Add question"}</DialogTitle>
          <DialogDescription>
            {question
              ? `${TYPE_LABELS[question.type] ?? question.type} question. Changes appear on the form straight away.`
              : "The new question is added at the end of this step."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {!question && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="q-type" className="text-sm font-medium text-foreground">
                Answer type
              </label>
              <Select value={draft.type} onValueChange={(v) => set("type", v)}>
                <SelectTrigger id="q-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NEW_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="q-label" className="text-sm font-medium text-foreground">
              Question text
            </label>
            <Textarea
              id="q-label"
              rows={2}
              maxLength={300}
              value={draft.label}
              onChange={(e) => set("label", e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="q-help" className="text-sm font-medium text-foreground">
              Help text <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              id="q-help"
              rows={2}
              maxLength={500}
              value={draft.help_text}
              onChange={(e) => set("help_text", e.target.value)}
            />
          </div>
          {hasPlaceholder && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="q-placeholder" className="text-sm font-medium text-foreground">
                Example shown inside the empty field{" "}
                <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input
                id="q-placeholder"
                maxLength={150}
                value={draft.placeholder}
                onChange={(e) => set("placeholder", e.target.value)}
              />
            </div>
          )}

          {isChoice && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-foreground">Options</p>
              <ul className="flex flex-col gap-1.5">
                {draft.options.map((option, index) => (
                  <li key={index} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-1">
                    <Input
                      aria-label={`Option ${index + 1}`}
                      maxLength={120}
                      value={option}
                      onChange={(e) =>
                        set(
                          "options",
                          draft.options.map((o, i) => (i === index ? e.target.value : o)),
                        )
                      }
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label={`Move option ${index + 1} up`} disabled={index === 0} onClick={() => moveOption(index, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Move option ${index + 1} down`} disabled={index === draft.options.length - 1} onClick={() => moveOption(index, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove option ${index + 1}`} onClick={() => set("options", draft.options.filter((_, i) => i !== index))}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Input
                  aria-label="New option"
                  placeholder="Add an option, e.g. Not sure / Please recommend"
                  maxLength={120}
                  value={newOption}
                  onChange={(e) => setNewOption(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addOption();
                    }
                  }}
                />
                <Button type="button" variant="outline" onClick={addOption}>
                  <Plus /> Add
                </Button>
              </div>
              <Toggle
                label='Offer "Other" with a text box'
                checked={draft.allow_other}
                onChange={(v) => set("allow_other", v)}
              />
            </div>
          )}

          {isShortText && (
            <Toggle
              label='Offer "Not sure / Please recommend"'
              hint="Adds a tick box under the field."
              checked={draft.allow_unsure}
              onChange={(v) => set("allow_unsure", v)}
            />
          )}
          {draft.type !== "file" && (
            <Toggle
              label="Required"
              {...(locked ? { hint: "This question is always required as set." } : {})}
              checked={draft.required}
              disabled={locked}
              onChange={(v) => set("required", v)}
            />
          )}
          <Toggle
            label="Shown on the form"
            {...(locked ? { hint: "This question cannot be hidden." } : {})}
            checked={draft.is_active}
            disabled={locked}
            onChange={(v) => set("is_active", v)}
          />
          {draft.type !== "file" && draft.type !== "consent" && (
            <Toggle
              label="Half width"
              hint="Sits next to another half-width question on larger screens."
              checked={draft.width === "half"}
              onChange={(v) => set("width", v ? "half" : "full")}
            />
          )}
          {problem && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {problem}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={saving} onClick={save}>
            {question ? "Save changes" : "Add question"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
