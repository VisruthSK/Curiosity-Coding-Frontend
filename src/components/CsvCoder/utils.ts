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
  versus: string | null;
  words: string[];
  phrases: Phrase[];
  flip: [number, number, string] | null;
  sameDay: SimilarQuestion[];
  coded: SimilarQuestion[];
  taught: SimilarQuestion[];
  reason: string | null;
  shapley: ShapleyNote | null;
};

export type IdeaWithout = {
  code: string;
  probability: number;
  question: string;
  rival: string | null;
  rivalBefore: number | null;
  rivalProbability: number | null;
};

export type IdeaShare = {
  idea: string;
  concept: string | null;
  logOdds: number;
  share: number;
  spans: [number, number][];
  without: IdeaWithout | null;
};

export type BoundaryEdit = { code: string; probability: number; question: string };

function ideaWithout(value: any): IdeaWithout | null {
  if (!value || typeof value.code !== "string" || !Number.isFinite(value.probability) || typeof value.question !== "string") return null;
  const known = (field: unknown) => (Number.isFinite(field) ? (field as number) : null);
  return {
    code: value.code,
    probability: value.probability,
    question: value.question,
    rival: typeof value.rival === "string" ? value.rival : null,
    rivalBefore: known(value.rival_before),
    rivalProbability: known(value.rival_probability),
  };
}

export type Alternative = { code: string; probability: number; reason: string; ideas: IdeaShare[] };

export type ShapleyNote = {
  alternatives: Alternative[];
  boundary: BoundaryEdit[];
  wording: number;
  view: "ideas" | "words";
  rival: string | null;
  lead: number;
  ideas: IdeaShare[];
  minimalSet: string[];
  codeWithout: string | null;
};

function isSpan(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) && 0 <= value[0] && value[0] < value[1];
}

function ideaShares(value: unknown): IdeaShare[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item: any) => typeof item?.idea === "string" && Number.isFinite(item.log_odds) && Number.isFinite(item.share))
    .map((item: any) => ({
      idea: item.idea,
      logOdds: item.log_odds,
      share: item.share,
      spans: Array.isArray(item.spans) ? item.spans.filter(isSpan) : [],
      without: ideaWithout(item.without),
      concept: typeof item.concept === "string" ? item.concept : null,
    }));
}

function boundaryEdits(value: unknown): BoundaryEdit[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item: any) => typeof item?.code === "string" && Number.isFinite(item.probability) && typeof item.question === "string")
    .map((item: any) => ({ code: item.code, probability: item.probability, question: item.question }));
}

function alternatives(value: unknown): Alternative[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item: any) => typeof item?.code === "string" && Number.isFinite(item.probability))
    .map((item: any) => ({
      code: item.code,
      probability: item.probability,
      reason: typeof item.reason === "string" ? item.reason : "",
      ideas: ideaShares(item.ideas),
    }))
    .filter((item) => item.ideas.length > 0);
}

function shapleyNote(value: any): ShapleyNote | null {
  if (!value) return null;
  const ideas = ideaShares(value.ideas);
  if (ideas.length === 0) return null;
  return {
    alternatives: alternatives(value.alternatives),
    boundary: boundaryEdits(value.boundary),
    wording: Number.isFinite(value.wording) ? value.wording : 0,
    view: value.view === "words" ? "words" : "ideas",
    rival: typeof value.rival === "string" ? value.rival : null,
    lead: Number.isFinite(value.lead_log_odds) ? value.lead_log_odds : 0,
    ideas,
    minimalSet: Array.isArray(value.minimal_set) ? value.minimal_set.filter((idea: unknown) => typeof idea === "string") : [],
    codeWithout: typeof value.code_without === "string" ? value.code_without : null,
  };
}

export type SimilarQuestion = { text: string; code: string; detail: string; similarity: number | null };

function similarQuestions(value: unknown): SimilarQuestion[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is [string, string, string, ...unknown[]] => Array.isArray(item) && item.slice(0, 3).every((part) => typeof part === "string"))
    .map(([text, code, detail, similarity]) => ({
      text,
      code,
      detail,
      similarity: typeof similarity === "number" && Number.isFinite(similarity) ? similarity : null,
    }));
}

export function hasExplanation(note: ModelNote): boolean {
  return note.phrases.length > 0 || note.sameDay.length > 0 || note.coded.length > 0 || note.taught.length > 0 || note.shapley !== null;
}

export type Phrase = [number, number, number];

export type ModelCoding = { coder: string; note: ModelNote };

function isPhrase(value: unknown, words: number): value is Phrase {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    0 <= value[0] &&
    value[0] < value[1] &&
    value[1] <= words &&
    Number.isFinite(value[2])
  );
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
  const words: string[] = Array.isArray(parsed.words) ? parsed.words.filter((w: unknown) => typeof w === "string") : [];
  return {
    code: parsed.code,
    probabilities,
    codeSet: Array.isArray(parsed.code_set) ? parsed.code_set.filter((c: unknown) => typeof c === "string") : [],
    versus: typeof parsed.versus === "string" ? parsed.versus : null,
    words,
    phrases: Array.isArray(parsed.phrases) ? parsed.phrases.filter((p: unknown) => isPhrase(p, words.length)) : [],
    flip:
      Array.isArray(parsed.flip) && isPhrase([parsed.flip[0], parsed.flip[1], 0], words.length) && typeof parsed.flip[2] === "string"
        ? parsed.flip
        : null,
    sameDay: similarQuestions(parsed.same_day),
    coded: similarQuestions(parsed.coded),
    taught: similarQuestions(parsed.taught),
    reason: typeof parsed.reason === "string" && parsed.reason.trim() ? parsed.reason : null,
    shapley: shapleyNote(parsed.shapley),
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
  const chosen = note.probabilities.find(([code]) => code === note.code);
  if (note.codeSet.length < 2) return chosen ? `${chosen[0]} ${Math.round(chosen[1] * 100)}%` : "";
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

export type RowOrder = "agreement" | "question" | "entropy";
export type RowSort = { order: RowOrder; descending: boolean };
export const DEFAULT_SORT: RowSort = { order: "agreement", descending: false };
export const NATURAL_DIRECTION: Record<RowOrder, boolean> = { agreement: false, question: false, entropy: true };

export function orderRows(rows: CsvRow[], { order, descending }: RowSort, isAlignment: boolean): CsvRow[] {
  const number = (row: CsvRow) => Number(row.__QuestionNumber);
  const key: Record<RowOrder, (row: CsvRow) => number> = {
    question: number,
    agreement: isAlignment
      ? (row) => (alignmentStatus(row) === "Disagrees" ? 0 : 1)
      : (row) => {
          const { votes, total } = coderAgreement(row);
          return total === 0 ? 0 : votes / total;
        },
    entropy: (row) => modelEntropy(row) ?? -1,
  };
  const sign = descending ? -1 : 1;
  return [...rows].sort((a, b) => sign * (key[order](a) - key[order](b)) || number(a) - number(b));
}
