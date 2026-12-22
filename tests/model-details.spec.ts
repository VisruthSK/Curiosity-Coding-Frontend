import { expect, test } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.clear());
  await page.goto("/");
});

const codes = ["1a", "1b", "1c", "1d", "1e", "1f", "2a", "2b", "2c", "2d", "2e", "2f", "2g", "2h", "2i", "3a", "3b", "3c"];

function modelNote(top: string) {
  const probabilities = Object.fromEntries(codes.map((code) => [code, code === top ? 0.62 : code === "2c" ? 0.2 : 0.18 / 16]));
  return JSON.stringify({
    schema: "curiosity-model/1",
    code: top,
    probabilities,
    code_set: [top, "2c"],
    versus: "2c",
    words: ["Why", "do", "we", "use", "the", "sample", "variance", "instead?"],
    phrases: [[3, 4, -0.2], [5, 7, 0.9]],
    flip: [5, 7, "2c"],
    same_day: [
      ["Why divide by n minus one?", "2c", "model", 0.91],
      ["What is a sampling frame?", "2a", "human", 0.62],
    ],
    coded: [["What is the standard error of a mean?", "2a", "Other course", 0.88]],
    taught: [["Why is the variance squared?", "2g", "Other course", 0.41]],
  });
}

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function fixture(rows: string[]) {
  const directory = mkdtempSync(join(tmpdir(), "curiosity-coding-"));
  const path = join(directory, "compare.csv");
  writeFileSync(path, rows.join("\n"), "utf8");
  return path;
}

async function open(page: any, path: string) {
  await page.getByLabel("First name").fill("Test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(path);
}

const header = "Class,id,Day,Date,Question,Student Coding,Reference,ReferenceNotes,ReferenceFlag,Amy,AmyNotes,AmyFlag,Model,ModelNotes,ModelFlag,Label,Notes,Flag";

test("coder notes show the model's code set, word contributions and every code's probability in code order", async ({ page }) => {
  const path = fixture([
    header.replaceAll("Amy", "Zoe"),
    `C,1,Day 1,2025-04-07,Why do we use the sample variance instead?,NA,NA,NA,NA,2b,close call,NA,2g,${csvCell(modelNote("2g"))},NA,NA,NA,NA`,
  ]);
  await open(page, path);
  await expect(page.getByText("schema")).toHaveCount(0);
  await page.getByText("Show detailed coder notes").click();
  await expect(page.getByText("2g 62%, 2c 20%")).toBeVisible();
  const notes = page.locator("details > div > div > span:first-child");
  await expect(notes).toHaveText(["Zoe", "Model"]);
  const chart = page.getByRole("img", { name: /probability for every code/ });
  await expect(chart).toBeVisible();
  const labels = await chart.locator("text").allTextContents();
  expect(labels.filter((label) => /^\d[a-i]$/.test(label))).toEqual(codes);
  await expect(page.locator("span[data-contribution]")).toHaveCount(0);
  await page.getByRole("switch", { name: "Highlight the model's key phrases" }).click();
  await expect(page.locator("span[data-contribution]")).toHaveCount(2);
  await expect(page.locator("span[data-contribution]").nth(1)).toHaveText(/^sample variance/);
  await page.screenshot({ path: process.env.MODEL_DETAILS_SCREENSHOT ?? join(tmpdir(), "model-details.png"), fullPage: true });
});

function shapleyNote() {
  return JSON.stringify({
    ...JSON.parse(modelNote("2g")),
    reason: "The model chose 2g mainly because the question asks about the sample variance.",
    shapley: {
      code: "2g",
      rival: "2c",
      probability: 0.62,
      lead_log_odds: 1.13,
      ideas: [
        {
          idea: "asks about the sample variance",
          concept: "names a statistic",
          log_odds: 0.9,
          share: 0.75,
          words: ["sample", "variance"],
          spans: [[5, 7]],
          without: { code: "2c", probability: 0.21, question: "Why do we use this instead?", rival: "2c", rival_before: 0.2, rival_probability: 0.55 },
        },
        { idea: "asks why a method is used", log_odds: 0.3, share: 0.25, words: ["Why"], spans: [[0, 1]] },
        { idea: "contrasts two methods", log_odds: -0.2, share: -0.17, words: ["instead?"], spans: [[7, 8]] },
      ],
      minimal_set: ["asks about the sample variance"],
      code_without: "2c",
      boundary: [{ code: "2c", probability: 0.54, question: "Why do we use the word variance instead?" }],
      wording: 0.4,
      alternatives: [
        {
          code: "2c",
          probability: 0.2,
          reason: "It could also be 2c (20%) because it contrasts two methods.",
          ideas: [{ idea: "contrasts two methods", log_odds: 0.5, share: 0.8, words: ["instead?"], spans: [[7, 8]] }],
        },
      ],
    },
  });
}

test("the explanation states the model's reason and shades the words of each idea by its Shapley share", async ({ page }) => {
  await open(
    page,
    fixture([header, `C,1,Day 1,2025-04-07,Why do we use the sample variance instead?,NA,NA,NA,NA,2b,note,NA,2g,${csvCell(shapleyNote())},NA,NA,NA,NA`]),
  );
  await page.getByRole("switch", { name: "Highlight the model's key phrases" }).click();
  await expect(page.getByText("The model chose 2g mainly because the question asks about the sample variance.")).toBeVisible();
  await expect(page.getByText("Ideas behind 2g")).toBeVisible();
  await expect(page.locator("[data-idea]")).toHaveCount(3);
  await expect(page.locator("span[data-shapley]")).toHaveCount(4);
  await expect(page.getByText("decisive", { exact: true })).toHaveCount(1);
  await expect(page.getByText(/Without the decisive idea, the model would code it\s+2c/)).toBeVisible();
  await expect(page.locator("[data-without]")).toHaveCount(1);
  await expect(page.locator("[data-without]")).toContainText("Without it: 2c");
  await expect(page.locator("[data-without]")).toContainText("2g 62% → 21%, 2c 20% → 55%");
  await expect(page.locator("[data-weak]")).toHaveCount(0);
  await expect(page.locator("[data-wording]")).toContainText("40% of the effect");
  await expect(page.getByText("Why do we use this instead?")).toHaveCount(0);
  await page.locator("[data-without]").click();
  await expect(page.getByText("Why do we use this instead?")).toBeVisible();
  await page.locator("[data-idea]").first().hover();
  const outlined = page.locator("span[data-shapley].outline-2");
  await expect(outlined).toHaveText([/^sample/, /^variance/]);
  await page.locator("span[data-shapley]").first().hover();
  const box = (await page.locator("dd[data-question-text]").boundingBox())!;
  const tip = (await page.locator("span[data-shapley]").first().getByRole("tooltip").boundingBox())!;
  expect(tip.x).toBeGreaterThanOrEqual(box.x);
  await page.screenshot({ path: process.env.SHAPLEY_SCREENSHOT ?? join(tmpdir(), "shapley.png"), fullPage: true });
  await expect(page.locator("[data-concept]")).toHaveText(["names a statistic"]);
  await expect(page.locator('[data-boundary="2c"]')).toContainText("2c 54%");
  await expect(page.locator('[data-boundary="2c"] mark')).toHaveText(["word"]);
  await page.locator('[data-focus="2c"]').click();
  await expect(page.getByText("Ideas behind 2c")).toBeVisible();
  await expect(page.locator("[data-idea]")).toHaveCount(1);
  await page.locator('[data-focus="2g"]').click();
  await expect(page.locator("[data-idea]")).toHaveCount(3);
  await page.getByRole("button", { name: "Words" }).click();
  await expect(page.locator("span[data-shapley]")).toHaveCount(0);
  await expect(page.locator("span[data-contribution]")).toHaveCount(2);
});

test("no model chart without a model coding", async ({ page }) => {
  const path = fixture([header.replace(",Model,ModelNotes,ModelFlag", ""), "C,1,Day 1,2025-04-07,Why?,NA,NA,NA,NA,2b,note,NA,NA,NA,NA"]);
  await open(page, path);
  await page.getByText("Show detailed coder notes").click();
  await expect(page.getByText("note", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: /probability for every code/ })).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
});

