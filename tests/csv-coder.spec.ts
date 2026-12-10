import { expect, test } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const rubricUrl = "https://www.dropbox.com/scl/fi/hk484lt52g8u4j87q8wcg/RubricApril2026.xlsx";
const instructorDiaryUrl =
  "https://docs.google.com/spreadsheets/d/1OfLVEqSGIwWYakWB9QCMS1p0nSKU-8QfsL0Gb_YuN38/edit?usp=sharing";

test.use({ serviceWorkers: "block" });

const codingHeader = ["Class", "id", "Day", "Date", "Question", "Student Coding", "Label", "Notes", "Flag"];

function createCsvFile(name: string, rows: string[]) {
  const directory = mkdtempSync(join(tmpdir(), "curiosity-coding-"));
  const filePath = join(directory, name);

  writeFileSync(
    filePath,
    [codingHeader.join(","), ...rows.map((row) => `Example,1,Day 1,${row},NA`)].join("\n"),
    "utf8",
  );
  return filePath;
}

function createCsvFixture(name: string, csv: string) {
  const directory = mkdtempSync(join(tmpdir(), "curiosity-coding-"));
  const filePath = join(directory, name);

  writeFileSync(filePath, csv, "utf8");
  return filePath;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Tests that need localStorage to survive a page.reload() set
    // __test_preserve_ls in sessionStorage before reloading.
    // sessionStorage persists through reload but is fresh for every new
    // browser context, so this cannot leak between tests.
    if (!window.sessionStorage.getItem("__test_preserve_ls")) {
      window.localStorage.clear();
    }
    Object.defineProperty(Math, "random", {
      configurable: true,
      value: () => 0.99,
    });
  });
  await page.goto("/");
});

test("lays out question details and shows only available reference and flag data", async ({ page }) => {
  const csvPath = createCsvFixture("compare.csv", [
    "Class,id,Day,Date,Question,Student Coding,Reference,ReferenceNotes,ReferenceFlag,Vote,Votes,TotalVotes,Amy,AmyNotes,AmyFlag,Ben,BenNotes,BenFlag,Label,Notes,Flag",
    'Chance 2025 Spring STAT 217,1,Day 1,2025-04-07,Why?,"First\\, second",NA,NA,NA,2b,1,4,2b,A long note that should be visible without truncation,NA,2b,NA,NA,NA,NA,NA',
    "Chance 2025 Spring STAT 217,2,Day 2,2025-04-08,How?,NA,2b,Useful reference,TRUE,2b,2,2,2b,Another note,TRUE,2b,NA,NA,NA,NA,NA",
  ].join("\n"));
  await page.getByLabel("First name").fill("Test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  const metadata = page.locator("dt").filter({ hasText: /^(Class|Day|Date)$/ });
  await expect(metadata).toHaveCount(3);
  const positions = await metadata.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
  expect(new Set(positions).size).toBe(1);
  const studentCoding = page.locator("dt").filter({ hasText: /^Student Coding$/ }).locator("..");
  await expect(studentCoding).toContainText("First, second");
  expect(await studentCoding.evaluate(element => element.getBoundingClientRect().width)).toBeCloseTo(
    await studentCoding.locator("..").evaluate(element => element.getBoundingClientRect().width), 0,
  );
  await expect(page.locator("dt").filter({ hasText: /^Votes$/ })).toHaveCount(0);
  await expect(page.locator("dt").filter({ hasText: /^Reference/ })).toHaveCount(0);
  await page.getByText("Show detailed coder notes").click();
  const coderRows = page.locator("details").first().locator(":scope > div > div");
  const codePositions = await coderRows.evaluateAll(rows => rows.map(row => row.children[1].getBoundingClientRect().left));
  expect(new Set(codePositions).size).toBe(1);
  await expect(coderRows.first().locator("span").first()).not.toContainText(":");
  await expect(page.getByText("A long note that should be visible without truncation")).toBeVisible();
  await expect(page.getByText("⚑ Flagged")).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("dt").filter({ hasText: /^Reference$/ })).toBeVisible();
  if (!(await page.locator("details").first().evaluate(element => element.hasAttribute("open")))) {
    await page.getByText("Show detailed coder notes").click();
  }
  await expect(page.getByText("⚑ Flagged")).toBeVisible();
});

test("browser mode does not show desktop window controls", async ({ page }) => {
  await expect(page.locator("[data-desktop-topbar]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Minimize" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Maximize" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close" })).toHaveCount(0);
});

