// Shared between the browser form and the server: types, visibility and validation rules.
export const UNSURE = "Not sure / Please recommend";
export const OTHER_PREFIX = "Other: ";

export const QUESTION_TYPES = [
  "text",
  "email",
  "tel",
  "textarea",
  "select",
  "radio",
  "multiselect",
  "file",
  "consent",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export type ShowIf = { key: string; includes: string[] };

export type Question = {
  id: string;
  section_id: string;
  key: string;
  label: string;
  help_text: string;
  placeholder: string;
  type: QuestionType;
  options: string[];
  required: boolean;
  allow_other: boolean;
  allow_unsure: boolean;
  show_if: ShowIf | null;
  width: "full" | "half";
  sort_order: number;
  is_active: boolean;
  is_locked: boolean;
};

export type Section = {
  id: string;
  key: string;
  title: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  questions: Question[];
};

export type AnswerValue = string | string[] | boolean;
export type Answers = Record<string, AnswerValue>;

export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const ALLOWED_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "txt",
  "zip",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TEXT_MAX = 200;
const TEXTAREA_MAX = 2000;

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function isOtherValue(value: string): boolean {
  return value.startsWith(OTHER_PREFIX);
}

export function isVisible(question: Question, answers: Answers): boolean {
  if (!question.is_active) return false;
  const rule = question.show_if;
  if (!rule) return true;
  const value = answers[rule.key];
  if (typeof value === "string") return rule.includes.includes(value);
  if (Array.isArray(value)) return value.some((v) => rule.includes.includes(v));
  return false;
}

function isEmpty(value: AnswerValue | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return value === false;
}

function choiceError(question: Question, value: string): string | null {
  if (question.options.includes(value)) return null;
  if (question.allow_other && isOtherValue(value)) {
    const text = value.slice(OTHER_PREFIX.length).trim();
    if (text === "") return "Please describe your other choice.";
    if (text.length > TEXT_MAX) return `Please keep this under ${TEXT_MAX} characters.`;
    return null;
  }
  return "Please choose one of the listed options.";
}

export function validateQuestion(question: Question, raw: AnswerValue | undefined): string | null {
  if (question.type === "file") return null;
  if (isEmpty(raw)) return question.required ? "This field is required." : null;
  const value = raw as AnswerValue;
  switch (question.type) {
    case "consent":
      return typeof value === "boolean" ? null : "Please tick the box.";
    case "email":
      if (typeof value !== "string") return "Please enter a valid email address.";
      if (value.trim().length > 255) return "Please keep this under 255 characters.";
      return EMAIL_RE.test(value.trim()) ? null : "Please enter a valid email address.";
    case "text":
    case "tel":
      if (typeof value !== "string") return "Please enter text.";
      return value.trim().length > TEXT_MAX
        ? `Please keep this under ${TEXT_MAX} characters.`
        : null;
    case "textarea":
      if (typeof value !== "string") return "Please enter text.";
      return value.trim().length > TEXTAREA_MAX
        ? `Please keep this under ${TEXTAREA_MAX} characters.`
        : null;
    case "select":
    case "radio":
      if (typeof value !== "string") return "Please choose one of the listed options.";
      return choiceError(question, value);
    case "multiselect": {
      if (!Array.isArray(value)) return "Please choose from the listed options.";
      if (value.length > question.options.length + 1) return "Too many choices selected.";
      for (const item of value) {
        if (typeof item !== "string") return "Please choose from the listed options.";
        const error = choiceError(question, item);
        if (error) return error;
      }
      return null;
    }
  }
}

export function validateQuestions(
  questions: Question[],
  answers: Answers,
): { errors: Record<string, string>; clean: Answers } {
  const errors: Record<string, string> = {};
  const clean: Answers = {};
  for (const question of questions) {
    if (!isVisible(question, answers)) continue;
    const raw = answers[question.key];
    const error = validateQuestion(question, raw);
    if (error) {
      errors[question.key] = error;
      continue;
    }
    if (question.type === "file" || isEmpty(raw)) continue;
    if (typeof raw === "string") clean[question.key] = raw.trim();
    else if (Array.isArray(raw)) clean[question.key] = raw.map((v) => v.trim());
    else if (raw !== undefined) clean[question.key] = raw;
  }
  return { errors, clean };
}

export function formatAnswer(value: AnswerValue | undefined): string {
  if (value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join("; ");
  return value;
}

export const STATUSES = [
  { value: "new", label: "New" },
  { value: "in_review", label: "In review" },
  { value: "quoted", label: "Quoted" },
  { value: "follow_up", label: "Follow up" },
  { value: "won", label: "Won" },
  { value: "closed", label: "Closed" },
] as const;
export type SubmissionStatus = (typeof STATUSES)[number]["value"];
export const STATUS_VALUES = STATUSES.map((s) => s.value) as [
  SubmissionStatus,
  ...SubmissionStatus[],
];

export function statusLabel(value: string): string {
  return STATUSES.find((s) => s.value === value)?.label ?? value;
}
