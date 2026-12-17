import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { STATUS_VALUES, type Answers } from "./form-schema";
import { assertAdmin, isAdmin, searchPattern, slugKey } from "./admin.server";
import { UPLOAD_BUCKET, loadForm } from "./questionnaire.server";

export const PAGE_SIZE = 25;

const filters = z.object({
  q: z.string().max(120).default(""),
  status: z.string().max(20).default(""),
});

const LIST_COLUMNS =
  "id, reference_code, status, company_name, contact_name, email, country, created_at" as const;

export const getAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({
    isAdmin: await isAdmin(context.supabase, context.userId),
    userId: context.userId,
  }));

export const listSubmissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => filters.extend({ page: z.number().int().min(1).max(10000).default(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    let query = context.supabase
      .from("submissions")
      .select(LIST_COLUMNS, { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id");
    if ((STATUS_VALUES as string[]).includes(data.status)) query = query.eq("status", data.status);
    const pattern = searchPattern(data.q);
    if (pattern) {
      query = query.or(
        ["company_name", "contact_name", "email", "country", "reference_code", "phone"]
          .map((c) => `${c}.ilike.${pattern}`)
          .join(","),
      );
    }
    const from = (data.page - 1) * PAGE_SIZE;
    const { data: rows, error, count } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);

    const counts: Record<string, number> = {};
    await Promise.all(
      STATUS_VALUES.map(async (status) => {
        const res = await context.supabase
          .from("submissions")
          .select("id", { count: "exact", head: true })
          .eq("status", status);
        counts[status] = res.count ?? 0;
      }),
    );
    return { rows, total: count ?? 0, counts };
  });

export const getSubmission = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const [submission, files, form] = await Promise.all([
      context.supabase.from("submissions").select("*").eq("id", data.id).maybeSingle(),
      context.supabase
        .from("submission_files")
        .select("id, file_name, size_bytes, mime_type")
        .eq("submission_id", data.id)
        .order("created_at"),
      loadForm(context.supabase),
    ]);
    if (submission.error) throw new Error(submission.error.message);
    if (files.error) throw new Error(files.error.message);
    if (!submission.data) return null;
    return {
      submission: { ...submission.data, answers: (submission.data.answers ?? {}) as Answers },
      files: files.data,
      form,
    };
  });

export const updateSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(STATUS_VALUES).optional(),
        admin_notes: z.string().max(5000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const patch: { status?: string; admin_notes?: string } = {};
    if (data.status !== undefined) patch.status = data.status;
    if (data.admin_notes !== undefined) patch.admin_notes = data.admin_notes;
    const { data: updated, error } = await context.supabase
      .from("submissions")
      .update(patch)
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (updated.length === 0) throw new Error("Submission not found");
    return { ok: true };
  });

export const deleteSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: files } = await context.supabase
      .from("submission_files")
      .select("storage_path")
      .eq("submission_id", data.id);
    const { data: deleted, error } = await context.supabase
      .from("submissions")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (deleted.length === 0) throw new Error("Submission not found");
    if (files && files.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: removeError } = await supabaseAdmin.storage
        .from(UPLOAD_BUCKET)
        .remove(files.map((f) => f.storage_path));
      if (removeError) console.error("Could not remove uploaded files", removeError);
    }
    return { ok: true };
  });

export const getFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fileId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: file, error } = await context.supabase
      .from("submission_files")
      .select("storage_path, file_name")
      .eq("id", data.fileId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!file) throw new Error("File not found");
    const { data: signed, error: signError } = await context.supabase.storage
      .from(UPLOAD_BUCKET)
      .createSignedUrl(file.storage_path, 300, { download: file.file_name });
    if (signError || !signed) throw new Error("Could not open this file");
    return { url: signed.signedUrl };
  });

export const exportSubmissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => filters.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const pattern = searchPattern(data.q);
    const rows: {
      id: string;
      reference_code: string;
      created_at: string;
      status: string;
      admin_notes: string;
      answers: Answers;
    }[] = [];
    const batch = 500;
    for (let offset = 0; ; ) {
      let query = context.supabase
        .from("submissions")
        .select("id, reference_code, created_at, status, admin_notes, answers")
        .order("created_at", { ascending: false })
        .order("id");
      if ((STATUS_VALUES as string[]).includes(data.status)) query = query.eq("status", data.status);
      if (pattern) {
        query = query.or(
          ["company_name", "contact_name", "email", "country", "reference_code", "phone"]
            .map((c) => `${c}.ilike.${pattern}`)
            .join(","),
        );
      }
      const { data: page, error } = await query.range(offset, offset + batch - 1);
      if (error) throw new Error(error.message);
      for (const r of page) rows.push({ ...r, answers: (r.answers ?? {}) as Answers });
      if (page.length === 0) break;
      offset += page.length;
      if (rows.length >= 20000) break;
    }

    const fileNames: Record<string, string[]> = {};
    const ids = rows.map((r) => r.id);
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      for (let offset = 0; ; ) {
        const { data: files, error } = await context.supabase
          .from("submission_files")
          .select("id, submission_id, file_name")
          .in("submission_id", chunk)
          .order("id")
          .range(offset, offset + 999);
        if (error) throw new Error(error.message);
        for (const f of files) (fileNames[f.submission_id] ??= []).push(f.file_name);
        if (files.length === 0) break;
        offset += files.length;
      }
    }

    const form = await loadForm(context.supabase);
    const columns = form.flatMap((s) =>
      s.questions.filter((q) => q.type !== "file").map((q) => ({ key: q.key, label: q.label })),
    );
    return {
      columns,
      rows: rows.map((r) => ({
        reference_code: r.reference_code,
        created_at: r.created_at,
        status: r.status,
        admin_notes: r.admin_notes,
        answers: r.answers,
        file_names: fileNames[r.id] ?? [],
      })),
    };
  });