test("review filters preserve question identity and show previews", async ({ page }) => {
  const csvPath = createCsvFixture("compare.csv", [
    "Class,id,Day,Date,Question,Student Coding,Amy,AmyFlag,Ben,BenFlag,Cat,Label,Notes,Flag",
    "Example,1,Day 1,2025-01-01,First question?,NA,2a,NA,2a,NA,2d,NA,NA,NA",
    "Example,2,Day 1,2025-01-01,Second question?,NA,2a,TRUE,2d,NA,2b,NA,NA,NA",
    "Example,3,Day 1,2025-01-01,Third question?,NA,2a,NA,2a,NA,2a,2a,NA,NA",
  ].join("\n"));
  await page.getByLabel("First name").fill("Test");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await expect(page.getByRole("button", { name: "Start over" })).toBeVisible();
  const startOverHeight = await page.getByRole("button", { name: "Start over" }).evaluate(element => element.getBoundingClientRect().height);
  const settingsHeight = await page.getByRole("button", { name: "Settings" }).evaluate(element => element.getBoundingClientRect().height);
  expect(settingsHeight).toBe(startOverHeight);
  await page.getByRole("button", { name: /Review/ }).click();
  await expect(page.getByRole("button", { name: /Question 2.*Second question/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Question 2.*Second question/ })).toHaveClass(/bg-amber-200/);
  await expect(page.getByRole("button", { name: /Question 2.*Second question/ }).getByText("1/3", { exact: true })).toHaveClass(/text-red-700/);
  await expect(page.getByRole("button", { name: /Question 1.*First question/ }).getByText("2/3", { exact: true })).not.toHaveClass(/text-red-700/);
  const noCoding = page.getByRole("button", { name: /Question 1.*First question/ }).getByText("No coding", { exact: true });
  const coding = page.getByRole("button", { name: /Question 3.*Third question/ }).getByText("Coding", { exact: true });
  expect((await noCoding.boundingBox())?.height).toBe((await coding.boundingBox())?.height);
  await page.getByRole("button", { name: "Disagreement" }).click();
  await expect(page.getByRole("button", { name: /Question 2.*Second question/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Question 1/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Flagged", exact: true }).click();
  await expect(page.getByRole("button", { name: /Question 2.*Second question/ })).toBeVisible();
  await page.getByRole("button", { name: "Uncoded" }).click();
  await expect(page.getByRole("button", { name: /Question 3/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Question 2.*Second question/ }).click();
  await expect(page.getByText("Second question?", { exact: true })).toBeVisible();
});

test("rejects a CSV that lacks the schema columns", async ({ page }) => {
  const csvPath = createCsvFixture(
    "old coding.csv",
    ["Date,Question,Student Coding,Label,Notes", "2026-05-01,Old question?,Old coding,NA,NA"].join("\n"),
  );

  await page.getByLabel("First name").fill("amy");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByText("CSV is missing required columns: Class, id, Day, Flag.")).toBeVisible();
});

test("loads a CSV dropped onto the select file screen", async ({ page }) => {
  const csv = [
    codingHeader.join(","),
    "Example,1,Day 1,2026-05-01,Synthetic dropped question?,Synthetic dropped coding,NA,NA,NA",
  ].join("\n");

  await page.getByLabel("First name").fill("amy");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByText("Select CSV file").dispatchEvent("drop", {
    dataTransfer: await page.evaluateHandle((csvText) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([csvText], "dropped.csv", { type: "text/csv" }));
      return dataTransfer;
    }, csv),
  });

  await expect(page.getByRole("heading", { name: "dropped.csv" })).toBeVisible();
  await expect(page.getByText("Synthetic dropped question?")).toBeVisible();
});

test("codes rows, reviews completion, and exports with title-cased name", async ({
  page,
}) => {
  const csvPath = createCsvFile("sample survey.csv", [
    '2026-01-12,"How do I use R for this?",Clarification,NA,NA',
    '2026-01-13,"Can this apply to my major?",Application,NA,NA',
  ]);

  await page.getByLabel("First name").fill("  amy  ");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Coder: Amy" })).toBeVisible();

  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await expect(page.getByRole("heading", { name: "sample survey.csv" })).toBeVisible();
  await expect(page.getByText("Codings", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Amy" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("First name").fill("  ana  ");
  await page.getByRole("button", { name: "Save" }).click();
  const namePill = page.getByRole("button", { name: "Ana" });
  await expect(namePill).toBeVisible();
  await expect(namePill).toHaveCSS("font-size", "12px");
  await expect(namePill).toHaveCSS("height", "20px");

  await expect(page.getByRole("link", { name: "Rubric" })).toHaveAttribute("href", rubricUrl);
  await expect(page.getByRole("link", { name: "Instructor diary" })).toHaveAttribute(
    "href",
    instructorDiaryUrl,
  );
  await expect(page.getByText("Output:")).toHaveCount(0);

  await page.getByRole("button", { name: "Flag question" }).click();
  await expect(page.getByRole("button", { name: "Flagged" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("2b").check();
  await page.getByLabel("Notes").fill("Check later");
  await page.getByRole("button", { name: "Next" }).click();

  await page.getByLabel("2e").check();
  await page.getByRole("button", { name: "Next" }).click();

  const firstQuestion = page.getByRole("button", { name: /Question 1/ });
  const secondQuestion = page.getByRole("button", { name: /Question 2/ });

  await expect(firstQuestion).toBeVisible();
  await expect(firstQuestion).toHaveClass(/bg-amber-200/);
  await expect(firstQuestion).toContainText("Coding");
  await expect(firstQuestion).toContainText("Note");
  await expect(firstQuestion.getByText("Flagged")).toHaveCount(0);
  await expect(page.getByText("No flag")).toHaveCount(0);
  await expect(secondQuestion).toContainText("Coding");
  await expect(secondQuestion).toContainText("No note");
  await expect(page.getByText("Output:")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Previous" })).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const exported = await download;
  const exportedPath = await exported.path();

  expect(exported.suggestedFilename()).toBe("sample survey Ana.csv");
  if (!exportedPath) {
    throw new Error("Expected exported CSV file path.");
  }

  expect(readFileSync(exportedPath, "utf8")).toBe(
    [
      codingHeader.join(","),
      "Example,1,Day 1,2026-01-12,How do I use R for this?,Clarification,2b,Check later,TRUE",
      "Example,1,Day 1,2026-01-13,Can this apply to my major?,Application,2e,NA,NA",
    ].join("\n"),
  );
});

test("does not show compare coder details for non-compare files with date columns", async ({ page }) => {
  const normalCsvPath = createCsvFixture(
    "ordinary coding.csv",
    [
      codingHeader.join(","),
      "Example,row-1,Day 1,2026-04-01,Synthetic ordinary question?,Synthetic student coding,NA,NA,NA",
    ].join("\n"),
  );

  await page.getByLabel("First name").fill("amy");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("Select CSV file").setInputFiles(normalCsvPath);
  await expect(page.getByRole("heading", { name: "ordinary coding.csv" })).toBeVisible();
  await expect(page.getByText("Codings", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Show detailed coder notes")).toHaveCount(0);
  await expect(page.getByText("Date:")).toHaveCount(0);
  await expect(page.getByText("2026-04-01(1)")).toHaveCount(0);

  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await expect(page.getByText(/^Agreement:/)).toHaveCount(0);
});

test("keeps compare file fields visible for compare files", async ({ page }) => {
  const compareCsvPath = createCsvFixture(
    "ordinary compare.csv",
    [
      "Class,id,Day,Date,Question,Student Coding,Reference,ReferenceNotes,Vote,Votes,TotalVotes",
      "Example,1,Day 1,2026-01-01,Synthetic compare question?,Synthetic compare coding,2a,NA,NA,NA,NA",
    ].join("\n"),
  );

  await page.getByLabel("First name").fill("amy");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("Select CSV file").setInputFiles(compareCsvPath);
  await expect(page.getByRole("heading", { name: "ordinary compare.csv" })).toBeVisible();
  await expect(page.getByText("Synthetic compare question?")).toBeVisible();
  await expect(page.getByText("Reference", { exact: true })).toBeVisible();
});

test("shows compare coder summary for compare files with coder columns", async ({ page }) => {
  const compareCsvPath = createCsvFixture(
    "section compare.csv",
    [
      "Class,id,Day,Date,Question,Student Coding,Reference,ReferenceNotes,Ari,AriNotes,Bea,BeaNotes",
      "Example,1,Day 1,2026-01-01,Compare this?,Original,2b,Reference note,2b,Ari note,2e,Bea note",
    ].join("\n"),
  );

  await page.getByLabel("First name").fill("amy");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("Select CSV file").setInputFiles(compareCsvPath);

  await expect(page.getByText("Compare this?")).toBeVisible();
  await expect(page.getByText("Codings")).toBeVisible();
  await expect(page.getByText("Show detailed coder notes")).toBeVisible();
  const codingsBlock = page.getByText("Codings").locator("xpath=..");
  await expect(codingsBlock.getByText("2b").first()).toBeVisible();
  await expect(codingsBlock.getByText("2e").first()).toBeVisible();

  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await expect(page.getByText("1/2", { exact: true })).toBeVisible();
});

test("preserves CSV shape and escaped values on export", async ({ page }) => {
  const fields = [...codingHeader, "Context", "Follow Up"];
  const weirdNote = "Line one, with comma\nLine two with \"quotes\"";
  const csvPath = createCsvFixture(
    "weird survey.csv",
    [
      fields.join(","),
      'Example,abc-123,Day 1,2026-02-01,"Comma, quote ""here"", and\nnew line","Student, original",,,,Section A,"keep ""as,is"""',
      "Example,def-456,Day 1,2026-02-02,Already coded?,Original,1a;2b,Existing note,,Section B,unchanged",
      "Example,ghi-789,Day 1,2026-02-03,Left blank on purpose,,,,,Section C,",
    ].join("\n"),
  );

  await page.getByLabel("First name").fill("zoe");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  // Assert ID values are NOT printed/rendered in the UI
  await expect(page.getByText("abc-123")).toHaveCount(0);
  await expect(page.getByText("def-456")).toHaveCount(0);
  await expect(page.getByText("ghi-789")).toHaveCount(0);

  await page.getByLabel("2b").check();
  await page.getByLabel("2e").check();
  await page.getByLabel("Notes").fill(weirdNote);
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByLabel("1a")).toBeChecked();
  await expect(page.getByLabel("2b")).toBeChecked();
  await expect(page.getByLabel("Notes")).toHaveValue("Existing note");
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByLabel("Notes")).toHaveValue("");
  await page.getByRole("button", { name: "Next" }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const exported = await download;
  const exportedPath = await exported.path();

  expect(exported.suggestedFilename()).toBe("weird survey Zoe.csv");
  if (!exportedPath) {
    throw new Error("Expected exported CSV file path.");
  }

  expect(readFileSync(exportedPath, "utf8")).toBe(
    [
      fields.join(","),
      `Example,abc-123,Day 1,2026-02-01,"Comma, quote ""here"", and\nnew line","Student, original",2b;2e,"${weirdNote.replaceAll('"', '""')}",NA,Section A,"keep ""as,is"""`,
      "Example,def-456,Day 1,2026-02-02,Already coded?,Original,1a;2b,Existing note,NA,Section B,unchanged",
      "Example,ghi-789,Day 1,2026-02-03,Left blank on purpose,,NA,NA,NA,Section C,",
    ].join("\n"),
  );
});

test("flushes the latest coding state when the page is hidden", async ({ page }) => {
  const csvPath = createCsvFile("autosave survey.csv", [
    '2026-07-01,"Will this survive a quick close?",Autosave check,NA,NA',
  ]);

  await page.getByLabel("First name").fill("maya");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await page.getByLabel("2b").check();
  await page.getByLabel("Notes").fill("Close-safe note");

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  const savedSession = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem("curiosity-coding-tool:v1") ?? "null"),
  );

  expect(savedSession.rows[0].Label).toBe("2b");
  expect(savedSession.rows[0].Notes).toBe("Close-safe note");
});

test("randomizes loaded rows and keeps no-question coding last", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Math, "random", {
      configurable: true,
      value: () => 0,
    });
  });
  await page.goto("/");

  const csvPath = createCsvFile("random check.csv", [
    '2026-03-01,"First question?",First,NA,NA',
    '2026-03-02,"Second question?",Second,NA,NA',
  ]);

  await page.getByLabel("First name").fill("ivy");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByText("Second question?")).toBeVisible();
  await expect(page.getByText("First question?")).toHaveCount(0);

  await expect(page.locator("fieldset legend")).toHaveText([
    "Not statistical content",
    "Statistical or technology content",
    "Example context",
    "No question",
  ]);
});

test("question numbers follow the input through shuffling, reload, and export", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Math, "random", { configurable: true, value: () => 0 });
  });
  await page.goto("/");
  const csvPath = createCsvFile("numbering.csv", [
    '2026-03-01,"First question?",First,NA,NA',
    '2026-03-02,"Second question?",Second,NA,NA',
    '2026-03-03,"Third question?",Third,NA,NA',
  ]);
  await page.getByLabel("First name").fill("Ivy");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await expect(page.getByText("Second question?")).toBeVisible();
  await expect(page.getByText("Question 2", { exact: true })).toBeVisible();
  await page.evaluate(() => window.sessionStorage.setItem("__test_preserve_ls", "1"));
  await page.waitForFunction(() => window.localStorage.getItem("curiosity-coding-tool:v1")?.includes("__QuestionNumber"));
  await page.reload();
  await expect(page.getByText("Second question?")).toBeVisible();
  await expect(page.getByText("Question 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("button", { name: /Question 1.*First question/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Question 2.*Second question/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Question 3.*Third question/ })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const path = await (await download).path();
  expect(path).toBeTruthy();
  const exported = readFileSync(path!, "utf8");
  expect(exported.indexOf("First question?")).toBeLessThan(exported.indexOf("Second question?"));
  expect(exported.indexOf("Second question?")).toBeLessThan(exported.indexOf("Third question?"));
  await page.getByRole("button", { name: "Start next CSV" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(path!);
  await expect(page.getByText("Second question?")).toBeVisible();
  await expect(page.getByText("Question 2", { exact: true })).toBeVisible();
});

test("question numbers survive three exports in independent browser contexts", async ({ browser }) => {
  let csv = [
    codingHeader.join(","),
    "Example,101,Day 1,2026-03-01,First question?,First,NA,NA,NA",
    "Example,205,Day 1,2026-03-02,Second question?,Second,NA,NA,NA",
    "Example,309,Day 1,2026-03-03,Third question?,Third,NA,NA,NA",
  ].join("\n");
  for (const [round, random] of [0, 0.99, 0.4].entries()) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    await page.addInitScript(value => {
      Object.defineProperty(Math, "random", { configurable: true, value: () => value });
    }, random);
    await page.goto("/");
    await page.getByLabel("First name").fill("Ivy");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Select CSV file").setInputFiles(createCsvFixture(`round-${round}.csv`, csv));
    await page.getByRole("button", { name: "Review" }).click();
    for (const [number, question] of [[1, "First"], [2, "Second"], [3, "Third"]] as const) {
      await expect(page.getByRole("button", { name: new RegExp(`Question ${number}.*${question} question`) })).toBeVisible();
    }
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const path = await (await download).path();
    expect(path).toBeTruthy();
    csv = readFileSync(path!, "utf8");
    expect(csv.indexOf("First question?")).toBeLessThan(csv.indexOf("Second question?"));
    expect(csv.indexOf("Second question?")).toBeLessThan(csv.indexOf("Third question?"));
    await context.close();
  }
});

test("mobile coding layout keeps controls visible without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const csvPath = createCsvFile("mobile check.csv", [
    '2026-04-01,"How should this look on a narrow phone screen with a longer question?",Mobile coding,NA,NA',
  ]);

  await page.getByLabel("First name").fill("mia");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByRole("button", { name: "Mia" })).toHaveCSS("height", "20px");
  await expect(page.getByRole("link", { name: "Rubric" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Instructor diary" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Flag question" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toBeVisible();

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
});

test("renames coder and uses in-app start-over dialog", async ({ page }) => {
  const csvPath = createCsvFile("rename check.csv", [
    '2026-01-12,"Question one?",Clarification,NA,NA',
  ]);

  await page.getByLabel("First name").fill("maya");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("button", { name: "Coder: Maya" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("First name").fill("  sam  ");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Coder: Sam" })).toBeVisible();

  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("dialog")).toContainText("current CSV progress");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "rename check.csv" })).toBeVisible();

  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Start over" }).last().click();
  await expect(page.getByText("Choose CSV")).toBeVisible();
  await expect(page.getByRole("button", { name: "Coder: Sam" })).toBeVisible();
});

