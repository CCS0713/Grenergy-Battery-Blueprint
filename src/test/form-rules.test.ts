import { describe, expect, it } from "vitest";

import { buildCsv, csvCell } from "@/lib/csv";
import { UNSURE, isVisible, validateQuestions, type Question } from "@/lib/form-schema";

function q(partial: Partial<Question> & { key: string; type: Question["type"] }): Question {
  return {
    id: partial.key,
    section_id: "s",
    label: partial.key,
    help_text: "",
    placeholder: "",
    options: [],
    required: false,
    allow_other: false,
    allow_unsure: false,
    show_if: null,
    width: "full",
    sort_order: 0,
    is_active: true,
    is_locked: false,
    ...partial,
  };
}

const voltage = q({ key: "voltage", type: "radio", required: true, allow_other: true, options: ["12V (12.8V)", UNSURE] });
const email = q({ key: "email", type: "email", required: true });
const consent = q({ key: "contact_consent", type: "consent", required: true });
const dcdc = q({ key: "dcdc", type: "radio", options: ["Yes", "No"] });
const dcdcOutput = q({ key: "dcdc_output", type: "text", required: true, show_if: { key: "dcdc", includes: ["Yes"] } });

describe("questionnaire rules", () => {
  it("requires contact consent to be ticked", () => {
    expect(validateQuestions([consent], { contact_consent: false }).errors).toHaveProperty("contact_consent");
    expect(validateQuestions([consent], { contact_consent: true }).errors).toEqual({});
  });

  it("accepts Not sure / Please recommend as an answer to a required question", () => {
    expect(validateQuestions([voltage], { voltage: UNSURE }).errors).toEqual({});
  });

  it("rejects choices that are not on the list, and empty Other", () => {
    expect(validateQuestions([voltage], { voltage: "999V" }).errors).toHaveProperty("voltage");
    expect(validateQuestions([voltage], { voltage: "Other: " }).errors).toHaveProperty("voltage");
    expect(validateQuestions([voltage], { voltage: "Other: 96V" }).errors).toEqual({});
  });

  it("rejects invalid email addresses", () => {
    expect(validateQuestions([email], { email: "not-an-email" }).errors).toHaveProperty("email");
    expect(validateQuestions([email], { email: " buyer@example.com " }).clean).toEqual({ email: "buyer@example.com" });
  });

  it("only asks follow-up questions when their condition is met, and drops hidden answers", () => {
    expect(isVisible(dcdcOutput, { dcdc: "No" })).toBe(false);
    expect(validateQuestions([dcdc, dcdcOutput], { dcdc: "No", dcdc_output: "12V 30A" })).toEqual({
      errors: {},
      clean: { dcdc: "No" },
    });
    expect(validateQuestions([dcdc, dcdcOutput], { dcdc: "Yes" }).errors).toHaveProperty("dcdc_output");
  });
});

describe("CSV export", () => {
  it("quotes commas and neutralises spreadsheet formulas", () => {
    expect(csvCell('Acme, "Inc"')).toBe('"Acme, ""Inc"""');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
  });

  it("writes one row per submission with answers under their question", () => {
    const csv = buildCsv(
      [{ key: "company_name", label: "Company name" }],
      [
        {
          reference_code: "GRN-1",
          created_at: "2026-01-01T00:00:00Z",
          status: "in_review",
          admin_notes: "call back",
          answers: { company_name: "Acme", legacy: ["a", "b"] },
          file_names: ["spec.pdf"],
        },
      ],
    );
    const lines = csv.replace("\uFEFF", "").trim().split("\r\n");
    expect(lines[0]).toBe("Reference,Submitted (UTC),Status,Company name,legacy,Files,Internal notes");
    expect(lines[1]).toBe("GRN-1,2026-01-01T00:00:00Z,In review,Acme,a; b,spec.pdf,call back");
  });
});