function spreadNote(top: number) {
  const rest = (1 - top) / (codes.length - 1);
  const probabilities = Object.fromEntries(codes.map((code) => [code, code === "2a" ? top : rest]));
  return JSON.stringify({ schema: "curiosity-model/1", code: "2a", probabilities, code_set: ["2a"], words: [], phrases: [], flip: null });
}

test("review can be sorted by how split the model is", async ({ page }) => {
  const row = (id: number, question: string, top: number) =>
    `C,${id},Day 1,2025-04-07,${question},NA,NA,NA,NA,2a,NA,NA,2a,${csvCell(spreadNote(top))},NA,NA,NA,NA`;
  await open(page, fixture([header, row(1, "Confident?", 0.95), row(2, "Torn?", 0.3), row(3, "Unsure?", 0.6)]));
  await page.getByRole("button", { name: "Review" }).click();
  const cards = page.locator("main button").filter({ hasText: /^Question \d/ });
  await page.getByLabel("Sort by").selectOption("question");
  await expect(cards.first()).toContainText("Confident?");
  await page.getByLabel("Sort by").selectOption("entropy");
  await expect(cards.nth(0)).toContainText("Torn?");
  await expect(cards.nth(1)).toContainText("Unsure?");
  await expect(cards.nth(2)).toContainText("Confident?");
  await page.getByRole("button", { name: "Descending" }).click();
  await expect(cards.nth(0)).toContainText("Confident?");
  await expect(page.locator("main button").filter({ hasText: /Model 2a/ })).toHaveCount(0);
});