test("Ctrl+Enter and Shift+Tab keybinds navigate questions", async ({ page }) => {
  const csvPath = createCsvFile("keybinds.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
    '2026-01-14,"Third question?",Third,NA,NA',
  ]);

  await page.getByLabel("First name").fill("kim");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  // With random=0.99, order stays [First, Second, Third]; starts on First
  await expect(page.getByText("First question?")).toBeVisible();

  // Press Ctrl+Enter to go to next question
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Second question?")).toBeVisible();

  // Press Ctrl+Enter again
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Third question?")).toBeVisible();

  // Press Ctrl+Enter at the last question — should go to overview
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();

  // Press Shift+Tab from overview — should go back to last question
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByText("Third question?")).toBeVisible();

  // Press Shift+Tab to go to previous question
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByText("Second question?")).toBeVisible();

  // Press Shift+Tab again
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByText("First question?")).toBeVisible();

  // Press Shift+Tab at the first question — should stay
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByText("First question?")).toBeVisible();
});

test("textarea takes priority over keybinds — newlines and no navigation", async ({ page }) => {
  const csvPath = createCsvFile("keybinds-notes.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);

  await page.getByLabel("First name").fill("lee");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByText("First question?")).toBeVisible();

  // Focus the notes textarea and press Shift+Enter — should insert newline, NOT navigate
  await page.getByLabel("Notes").click();
  await page.keyboard.press("Shift+Enter");
  // Verify we're still on the first question (no navigation)
  await expect(page.getByText("First question?")).toBeVisible();
  // Verify newline was inserted in the textarea
  const notesValue = await page.getByLabel("Notes").inputValue();
  expect(notesValue).toContain("\n");

  // Press Ctrl+Enter while in textarea — should NOT navigate (textarea takes priority)
  await page.getByLabel("Notes").click();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("First question?")).toBeVisible();

  // Click outside textarea, then Ctrl+Enter should navigate
  await page.getByText("First question?").click();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Second question?")).toBeVisible();
});

