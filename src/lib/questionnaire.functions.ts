import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  ALLOWED_EXTENSIONS,
  MAX_FILES,
  MAX_FILE_BYTES,
  fileExtension,
  isVisible,
  validateQuestions,
  type Answers,
} from "./form-schema";
import {
  UPLOAD_BUCKET,
  createPublicClient,
  loadForm,
  makeReference,
  safeFileName,
} from "./questionnaire.server";

const fileMeta = z.object({
  name: z.string().trim().min(1).max(200),
  size: z.number().int().positive().max(MAX_FILE_BYTES),
  type: z.string().max(150),
});

export const getFormDefinition = createServerFn({ method: "GET" }).handler(async () => {
  const sections = await loadForm(createPublicClient());
  return sections
    .filter((s) => s.is_active)
    .map((s) => ({ ...s, questions: s.questions.filter((q) => q.is_active) }))
    .filter((s) => s.questions.length > 0);
});

// Hands out one-time upload slots. Visitors can add files but never read or list them.
export const createUploadTargets = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        sessionId: z.string().uuid(),
        files: z.array(fileMeta).min(1).max(MAX_FILES),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    for (const file of data.files) {
      if (!ALLOWED_EXTENSIONS.includes(fileExtension(file.name))) {
        return { ok: false as const, error: `"${file.name}" is not an accepted file type.` };
      }
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const targets: { name: string; path: string; token: string }[] = [];
    for (const file of data.files) {
      const path = `incoming/${data.sessionId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const { data: signed, error } = await supabaseAdmin.storage
        .from(UPLOAD_BUCKET)
        .createSignedUploadUrl(path);
      if (error || !signed) {
        console.error("Could not create upload slot", error);
        return { ok: false as const, error: "Uploads are unavailable right now. Please try again." };
      }
      targets.push({ name: file.name, path, token: signed.token });
    }
    return { ok: true as const, targets };
  });

const submitInput = z.object({
  sessionId: z.string().uuid(),
  // Honeypot: real visitors never fill this.
  website_url: z.string().max(200).optional(),
  answers: z.record(
    z.string().max(80),
    z.union([z.string().max(2500), z.array(z.string().max(300)).max(60), z.boolean()]),
  ),
  files: z
    .array(fileMeta.extend({ path: z.string().min(1).max(400) }))
    .max(MAX_FILES),
});

export const submitQuestionnaire = createServerFn({ method: "POST" })
  .inputValidator((d) => submitInput.parse(d))
  .handler(async ({ data }) => {
    if (data.website_url && data.website_url.trim() !== "") {
      return { ok: true as const, reference: makeReference() };
    }

    const sections = (await loadForm(createPublicClient())).filter((s) => s.is_active);
    const questions = sections.flatMap((s) => s.questions);
    const answers = data.answers as Answers;
    const { errors, clean } = validateQuestions(questions, answers);
    if (Object.keys(errors).length > 0) {
      return { ok: false as const, errors, message: "Please check the highlighted answers." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Only accept files that were really uploaded through this visitor's upload slots.
    const prefix = `incoming/${data.sessionId}`;
    let uploaded = new Set<string>();
    if (data.files.length > 0) {
      const fileQuestion = questions.find((q) => q.type === "file" && isVisible(q, answers));
      if (!fileQuestion) {
        return { ok: false as const, errors: {}, message: "File uploads are not available." };
      }
      const { data: listed, error } = await supabaseAdmin.storage
        .from(UPLOAD_BUCKET)
        .list(prefix, { limit: 100 });
      if (error) {
        console.error("Could not verify uploads", error);
        return { ok: false as const, errors: {}, message: "We could not verify your files. Please try again." };
      }
      uploaded = new Set(listed.map((f) => `${prefix}/${f.name}`));
      for (const file of data.files) {
        if (!uploaded.has(file.path)) {
          return {
            ok: false as const,
            errors: {},
            message: `"${file.name}" did not finish uploading. Please remove it and add it again.`,
          };
        }
      }
    }

    const text = (key: string) => {
      const value = clean[key];
      return typeof value === "string" ? value : "";
    };

    const reference = makeReference();
    const { data: row, error: insertError } = await supabaseAdmin
      .from("submissions")
      .insert({
        reference_code: reference,
        company_name: text("company_name"),
        contact_name: text("contact_name"),
        email: text("email").toLowerCase(),
        phone: text("phone"),
        country: text("country"),
        contact_consent: clean["contact_consent"] === true,
        answers: clean,
      })
      .select("id")
      .single();
    if (insertError || !row) {
      console.error("Could not save submission", insertError);
      return { ok: false as const, errors: {}, message: "We could not save your answers. Please try again." };
    }

    if (data.files.length > 0) {
      const { error: filesError } = await supabaseAdmin.from("submission_files").insert(
        data.files.map((f) => ({
          submission_id: row.id,
          storage_path: f.path,
          file_name: f.name.slice(0, 200),
          size_bytes: f.size,
          mime_type: f.type,
        })),
      );
      if (filesError) console.error("Could not record uploaded files", filesError);
    }

    return { ok: true as const, reference };
  });
