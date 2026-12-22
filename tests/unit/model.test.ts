import { describe, expect, it } from "vitest";
import { coderAgreement, hasModelCodings, modelCodings, modelEntropy, modelNoteSummary, orderRows, parseModelNote } from "../../src/components/CsvCoder/utils";

const note = JSON.stringify({
  schema: "curiosity-model/1",
  code: "2a",
  probabilities: { "3a": 0.05, "2a": 0.8, "1a": 0.15 },
  code_set: ["1a", "2a"],
  versus: "1a",
  words: ["why", "now"],
  phrases: [[0, 1, 0.4], [1, 2, -0.1], [1, 9, 1]],
  flip: [0, 1, "1a"],
});

describe("model notes", () => {
  it("reads the model's distribution in lexicographic code order", () => {
    const parsed = parseModelNote(note);
    expect(parsed?.probabilities.map(([code]) => code)).toEqual(["1a", "2a", "3a"]);
    expect(parsed?.words).toEqual(["why", "now"]);
    expect(parsed?.phrases).toEqual([[0, 1, 0.4], [1, 2, -0.1]]);
    expect(parsed?.flip).toEqual([0, 1, "1a"]);
    expect(modelNoteSummary(parsed!)).toBe("2a 80%, 1a 15%");
  });

  it("summarises a single-code note with its probability", () => {
    const parsed = parseModelNote(JSON.stringify({ ...JSON.parse(note), code_set: ["2a"] }));
    expect(modelNoteSummary(parsed!)).toBe("2a 80%");
  });

  it("reads the reason and the Shapley share of each idea, with its words in the question", () => {
    const parsed = parseModelNote(
      JSON.stringify({
        ...JSON.parse(note),
        reason: "The model chose 2a mainly because the question asks why.",
        shapley: {
          code: "2a",
          rival: "1a",
          probability: 0.8,
          lead_log_odds: 1.67,
          ideas: [
            { idea: "asks why", log_odds: 1.2, share: 0.8, words: ["why"], spans: [[0, 1], [3, 2]], without: { code: "1a", probability: 0.3, question: "now" } },
            { idea: "is short", log_odds: -0.3, share: -0.2, words: [], spans: [], without: { code: "2a" } },
            { idea: 5, log_odds: 1, share: 1 },
          ],
          minimal_set: ["asks why"],
          code_without: "1a",
        },
      }),
    );
    expect(parsed?.reason).toBe("The model chose 2a mainly because the question asks why.");
    expect(parsed?.shapley).toEqual({
      alternatives: [],
      boundary: [],
      wording: 0,
      view: "ideas",
      rival: "1a",
      lead: 1.67,
      ideas: [
        { idea: "asks why", concept: null, logOdds: 1.2, share: 0.8, spans: [[0, 1]], without: { code: "1a", probability: 0.3, question: "now", rival: null, rivalBefore: null, rivalProbability: null } },
        { idea: "is short", concept: null, logOdds: -0.3, share: -0.2, spans: [], without: null },
      ],
      minimalSet: ["asks why"],
      codeWithout: "1a",
    });
    expect(parseModelNote(note)?.shapley).toBeNull();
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
  const note = JSON.stringify({ schema: "curiosity-model/1", code: "2a", probabilities, code_set: ["2a"], words: [], phrases: [], flip: null });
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
    const order = (sort: Parameters<typeof orderRows>[1]) => orderRows(rows, sort, false).map((row) => row.Question);
    expect(order({ order: "question", descending: false })).toEqual(["q1", "q2", "q3"]);
    expect(order({ order: "question", descending: true })).toEqual(["q3", "q2", "q1"]);
    expect(order({ order: "agreement", descending: false })).toEqual(["q2", "q3", "q1"]);
    expect(order({ order: "entropy", descending: true })).toEqual(["q2", "q3", "q1"]);
    expect(order({ order: "entropy", descending: false })).toEqual(["q1", "q3", "q2"]);
    expect(modelEntropy(split)).toBeCloseTo(1);
  });
});
