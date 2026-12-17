import { formatAnswer, statusLabel, type Answers } from "./form-schema";

export type CsvSubmission = {
  reference_code: string;
  created_at: string;
  status: string;
  admin_notes: string;
  answers: Answers;
  file_names: string[];
};

// Cells starting with = + - @ are prefixed so spreadsheet apps never run them as formulas.
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildCsv(
  columns: { key: string; label: string }[],
  rows: CsvSubmission[],
): string {
  const known = new Set(columns.map((c) => c.key));
  const extra: string[] = [];
  for (const row of rows) {
    for (const key of Object.keys(row.answers)) {
      if (!known.has(key)) {
        known.add(key);
        extra.push(key);
      }
    }
  }
  const all = [...columns, ...extra.map((key) => ({ key, label: key }))];
  const header = ["Reference", "Submitted (UTC)", "Status", ...all.map((c) => c.label), "Files", "Internal notes"];
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.reference_code,
        row.created_at,
        statusLabel(row.status),
        ...all.map((c) => formatAnswer(row.answers[c.key])),
        row.file_names.join("; "),
        row.admin_notes,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  // BOM so Excel opens it as UTF-8.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