test("keybind settings popover rebinds shortcuts", async ({ page }) => {
  // Use desktop viewport so the keybinds button is visible
  await page.setViewportSize({ width: 1280, height: 800 });

  const csvPath = createCsvFile("rebind.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);

  await page.getByLabel("First name").fill("dev");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByText("First question?")).toBeVisible();

  // Open keybind settings
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByText("Keyboard shortcuts")).toBeVisible();
  const initialTheme = await page.locator("html").getAttribute("data-theme");
  await page.getByRole("button", { name: "Switch light / dark" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", initialTheme!);

  // Rebind "Next" to Ctrl+ArrowDown — click the Next keybind button, then press the combo
  await page.getByRole("button", { name: "Rebind Next shortcut" }).click();
  await expect(page.getByText("Press keys…")).toBeVisible();
  await page.keyboard.press("Control+ArrowDown");

  // Should show the new binding
  await expect(page.getByRole("button", { name: "Rebind Next shortcut" })).toHaveText("Ctrl+↓");

  // The outside-click handler activates after the desktop webview delay.
  await page.waitForTimeout(150);
  await page.getByText("First question?").click();
  await expect(page.getByText("Keyboard shortcuts")).toHaveCount(0);

  // Default Ctrl+Enter should no longer navigate
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("First question?")).toBeVisible();

  // New Ctrl+ArrowDown should navigate to next
  await page.keyboard.press("Control+ArrowDown");
  await expect(page.getByText("Second question?")).toBeVisible();

  // Open popover again and reset to defaults
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByText("Keyboard shortcuts")).toBeVisible();
  await page.getByText("Reset to defaults").click();
  await expect(page.getByRole("button", { name: "Rebind Next shortcut" })).toHaveText("Ctrl+Enter");

  // Wait for the outside-click handler to activate.
  await page.waitForTimeout(150);
  await page.getByText("Second question?").click();

  // Ctrl+Enter should work again after reset
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
});

