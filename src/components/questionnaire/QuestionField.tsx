import { Check, Sparkles } from "lucide-react";
import { useId } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { OTHER_PREFIX, UNSURE, isOtherValue, type AnswerValue, type Question } from "@/lib/form-schema";
import { cn } from "@/lib/utils";

type Props = {
  question: Question;
  value: AnswerValue | undefined;
  error: string | undefined;
  onChange: (value: AnswerValue | undefined) => void;
};

const OTHER_ITEM = "__other__";

function isUnsureOption(option: string) {
  return /^not sure/i.test(option);
}

function ChoiceCard({
  role,
  checked,
  label,
  onClick,
}: {
  role: "radio" | "checkbox";
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  const unsure = isUnsureOption(label);
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      onClick={onClick}
      className={cn(
        "group flex min-h-11 items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        unsure ? "border-dashed" : "border-solid",
        checked
          ? unsure
            ? "border-brand-green bg-accent text-accent-foreground"
            : "border-primary bg-secondary text-secondary-foreground"
          : "border-input bg-card text-foreground hover:border-primary/50 hover:bg-muted",
      )}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center border transition-colors",
          role === "radio" ? "rounded-full" : "rounded-sm",
          checked
            ? unsure
              ? "border-brand-green bg-brand-green text-primary-foreground"
              : "border-primary bg-primary text-primary-foreground"
            : "border-input bg-background",
        )}
      >
        {checked && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 font-medium">{label}</span>
      {unsure && <Sparkles className="size-4 shrink-0 text-brand-green" aria-hidden="true" />}
    </button>
  );
}

