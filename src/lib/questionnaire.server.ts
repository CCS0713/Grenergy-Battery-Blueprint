import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  QUESTION_TYPES,
  type Question,
  type QuestionType,
  type Section,
  type ShowIf,
} from "./form-schema";

export const UPLOAD_BUCKET = "questionnaire-uploads";

type Db = SupabaseClient<Database>;
type SectionRow = Database["public"]["Tables"]["form_sections"]["Row"];
type QuestionRow = Database["public"]["Tables"]["form_questions"]["Row"];

// Read-only client for visitors: only the public read rules apply.
export function createPublicClient(): Db {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Backend is not configured.");
  return createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

function parseShowIf(value: unknown): ShowIf | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const key = record["key"];
  const includes = record["includes"];
  if (typeof key !== "string" || !Array.isArray(includes)) return null;
  return { key, includes: includes.filter((v): v is string => typeof v === "string") };
}

export function toQuestion(row: QuestionRow): Question {
  const type = (QUESTION_TYPES as readonly string[]).includes(row.type)
    ? (row.type as QuestionType)
    : "text";
  return {
    id: row.id,
    section_id: row.section_id,
    key: row.key,
    label: row.label,
    help_text: row.help_text,
    placeholder: row.placeholder,
    type,
    options: Array.isArray(row.options)
      ? row.options.filter((v): v is string => typeof v === "string")
      : [],
    required: row.required,
    allow_other: row.allow_other,
    allow_unsure: row.allow_unsure,
    show_if: parseShowIf(row.show_if),
    width: row.width === "half" ? "half" : "full",
    sort_order: row.sort_order,
    is_active: row.is_active,
    is_locked: row.is_locked,
  };
}

export function buildSections(sections: SectionRow[], questions: QuestionRow[]): Section[] {
  return sections.map((s) => ({
    id: s.id,
    key: s.key,
    title: s.title,
    description: s.description,
    sort_order: s.sort_order,
    is_active: s.is_active,
    questions: questions.filter((q) => q.section_id === s.id).map(toQuestion),
  }));
}

// Loads the form as the given client is allowed to see it (visitors: visible parts only).
export async function loadForm(client: Db): Promise<Section[]> {
  const [sections, questions] = await Promise.all([
    client.from("form_sections").select("*").order("sort_order").order("id"),
    client.from("form_questions").select("*").order("sort_order").order("id"),
  ]);
  if (sections.error) throw new Error(sections.error.message);
  if (questions.error) throw new Error(questions.error.message);
  return buildSections(sections.data, questions.data);
}

export function makeReference(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (const b of bytes) code += alphabet[b % alphabet.length] ?? "X";
  const d = new Date();
  const stamp = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  return `GRN-${stamp}-${code}`;
}

export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_.]+/, "");
  return (cleaned || "file").slice(-80);
}