test("Shift+R toggles review overview", async ({ page }) => {
  const csvPath = createCsvFile("review-keybind.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);

  await page.getByLabel("First name").fill("rio");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByText("First question?")).toBeVisible();

  // Press Shift+R to enter overview
  await page.keyboard.press("Shift+R");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();

  // Press Shift+R again to return to coding
  await page.keyboard.press("Shift+R");
  await expect(page.getByText("First question?")).toBeVisible();
});

test("keybind settings button remains available on touch devices", async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();

  await page.addInitScript(() => {
    window.localStorage.clear();
    Object.defineProperty(Math, "random", {
      configurable: true,
      value: () => 0.99,
    });
  });
  await page.goto("/");

  const csvPath = createCsvFile("mobile-keybinds.csv", [
    '2026-01-12,"Only question?",Solo,NA,NA',
  ]);

  await page.getByLabel("First name").fill("mia");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();

  await context.close();
});

test("Shift+F toggles flag on current question", async ({ page }) => {
  const csvPath = createCsvFile("flag-keybind.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);

  await page.getByLabel("First name").fill("sam");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);

  await expect(page.getByText("First question?")).toBeVisible();

  // Press Shift+F to flag
  await page.keyboard.press("Shift+F");
  await expect(page.getByRole("button", { name: "Flagged" })).toBeVisible();

  // Press Shift+F again to unflag
  await page.keyboard.press("Shift+F");
  await expect(page.getByRole("button", { name: "Flag question" })).toBeVisible();
});