export function QuestionField({ question, value, error, onChange }: Props) {
  const id = useId();
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const describedBy =
    [question.help_text ? helpId : null, error ? errorId : null].filter(Boolean).join(" ") ||
    undefined;

  const labelText = (
    <>
      {question.label}
      {question.required ? (
        <span className="ml-1 text-destructive" aria-hidden="true">
          *
        </span>
      ) : (
        question.type !== "consent" && (
          <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span>
        )
      )}
    </>
  );
  const help = question.help_text ? (
    <p id={helpId} className="text-sm text-muted-foreground">
      {question.help_text}
    </p>
  ) : null;
  const errorNode = error ? (
    <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
      {error}
    </p>
  ) : null;

  const wrapper = cn("flex flex-col gap-2", question.width === "half" ? "sm:col-span-1" : "sm:col-span-2");

  if (question.type === "consent") {
    return (
      <div className={wrapper} data-question={question.key}>
        <label
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-md border bg-card p-4",
            error ? "border-destructive" : "border-input",
          )}
        >
          <Checkbox
            checked={value === true}
            onCheckedChange={(checked) => onChange(checked === true)}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            className="mt-0.5"
          />
          <span className="text-sm font-medium leading-relaxed text-foreground">{labelText}</span>
        </label>
        {help}
        {errorNode}
      </div>
    );
  }

  if (question.type === "text" || question.type === "email" || question.type === "tel") {
    const unsure = value === UNSURE;
    return (
      <div className={wrapper} data-question={question.key}>
        <label htmlFor={id} className="text-sm font-semibold text-foreground">
          {labelText}
        </label>
        {help}
        <Input
          id={id}
          type={question.type}
          inputMode={question.type === "tel" ? "tel" : undefined}
          autoComplete={
            question.type === "email" ? "email" : question.type === "tel" ? "tel" : "off"
          }
          value={unsure ? "" : typeof value === "string" ? value : ""}
          placeholder={unsure ? "We will recommend this for you" : question.placeholder}
          disabled={unsure}
          maxLength={question.type === "email" ? 255 : 200}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={cn("h-11 bg-card", error && "border-destructive")}
        />
        {question.allow_unsure && (
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted-foreground">
            <Checkbox
              checked={unsure}
              onCheckedChange={(checked) => onChange(checked === true ? UNSURE : "")}
            />
            <span>Not sure / Please recommend</span>
          </label>
        )}
        {errorNode}
      </div>
    );
  }

  if (question.type === "textarea") {
    return (
      <div className={wrapper} data-question={question.key}>
        <label htmlFor={id} className="text-sm font-semibold text-foreground">
          {labelText}
        </label>
        {help}
        <Textarea
          id={id}
          rows={4}
          value={typeof value === "string" ? value : ""}
          placeholder={question.placeholder}
          maxLength={2000}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={cn("bg-card", error && "border-destructive")}
        />
        {errorNode}
      </div>
    );
  }

  if (question.type === "select") {
    const current = typeof value === "string" ? value : "";
    const other = isOtherValue(current);
    return (
      <div className={wrapper} data-question={question.key}>
        <label htmlFor={id} className="text-sm font-semibold text-foreground">
          {labelText}
        </label>
        {help}
        <Select
          value={other ? OTHER_ITEM : current}
          onValueChange={(v) => onChange(v === OTHER_ITEM ? OTHER_PREFIX : v)}
        >
          <SelectTrigger
            id={id}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            className={cn("h-11 bg-card", error && "border-destructive")}
          >
            <SelectValue placeholder="Select an option" />
          </SelectTrigger>
          <SelectContent>
            {question.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
            {question.allow_other && <SelectItem value={OTHER_ITEM}>Other</SelectItem>}
          </SelectContent>
        </Select>
        {other && (
          <Input
            aria-label={`${question.label}: other`}
            value={current.slice(OTHER_PREFIX.length)}
            placeholder="Please specify"
            maxLength={200}
            onChange={(e) => onChange(`${OTHER_PREFIX}${e.target.value}`)}
            className="h-11 bg-card"
          />
        )}
        {errorNode}
      </div>
    );
  }

  if (question.type === "radio") {
    const current = typeof value === "string" ? value : "";
    const other = isOtherValue(current);
    return (
      <fieldset className={wrapper} data-question={question.key} aria-describedby={describedBy}>
        <legend className="mb-2 text-sm font-semibold text-foreground">{labelText}</legend>
        {help}
        <div role="radiogroup" aria-label={question.label} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {question.options.map((option) => (
            <ChoiceCard
              key={option}
              role="radio"
              label={option}
              checked={current === option}
              onClick={() => onChange(current === option && !question.required ? "" : option)}
            />
          ))}
          {question.allow_other && (
            <ChoiceCard
              role="radio"
              label="Other"
              checked={other}
              onClick={() => onChange(other ? "" : OTHER_PREFIX)}
            />
          )}
        </div>
        {other && (
          <Input
            aria-label={`${question.label}: other`}
            value={current.slice(OTHER_PREFIX.length)}
            placeholder="Please specify"
            maxLength={200}
            onChange={(e) => onChange(`${OTHER_PREFIX}${e.target.value}`)}
            className="h-11 bg-card sm:max-w-sm"
          />
        )}
        {errorNode}
      </fieldset>
    );
  }

  if (question.type === "multiselect") {
    const current = Array.isArray(value) ? value : [];
    const otherValue = current.find(isOtherValue);
    const toggle = (option: string) =>
      onChange(current.includes(option) ? current.filter((v) => v !== option) : [...current, option]);
    return (
      <fieldset className={wrapper} data-question={question.key} aria-describedby={describedBy}>
        <legend className="mb-2 text-sm font-semibold text-foreground">{labelText}</legend>
        {help}
        <div role="group" aria-label={question.label} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {question.options.map((option) => (
            <ChoiceCard
              key={option}
              role="checkbox"
              label={option}
              checked={current.includes(option)}
              onClick={() => toggle(option)}
            />
          ))}
          {question.allow_other && (
            <ChoiceCard
              role="checkbox"
              label="Other"
              checked={otherValue !== undefined}
              onClick={() =>
                onChange(
                  otherValue !== undefined
                    ? current.filter((v) => !isOtherValue(v))
                    : [...current, OTHER_PREFIX],
                )
              }
            />
          )}
        </div>
        {otherValue !== undefined && (
          <Input
            aria-label={`${question.label}: other`}
            value={otherValue.slice(OTHER_PREFIX.length)}
            placeholder="Please specify"
            maxLength={200}
            onChange={(e) =>
              onChange(
                current.map((v) => (isOtherValue(v) ? `${OTHER_PREFIX}${e.target.value}` : v)),
              )
            }
            className="h-11 bg-card sm:max-w-sm"
          />
        )}
        {errorNode}
      </fieldset>
    );
  }

  return null;
}
