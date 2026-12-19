import { useEffect, useState } from "preact/hooks";
import { ModelDetails } from "./ModelDetails";
import { Button, Icon, styles } from "./ui";
import type { CsvRow } from "./types";
import { coderFields, isBlankOrNA, isTauriDesktop, modelCodings, modelNoteSummary, parseModelNote } from "./utils";

const MODEL_DETAILS_STORAGE_KEY = "curiosity-coding-tool:model-details";

function useModelDetailsSwitch() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    setEnabled(window.localStorage.getItem(MODEL_DETAILS_STORAGE_KEY) === "on");
  }, []);
  const toggle = () => {
    setEnabled((current) => {
      window.localStorage.setItem(MODEL_DETAILS_STORAGE_KEY, current ? "off" : "on");
      return !current;
    });
  };
  return [enabled, toggle] as const;
}

const RUBRIC_URL =
  "https://www.dropbox.com/scl/fi/hk484lt52g8u4j87q8wcg/RubricApril2026.xlsx";
const INSTRUCTOR_DIARY_URL =
  "https://docs.google.com/spreadsheets/d/1OfLVEqSGIwWYakWB9QCMS1p0nSKU-8QfsL0Gb_YuN38/edit?usp=sharing";

let tauriCorePromise: Promise<any> | null = null;
function getTauriCore() {
  if (!tauriCorePromise) {
    tauriCorePromise = import("@tauri-apps/api/core");
  }
  return tauriCorePromise;
}

