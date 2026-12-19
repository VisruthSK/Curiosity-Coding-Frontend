import { describe, expect, it } from "vitest";
import { hasModelCodings, modelCodings, modelNoteSummary, parseModelNote } from "../../src/components/CsvCoder/utils";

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
    expect(modelNoteSummary(parsed!)).toBe("2a 80%");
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
