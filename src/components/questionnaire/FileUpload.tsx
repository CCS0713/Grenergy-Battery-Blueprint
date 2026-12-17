import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, CheckCircle2, FileText, Loader2, UploadCloud, X } from "lucide-react";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  ALLOWED_EXTENSIONS,
  MAX_FILES,
  MAX_FILE_BYTES,
  fileExtension,
  type Question,
} from "@/lib/form-schema";
import { createUploadTargets } from "@/lib/questionnaire.functions";
import { cn } from "@/lib/utils";

export type UploadItem = {
  id: string;
  name: string;
  size: number;
  type: string;
  status: "uploading" | "done" | "error";
  path?: string;
  error?: string;
};

const BUCKET = "questionnaire-uploads";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

type Props = {
  question: Question;
  items: UploadItem[];
  setItems: Dispatch<SetStateAction<UploadItem[]>>;
  getSessionId: () => string;
};

export function FileUpload({ question, items, setItems, getSessionId }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const requestTargets = useServerFn(createUploadTargets);
  const targets = useMutation({ mutationFn: requestTargets });

  const patch = (id: string, change: Partial<UploadItem>) =>
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));

  async function addFiles(fileList: FileList | File[]) {
    setNotice(null);
    const incoming = Array.from(fileList);
    const room = MAX_FILES - items.length;
    const problems: string[] = [];
    if (incoming.length > room) problems.push(`You can attach up to ${MAX_FILES} files.`);
    const accepted: File[] = [];
    for (const file of incoming.slice(0, Math.max(room, 0))) {
      if (!ALLOWED_EXTENSIONS.includes(fileExtension(file.name))) {
        problems.push(`"${file.name}" is not an accepted file type.`);
      } else if (file.size > MAX_FILE_BYTES) {
        problems.push(`"${file.name}" is larger than 20 MB.`);
      } else if (file.size === 0) {
        problems.push(`"${file.name}" is empty.`);
      } else {
        accepted.push(file);
      }
    }
    if (problems.length > 0) setNotice(problems.join(" "));
    if (accepted.length === 0) return;

    const pending = accepted.map((file) => ({
      file,
      item: {
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        type: file.type,
        status: "uploading" as const,
      },
    }));
    setItems((list) => [...list, ...pending.map((p) => p.item)]);

    try {
      const result = await targets.mutateAsync({
        data: {
          sessionId: getSessionId(),
          files: accepted.map((f) => ({ name: f.name, size: f.size, type: f.type })),
        },
      });
      if (!result.ok) {
        for (const p of pending) patch(p.item.id, { status: "error", error: result.error });
        return;
      }
      await Promise.all(
        pending.map(async (p, index) => {
          const target = result.targets[index];
          if (!target) {
            patch(p.item.id, { status: "error", error: "Upload failed. Please try again." });
            return;
          }
          const { error } = await supabase.storage
            .from(BUCKET)
            .uploadToSignedUrl(target.path, target.token, p.file, {
              contentType: p.file.type || "application/octet-stream",
            });
          if (error) {
            patch(p.item.id, { status: "error", error: "Upload failed. Please remove and try again." });
          } else {
            patch(p.item.id, { status: "done", path: target.path });
          }
        }),
      );
    } catch {
      for (const p of pending) {
        patch(p.item.id, { status: "error", error: "Upload failed. Please remove and try again." });
      }
    }
  }

  return (
    <div className="flex flex-col gap-3 sm:col-span-2" data-question={question.key}>
      <div>
        <p className="text-sm font-semibold text-foreground">
          {question.label}
          <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span>
        </p>
        {question.help_text && (
          <p className="mt-1 text-sm text-muted-foreground">{question.help_text}</p>
        )}
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-md border-2 border-dashed px-4 py-8 text-center transition-colors",
          dragging ? "border-primary bg-secondary" : "border-input bg-card",
        )}
      >
        <UploadCloud className="size-8 text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Drag files here, or</p>
        <Button
          type="button"
          variant="outline"
          disabled={items.length >= MAX_FILES}
          onClick={() => inputRef.current?.click()}
        >
          Choose files
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="sr-only"
          aria-label={question.label}
          accept={ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",")}
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {notice && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {notice}
        </p>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Attached files">
          {items.map((item) => (
            <li
              key={item.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border bg-card px-3 py-2"
            >
              <FileText className="size-5 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                <p
                  className={cn(
                    "flex items-center gap-1.5 text-xs",
                    item.status === "error" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {item.status === "uploading" && (
                    <>
                      <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Uploading…
                    </>
                  )}
                  {item.status === "done" && (
                    <>
                      <CheckCircle2 className="size-3 text-success" aria-hidden="true" />
                      Uploaded · {formatBytes(item.size)}
                    </>
                  )}
                  {item.status === "error" && (
                    <>
                      <AlertCircle className="size-3" aria-hidden="true" /> {item.error}
                    </>
                  )}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${item.name}`}
                disabled={item.status === "uploading"}
                onClick={() => setItems((list) => list.filter((i) => i.id !== item.id))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
