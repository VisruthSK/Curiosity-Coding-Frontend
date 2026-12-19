import { describe, expect, it } from "vitest";
import { coderAgreement, hasModelCodings, modelCodings, modelEntropy, modelNoteSummary, orderRows, parseModelNote } from "../../src/components/CsvCoder/utils";

const note = JSON.stringify({
  schema: "curiosity-model/1",
  code: "2a",
  probabilities: { "3a": 0.05, "2a": 0.8, "1a": 0.15 },
  code_set: ["1a", "2a"],
  words: [["why", 0.4], ["now", -0.1]],
});

describe("model notes", () => {
  it("reads the model's distribution in lexicographic code order", () => {
    const parsed = parseModelNote(note);
    expect(parsed?.probabilities.map(([code]) => code)).toEqual(["1a", "2a", "3a"]);
    expect(parsed?.words).toEqual([["why", 0.4], ["now", -0.1]]);
    expect(modelNoteSummary(parsed!)).toBe("2a 80%, 1a 15%");
  });

  it("leaves ordinary notes alone", () => {
    expect(parseModelNote("unsure between 2a and 2c")).toBeNull();
    expect(parseModelNote('{"code": "2a"}')).toBeNull();
    expect(parseModelNote("{not json")).toBeNull();
  });

  it("finds model codings only in coder columns whose notes carry the schema", () => {
    const row = { Question: "why now", Reference: "2a", Model: "2a", ModelNotes: note, Ana: "2c", AnaNotes: "close call" };
    expect(modelCodings(row).map((coding) => coding.coder)).toEqual(["Model"]);
    expect(hasModelCodings([{ Question: "q", Ana: "2c", AnaNotes: "x" }])).toBe(false);
    expect(hasModelCodings([row])).toBe(true);
  });
});

function modelRow(number: number, probabilities: Record<string, number>, coders: Record<string, string>) {
  const note = JSON.stringify({ schema: "curiosity-model/1", code: "2a", probabilities, code_set: ["2a"], words: [] });
  return { __QuestionNumber: String(number), Question: `q${number}`, ...coders, Model: "2a", ModelNotes: note };
}

describe("review order", () => {
  const sure = modelRow(1, { "2a": 0.98, "2c": 0.02 }, { Ana: "2a", Ben: "2a" });
  const split = modelRow(2, { "2a": 0.5, "2c": 0.5 }, { Ana: "2c", Ben: "2a" });
  const middling = modelRow(3, { "2a": 0.8, "2c": 0.2 }, { Ana: "2a", Ben: "2c" });

  it("counts the model's coding as a vote", () => {
    expect(coderAgreement(sure)).toEqual({ votes: 3, total: 3 });
    expect(coderAgreement(split)).toEqual({ votes: 2, total: 3 });
  });

  it("orders by disagreement, question number or how split the model is", () => {
    const rows = [sure, split, middling];
    expect(orderRows(rows, "question", false).map((row) => row.Question)).toEqual(["q1", "q2", "q3"]);
    expect(orderRows(rows, "disagreement", false).map((row) => row.Question)).toEqual(["q2", "q3", "q1"]);
    expect(orderRows(rows, "entropy", false).map((row) => row.Question)).toEqual(["q2", "q3", "q1"]);
    expect(modelEntropy(split)).toBeCloseTo(1);
  });
});