test("warns before replacing an active unexported CSV", async ({ page }) => {
  const firstCsv = createCsvFile("first.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);
  const secondCsv = createCsvFile("second.csv", [
    '2026-02-01,"Replacement question?",Third,NA,NA',
  ]);

  await page.getByLabel("First name").fill("ada");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(firstCsv);

  await expect(page.getByText("First question?")).toBeVisible();

  // Code a row to create unexported work
  await page.getByRole("checkbox", { name: /2b/ }).click();
  await page.getByLabel("Notes").fill("important observation");

  // Try to load a second CSV — should show the replace confirmation dialog
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByRole("dialog")).toContainText("coded work that has not been exported");
  await expect(page.getByRole("button", { name: "Replace" })).toBeVisible();

  // Cancel — should stay on the first CSV
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("First question?")).toBeVisible();

  // Try again and confirm replacement
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByRole("dialog")).toContainText("coded work that has not been exported");
  await page.getByRole("button", { name: "Replace" }).click();
  await expect(page.getByText("Replacement question?")).toBeVisible();
});

test("does not warn when replacing after export", async ({ page }) => {
  const firstCsv = createCsvFile("first-exported.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);
  const secondCsv = createCsvFile("second-after-export.csv", [
    '2026-02-01,"Replacement question?",Third,NA,NA',
  ]);

  await page.getByLabel("First name").fill("grace");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(firstCsv);

  await expect(page.getByText("First question?")).toBeVisible();

  // Code a row
  await page.getByRole("checkbox", { name: /2b/ }).click();

  // Go to overview and export
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Export CSV" }).click();

  // Wait for export to complete — the download triggers in browser mode
  await page.waitForTimeout(500);

  // Now load a second CSV — should NOT show the replace dialog
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByText("Replacement question?")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("warns when replacing if user edits label after export", async ({ page }) => {
  const firstCsv = createCsvFile("first-exported-edit-label.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);
  const secondCsv = createCsvFile("second-after-export-label.csv", [
    '2026-02-01,"Replacement question?",Third,NA,NA',
  ]);

  await page.getByLabel("First name").fill("grace");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(firstCsv);

  await expect(page.getByText("First question?")).toBeVisible();

  // Code a row
  await page.getByRole("checkbox", { name: /2b/ }).click();

  // Go to overview and export
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Export CSV" }).click();
  await page.waitForTimeout(500);

  // Now click on Question 1 in Overview to edit it again
  await page.getByRole("button", { name: "Question 1" }).click();
  await expect(page.getByText("First question?")).toBeVisible();

  // Edit label (check 2e as well)
  await page.getByRole("checkbox", { name: /2e/ }).check();

  // Now try to load a second CSV — should show the replace dialog since we have unexported edits!
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByRole("dialog")).toContainText("coded work that has not been exported");
});

test("warns when replacing if user edits notes after export", async ({ page }) => {
  const firstCsv = createCsvFile("first-exported-edit-notes.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);
  const secondCsv = createCsvFile("second-after-export-notes.csv", [
    '2026-02-01,"Replacement question?",Third,NA,NA',
  ]);

  await page.getByLabel("First name").fill("grace");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(firstCsv);

  await expect(page.getByText("First question?")).toBeVisible();

  // Code a row
  await page.getByRole("checkbox", { name: /2b/ }).click();

  // Go to overview and export
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Export CSV" }).click();
  await page.waitForTimeout(500);

  // Go back and edit notes
  await page.getByRole("button", { name: "Question 1" }).click();
  await expect(page.getByText("First question?")).toBeVisible();
  await page.getByLabel("Notes").fill("Additional note after export");

  // Try to load a second CSV — should show the replace dialog
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByRole("dialog")).toContainText("coded work that has not been exported");
});

test("warns when replacing if user toggles flag after export", async ({ page }) => {
  const firstCsv = createCsvFile("first-exported-toggle-flag.csv", [
    '2026-01-12,"First question?",First,NA,NA',
    '2026-01-13,"Second question?",Second,NA,NA',
  ]);
  const secondCsv = createCsvFile("second-after-export-flag.csv", [
    '2026-02-01,"Replacement question?",Third,NA,NA',
  ]);

  await page.getByLabel("First name").fill("grace");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(firstCsv);

  await expect(page.getByText("First question?")).toBeVisible();

  // Code a row
  await page.getByRole("checkbox", { name: /2b/ }).click();

  // Go to overview and export
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Export CSV" }).click();
  await page.waitForTimeout(500);

  // Go back and toggle flag
  await page.getByRole("button", { name: "Question 1" }).click();
  await expect(page.getByText("First question?")).toBeVisible();
  await page.getByRole("button", { name: "Flag question" }).click();

  // Try to load a second CSV — should show the replace dialog
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByRole("dialog")).toContainText("coded work that has not been exported");
});

test("does not warn after reload when replacing a successfully exported CSV", async ({ page }) => {
  const firstCsv = createCsvFile("first-reload-exported.csv", [
    '2026-01-12,"First question?",First,NA,NA',
  ]);
  const secondCsv = createCsvFile("second-after-reload.csv", [
    '2026-02-01,"Replacement question?",Second,NA,NA',
  ]);

  await page.getByLabel("First name").fill("grace");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(firstCsv);

  await expect(page.getByText("First question?")).toBeVisible();

  await page.getByRole("checkbox", { name: /2b/ }).check();

  // Navigate to overview and export
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Export CSV" }).click();

  // Confirm export succeeded: Start next CSV button appears
  await expect(page.getByRole("button", { name: "Start next CSV" })).toBeVisible();

  // Wait until autosave has persisted exportedAt to localStorage
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem("curiosity-coding-tool:v1");
        return raw ? JSON.parse(raw).exportedAt ?? null : null;
      }),
    )
    .not.toBeNull();

  // Signal the beforeEach initScript to preserve localStorage through the
  // upcoming reload (sessionStorage survives reload; fresh per test context).
  await page.evaluate(() =>
    window.sessionStorage.setItem("__test_preserve_ls", "1"),
  );

  await page.reload();

  // Session restores from localStorage with exportedAt intact.
  // isOverview is not persisted, so the app opens on the question panel.
  await expect(page.getByText("First question?")).toBeVisible();

  // Load second CSV — must NOT warn because exportedAt survived the reload
  await page.getByLabel("Select CSV file").setInputFiles(secondCsv);
  await expect(page.getByText("Replacement question?")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("reviews alignment disagreements first with stable question numbers", async ({ page }) => {
  const csvPath = createCsvFixture("class Ari Alignment.csv", [
    "Class,id,Day,Date,Question,Student Coding,Reference,ReferenceNotes,ReferenceFlag,Ari,AriNotes,AriFlag",
    "Class A,1,Day 1,2026-01-01,First?,Original,2a,,,2a,,",
    "Class A,2,Day 1,2026-01-01,Second?,Original,2a,,,2b,,",
    "Class A,3,Day 1,2026-01-01,Third?,Original,2a,,,,,",
    "Class A,4,Day 1,2026-01-01,Fourth?,Original,2a,,,2b,,",
  ].join("\n"));
  await page.getByLabel("First name").fill("ari");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await expect(page.getByText("Second?")).toBeVisible();
  await expect(page.getByText("Question 2", { exact: true })).toBeVisible();
  await expect(page.getByLabel("2a")).toBeChecked();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  const cards = page.getByRole("button").filter({ hasText: /^Question [1-4]/ });
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(0)).toContainText("Question 2");
  await expect(cards.nth(0)).toContainText("Disagrees");
  await expect(cards.nth(1)).toContainText("Question 4");
  await expect(cards.nth(1)).toContainText("Disagrees");
  await expect(cards.nth(2)).toContainText("Question 1");
  await expect(cards.nth(2)).toContainText("Agrees");
  await expect(cards.nth(3)).toContainText("Question 3");
  await expect(cards.nth(3)).toContainText("Unanswered");
  await expect(cards.nth(0)).not.toContainText("No coding");
  const statusCenters = await Promise.all(["Coding", "No note", "Disagrees"].map(async text => {
    const box = await cards.nth(0).getByText(text, { exact: true }).boundingBox();
    return box!.y + box!.height / 2;
  }));
  expect(Math.max(...statusCenters) - Math.min(...statusCenters)).toBeLessThan(1);
  await cards.nth(0).click();
  const codings = page.getByText("Codings").locator("xpath=..");
  await expect(codings.getByText("2b").first()).toBeVisible();
  await expect(codings.getByText("Class A")).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Fourth?")).toBeVisible();
  await expect(page.getByText("Question 4", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("First?")).toBeVisible();
  await expect(page.getByText("Question 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Third?")).toBeVisible();
  await expect(page.getByText("Question 3", { exact: true })).toBeVisible();
});


test("disagreement comparisons display the original survey day", async ({ page }) => {
  const csvPath = createCsvFixture("disagree Compare.csv", [
    "id,Day,Date,Class,Question,Student Coding,Vote,Votes,TotalVotes,Ari,AriNotes,AriFlag,Bea,BeaNotes,BeaFlag",
    "1,I Wonder #17,2025-11-25,Example,Why?,Original,2a,1,2,2a,,,2b,,",
  ].join("\n"));
  await page.getByLabel("First name").fill("ari");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Select CSV file").setInputFiles(csvPath);
  await expect(page.getByText("I Wonder #17", { exact: true })).toBeVisible();
  await expect(page.getByText("disagree", { exact: true })).toHaveCount(0);
});
