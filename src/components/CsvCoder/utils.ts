import type { CsvRow } from "./types";

export const LABEL_FIELD = "Label";
export const NOTES_FIELD = "Notes";
export const FLAG_FIELD = "Flag";
export const IDENTITY_FIELDS = ["Class", "id", "Day", "Date", "Question"];
export const CODING_FIELDS = [...IDENTITY_FIELDS, "Student Coding", LABEL_FIELD, NOTES_FIELD, FLAG_FIELD];

export function isBlankOrNA(value: unknown): boolean {
  const str = String(value ?? "").trim();
  return str === "" || str.toLowerCase() === "na";
}

export function parseLabelValue(value: string | undefined): string[] {
  if (isBlankOrNA(value)) {
    return [];
  }
  return String(value)
    .split(";")
    .map((code) => code.trim().toLowerCase())
    .filter(Boolean);
}

export function isTauriDesktop(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

const comparisonFields = new Set([
  "class", "id", "day", "date", "question", "student coding", "reference",
  "referencenotes", "referenceflag", "vote", "votes", "totalvotes",
  "label", "notes", "flag", "__questionnumber",
]);

export function coderFields(row: CsvRow): string[] {
  return Object.keys(row).filter((field) => {
    const name = field.toLowerCase();
    return !comparisonFields.has(name) && !name.endsWith("notes") && !name.endsWith("flag");
  });
}

export function alignmentStatus(row: CsvRow): "Agrees" | "Disagrees" | "Unanswered" {
  const code = row[coderFields(row)[0]];
  if (isBlankOrNA(code) || isBlankOrNA(row.Reference)) return "Unanswered";
  const normalize = (value: string) => value.trim().replace(/;\s*/g, ";");
  return normalize(code) === normalize(row.Reference) ? "Agrees" : "Disagrees";
}

export const MODEL_NOTE_SCHEMA = "curiosity-model/1";

export type ModelNote = {
  code: string;
  probabilities: [string, number][];
  codeSet: string[];
  words: [string, number][];
};

export type ModelCoding = { coder: string; note: ModelNote };

function isPair(value: unknown): value is [string, number] {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && Number.isFinite(value[1]);
}

export function parseModelNote(value: string | undefined): ModelNote | null {
  const text = String(value ?? "").trim();
  if (!text.startsWith("{")) return null;
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (parsed?.schema !== MODEL_NOTE_SCHEMA || typeof parsed.code !== "string") return null;
  const probabilities = Object.entries(parsed.probabilities ?? {})
    .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
    .sort(([a], [b]) => a.localeCompare(b));
  if (probabilities.length === 0) return null;
  return {
    code: parsed.code,
    probabilities,
    codeSet: Array.isArray(parsed.code_set) ? parsed.code_set.filter((c: unknown) => typeof c === "string") : [],
    words: Array.isArray(parsed.words) ? parsed.words.filter(isPair) : [],
  };
}

function notesFor(row: CsvRow, coder: string): string | undefined {
  const key = Object.keys(row).find((k) => k.toLowerCase() === `${coder.toLowerCase()}notes`);
  return key ? row[key] : undefined;
}

export function modelCodings(row: CsvRow | undefined): ModelCoding[] {
  if (!row) return [];
  return coderFields(row).flatMap((coder) => {
    const note = parseModelNote(notesFor(row, coder));
    return note ? [{ coder, note }] : [];
  });
}

export function hasModelCodings(rows: CsvRow[]): boolean {
  return rows.some((row) => modelCodings(row).length > 0);
}

export function modelNoteSummary(note: ModelNote): string {
  const shown = new Set([note.code, ...note.codeSet]);
  return note.probabilities
    .filter(([code]) => shown.has(code))
    .sort(([, a], [, b]) => b - a)
    .map(([code, probability]) => `${code} ${Math.round(probability * 100)}%`)
    .join(", ");
}

export function coderAgreement(row: CsvRow): { votes: number; total: number } {
  const counts = new Map<string, number>();
  for (const key of coderFields(row)) {
    if (isBlankOrNA(row[key])) continue;
    const code = row[key].trim();
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return { votes: Math.max(0, ...counts.values()), total };
}

export function modelEntropy(row: CsvRow): number | null {
  const [coding] = modelCodings(row);
  if (!coding) return null;
  return coding.note.probabilities.reduce((sum, [, p]) => (p > 0 ? sum - p * Math.log2(p) : sum), 0);
}

export type RowOrder = "disagreement" | "question" | "entropy";

export function orderRows(rows: CsvRow[], order: RowOrder, isAlignment: boolean): CsvRow[] {
  const number = (row: CsvRow) => Number(row.__QuestionNumber);
  const share = (row: CsvRow) => {
    const { votes, total } = coderAgreement(row);
    return total === 0 ? 0 : votes / total;
  };
  const key: Record<RowOrder, (row: CsvRow) => number> = {
    question: () => 0,
    disagreement: isAlignment ? (row) => (alignmentStatus(row) === "Disagrees" ? 0 : 1) : share,
    entropy: (row) => -(modelEntropy(row) ?? -1),
  };
  return [...rows].sort((a, b) => key[order](a) - key[order](b) || number(a) - number(b));
}