// ---- Form content ----

export const getAdminForm = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    return loadForm(context.supabase);
  });

export const saveSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        title: z.string().trim().min(1).max(80),
        description: z.string().trim().max(400),
        is_active: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: updated, error } = await context.supabase
      .from("form_sections")
      .update({ title: data.title, description: data.description, is_active: data.is_active })
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (updated.length === 0) throw new Error("Section not found");
    return { ok: true };
  });

const optionList = z
  .array(z.string().trim().min(1).max(120))
  .max(40)
  .refine((list) => new Set(list).size === list.length, "Options must be unique")
  .refine((list) => list.every((o) => !o.startsWith("Other: ")), "Options cannot start with 'Other: '");

const questionContent = z.object({
  label: z.string().trim().min(1).max(300),
  help_text: z.string().trim().max(500),
  placeholder: z.string().trim().max(150),
  options: optionList,
  required: z.boolean(),
  allow_other: z.boolean(),
  allow_unsure: z.boolean(),
  is_active: z.boolean(),
  width: z.enum(["full", "half"]),
});

const CHOICE_TYPES = ["select", "radio", "multiselect"];

export const saveQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => questionContent.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: existing, error: readError } = await context.supabase
      .from("form_questions")
      .select("type, is_locked")
      .eq("id", data.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!existing) throw new Error("Question not found");
    const isChoice = CHOICE_TYPES.includes(existing.type);
    if (isChoice && data.options.length === 0) {
      return { ok: false as const, error: "Add at least one option." };
    }
    const { error } = await context.supabase
      .from("form_questions")
      .update({
        label: data.label,
        help_text: data.help_text,
        placeholder: data.placeholder,
        options: isChoice ? data.options : [],
        // Locked questions (contact details, consent) always stay visible and required as set up.
        ...(existing.is_locked ? {} : { required: data.required, is_active: data.is_active }),
        allow_other: isChoice ? data.allow_other : false,
        allow_unsure: ["text", "tel"].includes(existing.type) ? data.allow_unsure : false,
        width: data.width,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const createQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    questionContent
      .extend({
        section_id: z.string().uuid(),
        type: z.enum(["text", "textarea", "select", "radio", "multiselect"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const isChoice = CHOICE_TYPES.includes(data.type);
    if (isChoice && data.options.length === 0) {
      return { ok: false as const, error: "Add at least one option." };
    }
    const { data: last } = await context.supabase
      .from("form_questions")
      .select("sort_order")
      .eq("section_id", data.section_id)
      .order("sort_order", { ascending: false })
      .limit(1);
    const sortOrder = (last?.[0]?.sort_order ?? 0) + 10;
    const { error } = await context.supabase.from("form_questions").insert({
      section_id: data.section_id,
      key: slugKey(data.label),
      type: data.type,
      label: data.label,
      help_text: data.help_text,
      placeholder: data.placeholder,
      options: isChoice ? data.options : [],
      required: data.required,
      allow_other: isChoice ? data.allow_other : false,
      allow_unsure: data.type === "text" ? data.allow_unsure : false,
      is_active: data.is_active,
      width: data.width,
      sort_order: sortOrder,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const deleteQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("form_questions")
      .delete()
      .eq("id", data.id)
      .eq("is_locked", false)
      .select("id");
    if (error) throw new Error(error.message);
    if (deleted.length === 0) throw new Error("This question cannot be deleted");
    return { ok: true };
  });

export const reorderQuestions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ section_id: z.string().uuid(), ids: z.array(z.string().uuid()).min(1).max(200) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    for (const [index, id] of data.ids.entries()) {
      const { error } = await context.supabase
        .from("form_questions")
        .update({ sort_order: (index + 1) * 10 })
        .eq("id", id)
        .eq("section_id", data.section_id);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