async function openExternalUrl(url: string) {
  if (isTauriDesktop()) {
    try {
      const { invoke } = await getTauriCore();
      await invoke("open_external_url", { url });
    } catch (e) {
      console.error("Failed to open URL in Tauri desktop mode:", e);
    }
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

function openExternalLink(event: MouseEvent, url: string) {
  if (!isTauriDesktop()) {
    return;
  }
  event.preventDefault();
  void openExternalUrl(url);
}

type QuestionPanelProps = {
  currentRow: CsvRow | undefined;
  detailFields: string[];
  isCompareFile: boolean;
  isAlignmentFile: boolean;
  selectedCodes: string[];
  isCurrentRowFlagged: boolean;
  onToggleFlag: () => void;
  questionSectionRef: any;
  questionNumber: number;
  fileHasModel: boolean;
};

export function QuestionPanel({
  currentRow,
  detailFields,
  isCompareFile,
  isAlignmentFile,
  selectedCodes,
  isCurrentRowFlagged,
  onToggleFlag,
  questionSectionRef,
  questionNumber,
  fileHasModel,
}: QuestionPanelProps) {
  const [showModelDetails, toggleModelDetails] = useModelDetailsSwitch();
  const models = fileHasModel ? modelCodings(currentRow) : [];
  const keys = Object.keys(currentRow || {});
  const coderKeys = isCompareFile && currentRow
    ? coderFields(currentRow).filter(key => !isBlankOrNA(currentRow[key]))
    : [];

  const coderRelatedKeysSet = new Set<string>();
  coderKeys.forEach(key => {
    coderRelatedKeysSet.add(key.toLowerCase());
    coderRelatedKeysSet.add((key + "notes").toLowerCase());
    coderRelatedKeysSet.add((key + "flag").toLowerCase());
  });

  const requiredCompareFields = [
    "Student Coding", "Reference", "ReferenceNotes", "ReferenceFlag", "Vote",
  ];
  const compareFields = [...new Set([...detailFields, ...(isCompareFile ? requiredCompareFields.filter(field => !isAlignmentFile || !["Vote", "Votes"].includes(field)) : [])])];
  const filteredDetailFields = compareFields.filter((field) => {
    const fLower = field.toLowerCase();
    if (coderRelatedKeysSet.has(fLower) || fLower === "votes" || fLower === "totalvotes" || fLower === "__questionnumber") return false;
    if (fLower === "vote" && coderKeys.length > 0) return true;
    const value = String(currentRow?.[field] ?? "").trim();
    return value !== "" && value.toLowerCase() !== "na";
  });

  const codeToCoders: Record<string, { name: string; notes: string; flagged: boolean }[]> = {};
  coderKeys.forEach(key => {
    const code = (currentRow?.[key] || "").trim();
    if (!code) return;
    const notesKey = keys.find(k => k.toLowerCase() === (key.toLowerCase() + "notes"));
    const notes = notesKey ? (currentRow?.[notesKey] || "").trim() : "";
    const flagKey = keys.find(k => k.toLowerCase() === (key.toLowerCase() + "flag"));
    const flagged = flagKey ? String(currentRow?.[flagKey] || "").trim().toUpperCase() === "TRUE" : false;
    if (!codeToCoders[code]) {
      codeToCoders[code] = [];
    }
    codeToCoders[code].push({ name: key, notes, flagged });
  });
  const hasCoderFlags = Object.values(codeToCoders).some(coders => coders.some(coder => coder.flagged));

  return (
    <section className={styles.panel} ref={questionSectionRef}>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
              <Icon name="fileText" />
              Question {questionNumber}
            </span>
            <span className="text-sm text-neutral-600 dark:text-neutral-400">
              Coding preview:{" "}
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {selectedCodes.length ? selectedCodes.join(";") : "NA"}
              </span>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 md:ml-auto md:flex-nowrap md:justify-end">
          {fileHasModel && (
            <Button
              aria-pressed={showModelDetails}
              className={showModelDetails ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-200" : ""}
              disabled={models.length === 0}
              onClick={toggleModelDetails}
              title={models.length === 0 ? "No model coding for this question" : "Show word contributions and the probability of every code"}
              variant="secondarySmall"
            >
              <Icon name={showModelDetails ? "checkCircle" : "circle"} size={15} />
              Model details
            </Button>
          )}
          <a
            className={styles.smallSecondaryButton}
            href={RUBRIC_URL}
            onClick={(event) => openExternalLink(event, RUBRIC_URL)}
            rel="noopener noreferrer"
            target="_blank"
          >
            Rubric
            <Icon name="externalLink" size={15} />
          </a>
          <a
            className={styles.smallSecondaryButton}
            href={INSTRUCTOR_DIARY_URL}
            onClick={(event) => openExternalLink(event, INSTRUCTOR_DIARY_URL)}
            rel="noopener noreferrer"
            target="_blank"
          >
            Instructor diary
            <Icon name="externalLink" size={15} />
          </a>
          <Button
            aria-pressed={isCurrentRowFlagged}
            className={`md:ml-auto ${
              isCurrentRowFlagged
                ? styles.flagged
                : ""
            }`}
            onClick={onToggleFlag}
            variant="secondarySmall"
          >
            <Icon name="flag" size={16} />
            {isCurrentRowFlagged ? "Flagged" : "Flag question"}
          </Button>
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3 lg:gap-4">
        {filteredDetailFields.map((field) => (
          <div
            className={
              field === "Question"
                ? "rounded-lg border border-stone-200 bg-stone-50 p-4 dark:border-neutral-800 dark:bg-neutral-800 sm:col-span-3 sm:p-5 xl:p-6"
                : field.toLowerCase() === "student coding" ? "grid gap-1 sm:col-span-3" : "grid gap-1"
            }
            key={field}
          >
            <dt className="text-xs font-semibold uppercase text-neutral-500 dark:text-neutral-500">
              {field === "TotalVotes" ? "Total Votes" : field}
            </dt>
            <dd
              className={
                field === "Question"
                  ? "mt-2 whitespace-pre-wrap text-base leading-7 text-neutral-950 dark:text-neutral-50 sm:text-lg xl:text-xl xl:leading-8"
                  : "whitespace-pre-wrap text-sm leading-6 text-neutral-800 dark:text-neutral-200"
              }
            >
              {(() => {
                const fLower = field.toLowerCase();
                if (fLower === "vote") {
                  let hasMajority = false;
                  let majorityCode = "";
                  
                  if (currentRow?.["Votes"] !== undefined && currentRow?.["TotalVotes"] !== undefined) {
                    const votesVal = parseInt(String(currentRow["Votes"]).trim(), 10);
                    const totalVotesVal = parseInt(String(currentRow["TotalVotes"]).trim(), 10);
                    if (!isNaN(votesVal) && !isNaN(totalVotesVal) && totalVotesVal > 0) {
                      if (votesVal > totalVotesVal / 2) {
                        hasMajority = true;
                        majorityCode = String(currentRow["Vote"] || "").trim();
                      }
                    }
                  }
                  
                  if (!hasMajority) {
                    const codes = coderKeys
                      .map(k => (currentRow?.[k] || "").trim())
                      .filter(c => c && c.toLowerCase() !== "na");
                    if (codes.length > 0) {
                      const freq: Record<string, number> = {};
                      codes.forEach(c => {
                        freq[c] = (freq[c] || 0) + 1;
                      });
                      const maxFreq = Math.max(...Object.values(freq));
                      const codeWithMax = Object.keys(freq).find(c => freq[c] === maxFreq);
                      if (maxFreq > coderKeys.length / 2 && codeWithMax) {
                        hasMajority = true;
                        majorityCode = codeWithMax;
                      }
                    }
                  }
                  
                  return hasMajority && majorityCode && majorityCode.toLowerCase() !== "na" ? majorityCode : "NA";
                }
                
                const value = String(currentRow?.[field] ?? "").trim();
                return value && value.toLowerCase() !== "na" ? value.replace(/\\,/g, ",") : "NA";
              })()}
            </dd>
          </div>
        ))}

        {showModelDetails && models.length > 0 && <ModelDetails codings={models} />}

        {Object.keys(codeToCoders).length > 0 && (
          <div className="grid gap-1 border-b border-stone-100 pb-3 dark:border-neutral-800 last:border-b-0 sm:col-span-3">
            <dt className="text-xs font-semibold uppercase text-neutral-500 dark:text-neutral-500">Codings</dt>
            <dd className="mt-1 flex flex-wrap gap-2">
              {Object.entries(codeToCoders).map(([code, coders]) => {
                return (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 rounded bg-blue-50 px-2.5 py-1 text-sm font-medium text-blue-700 dark:bg-blue-950/30 dark:text-blue-300 border border-blue-100 dark:border-blue-900/30 transition-colors"
                  >
                    <span className="font-semibold">{code}</span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">({coders.length})</span>
                  </span>
                );
              })}
            </dd>
            <details className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              <summary className="cursor-pointer font-medium hover:text-neutral-900 dark:hover:text-neutral-200">
                Show detailed coder notes
              </summary>
              <div className="mt-2 grid gap-1 border-t border-stone-100 pt-2 dark:border-neutral-800">
                {coderKeys.map(key => {
                  const code = (currentRow?.[key] || "").trim();
                  const notesKey = keys.find(k => k.toLowerCase() === (key.toLowerCase() + "notes"));
                  const notes = notesKey ? (currentRow?.[notesKey] || "").trim() : "";
                  const modelNote = parseModelNote(notes);
                  const showNotesVal = modelNote ? modelNoteSummary(modelNote) : notes && notes.toLowerCase() !== "na" ? notes : "";
                  const flagKey = keys.find(k => k.toLowerCase() === (key.toLowerCase() + "flag"));
                  const flagged = flagKey ? String(currentRow?.[flagKey] || "").trim().toUpperCase() === "TRUE" : false;
                  const showFlagVal = flagged ? "Flagged" : "";
                  return (
                    <div key={key} className={`grid gap-x-3 py-0.5 ${hasCoderFlags ? "grid-cols-[minmax(0,6rem)_3rem_minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,6rem)_3rem_minmax(0,1fr)]"}`}>
                      <span className="break-words font-semibold text-neutral-700 dark:text-neutral-300">{key}</span>
                      <span className="font-mono text-neutral-900 dark:text-neutral-100">{code || "NA"}</span>
                      <div className="min-w-0 whitespace-pre-wrap break-words text-neutral-600 dark:text-neutral-400" title={showNotesVal}>
                        {showNotesVal || <span className="text-neutral-300 dark:text-neutral-700">—</span>}
                      </div>
                      {hasCoderFlags && <div className="text-neutral-600 dark:text-neutral-400 text-right font-medium" title={showFlagVal}>
                        {showFlagVal ? (
                          <span className="text-amber-700 dark:text-amber-300">⚑ Flagged</span>
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-700">—</span>
                        )}
                      </div>}
                    </div>
                  );
                })}
              </div>
            </details>
          </div>
        )}
      </dl>
    </section>
  );
}