test("the explanation lists similar questions and opens a similar one from the same day", async ({ page }) => {
  await open(
    page,
    fixture([
      header,
      `C,1,Day 1,2025-04-07,Why do we use the sample variance instead?,NA,NA,NA,NA,2b,note,NA,2g,${csvCell(modelNote("2g"))},NA,NA,NA,NA`,
      "C,2,Day 1,2025-04-07,Why divide by n minus one?,NA,NA,NA,NA,2c,note,NA,NA,NA,NA,NA,NA,NA",
    ]),
  );
  await page.getByRole("button", { name: "Review" }).click();
  await page.locator("main button").filter({ hasText: "sample variance instead?" }).click();
  await page.getByRole("switch", { name: "Highlight the model's key phrases" }).click();
  await expect(page.getByText("Similar today")).toBeVisible();
  await expect(page.getByText("What is the standard error of a mean?")).toBeVisible();
  await expect(page.getByText("Likely learned 2g from")).toBeVisible();
  await expect(page.locator('[data-similarity="0.41"] [role="tooltip"]')).toHaveText("Human code, Other course · 41% of the training pull toward 2g");
  await expect(page.locator('[data-similarity="0.88"] [role="tooltip"]')).toHaveText("Human code, Other course · similarity 0.88");
  await expect(page.getByRole("button", { name: /What is a sampling frame\?/ })).toHaveCount(0);
  await expect(page.locator('[data-similarity="0.62"] [role="tooltip"]')).toHaveText("Human code · similarity 0.62");
  await expect(page.locator('[data-similarity="0.91"] [role="tooltip"]')).toHaveText("Model's code · similarity 0.91");
  await page.getByRole("button", { name: /Why divide by n minus one\?/ }).click();
  await expect(page.locator("dd").filter({ hasText: "Why divide by n minus one?" }).first()).toBeVisible();
  await expect(page.getByText("sample variance instead?")).toHaveCount(0);
});

async function characterPositions(page: any) {
  return page.locator("dd").filter({ hasText: "sample" }).first().evaluate((dd: HTMLElement) => {
    const box = dd.getBoundingClientRect();
    const walker = document.createTreeWalker(dd, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const extra = node.parentElement?.closest('[role="tooltip"], [aria-hidden="true"], .grid');
        return extra && dd.contains(extra) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    const positions: number[][] = [];
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (let index = 0; index < text.length; index++) {
        if (/\s/.test(text[index])) continue;
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        const rect = range.getBoundingClientRect();
        positions.push([rect.left - box.left, rect.top - box.top]);
      }
    }
    return positions;
  });
}

test("highlighting key phrases keeps every character of the question where it was", async ({ page }) => {
  const question = "Why do  we use the sample variance   instead?";
  await open(
    page,
    fixture([header, `C,1,Day 1,2025-04-07,${question},NA,NA,NA,NA,2b,note,NA,2g,${csvCell(modelNote("2g"))},NA,NA,NA,NA`]),
  );
  const plain = await characterPositions(page);
  await page.getByRole("switch", { name: "Highlight the model's key phrases" }).click();
  await expect(page.locator("[data-contribution]").first()).toBeVisible();
  const shaded = await characterPositions(page);
  expect(plain).toHaveLength(question.replace(/\s/g, "").length);
  const shifts = plain.flatMap(([left, top]: number[], index: number) => [Math.abs(left - shaded[index][0]), Math.abs(top - shaded[index][1])]);
  expect(Math.max(...shifts)).toBeLessThan(0.5);
});

test("a file with a Model coder shows the model's notes as an explanation whatever it is called", async ({ page }) => {
  const directory = mkdtempSync(join(tmpdir(), "curiosity-coding-"));
  const path = join(directory, "example.csv");
  writeFileSync(
    path,
    [header, `C,1,Day 1,2025-04-07,Why do we use the sample variance instead?,NA,NA,NA,NA,2b,note,NA,2g,${csvCell(shapleyNote())},NA,NA,NA,NA`].join("\n"),
    "utf8",
  );
  await open(page, path);
  await expect(page.getByText('"schema"')).toHaveCount(0);
  await page.getByRole("switch", { name: "Highlight the model's key phrases" }).click();
  await expect(page.getByText("The model chose 2g mainly because the question asks about the sample variance.")).toBeVisible();
});

test("the explanation opens in the words view when the words move the decision more than any idea", async ({ page }) => {
  const note = JSON.parse(shapleyNote());
  note.shapley.view = "words";
  await open(page, fixture([header, `C,1,Day 1,2025-04-07,Why do we use the sample variance instead?,NA,NA,NA,NA,2b,note,NA,2g,${csvCell(JSON.stringify(note))},NA,NA,NA,NA`]));
  await page.getByRole("switch", { name: "Highlight the model's key phrases" }).click();
  await expect(page.getByRole("button", { name: "Words" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("span[data-contribution]")).toHaveCount(2);
});
