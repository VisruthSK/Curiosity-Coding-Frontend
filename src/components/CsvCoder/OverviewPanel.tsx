import { useState } from "preact/hooks";
import { Icon, StatusPill, styles } from "./ui";
import type { CsvRow } from "./types";
import { alignmentStatus, coderFields, isBlankOrNA, LABEL_FIELD, NOTES_FIELD } from "./utils";

type OverviewPanelProps = {
  isCompareFile: boolean;
  isAlignmentFile: boolean;
  rows: CsvRow[];
  onOpenRow: (index: number) => void;
};

function agreement(row: CsvRow) {
  const coderKeys = coderFields(row);
  const votes = parseInt(String(row.Votes).trim(), 10);
  const total = parseInt(String(row.TotalVotes).trim(), 10);
  if (!isNaN(votes) && !isNaN(total) && total > 0) {
    return { votes, total };
  }
  const counts = new Map<string, number>();
  for (const key of coderKeys) {
    if (isBlankOrNA(row[key])) continue;
    const code = row[key].trim();
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return { votes: Math.max(0, ...counts.values()), total: coderKeys.length };
}

function hasFlag(row: CsvRow) {
  return Object.keys(row).some(key =>
    key.toLowerCase().endsWith("flag") && String(row[key] ?? "").trim().toUpperCase() === "TRUE");
}

export function OverviewPanel({ isCompareFile, isAlignmentFile, rows, onOpenRow }: OverviewPanelProps) {
  const [filter, setFilter] = useState<"all" | "uncoded" | "flagged" | "disagreement">("all");
  const filters = [["all", "All"], ["uncoded", "Uncoded"], ["flagged", "Flagged"], ["disagreement", "Disagreement"]] as const;
  const filteredRows = rows.map((row, index) => ({ row, index })).filter(({ row }) => {
    if (filter === "uncoded") return isBlankOrNA(row[LABEL_FIELD]);
    if (filter === "flagged") return hasFlag(row);
    if (filter === "disagreement") {
      if (isAlignmentFile) return alignmentStatus(row) === "Disagrees";
      if (!isCompareFile) return false;
      const { votes, total } = agreement(row);
      return total > 0 && votes <= total / 2;
    }
    return true;
  });
  return (
    <section className="bg-white dark:bg-neutral-900 border border-stone-200 dark:border-neutral-800 rounded-lg p-4 sm:p-5 lg:p-6 xl:col-span-2 xl:min-h-0 xl:overflow-y-auto">
      <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
        <Icon name="listChecks" />
        Overview
      </div>

      <div aria-label="Filter questions" className="mb-4 flex flex-wrap gap-2" role="group">
        {filters.filter(([value]) => value !== "disagreement" || isCompareFile).map(([value, label]) => (
          <button aria-pressed={filter === value} className={`${styles.smallSecondaryButton} ${filter === value ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/30 dark:text-blue-200" : ""}`} onClick={() => setFilter(value)} type="button" key={value}>
            {label}
          </button>
        ))}
      </div>

      {filteredRows.length === 0 && <p className="text-sm text-neutral-500 dark:text-neutral-400">No questions match this filter.</p>}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredRows.map(({ row, index }) => {
          const hasCoding = !isBlankOrNA(row[LABEL_FIELD]);
          const hasNotes = !isBlankOrNA(row[NOTES_FIELD]);
          const isFlagged = hasFlag(row);

          const keys = Object.keys(row || {});
          const coderKeys = isCompareFile ? coderFields(row) : [];

          // Check flags per coder
          const coderFlags = coderKeys.map(key => {
            const flagKey = keys.find(k => k.toLowerCase() === (key.toLowerCase() + "flag"));
            const flagged = flagKey ? String(row[flagKey] || "").trim().toUpperCase() === "TRUE" : false;
            return { coder: key, flagged };
          });

          return (
            <button
              className={
                isFlagged
                  ? "flex flex-col items-start gap-3 rounded-lg border border-amber-500 bg-amber-200 p-3 text-left text-amber-950 transition hover:border-amber-600 hover:bg-amber-300 dark:border-amber-300 dark:bg-amber-500/30 dark:text-amber-50 dark:hover:border-amber-200 dark:hover:bg-amber-500/40 cursor-pointer w-full"
                  : `flex flex-col items-start gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3 text-left dark:border-neutral-800 dark:bg-neutral-800 cursor-pointer w-full ${styles.interactiveSurface}`
              }
              key={`${row.Question ?? "row"}-${index}`}
              onClick={() => onOpenRow(index)}
              type="button"
            >
              <span
                className={
                  isFlagged
                    ? "text-sm font-semibold text-amber-950 dark:text-amber-50"
                    : "text-sm font-semibold text-neutral-950 dark:text-neutral-50"
                }
              >
                Question {row.__QuestionNumber || index + 1}
              </span>
              <span className="line-clamp-2 text-sm leading-5 text-neutral-700 dark:text-neutral-300">{(row.Question || "").replace(/\\,/g, ",")}</span>
              <span className="mt-auto flex flex-wrap items-center gap-2">
                <StatusPill active={hasCoding} activeText="Coding" inactiveText="No coding" />
                <StatusPill active={hasNotes} activeText="Note" inactiveText="No note" />
                {isAlignmentFile && (
                <span className={alignmentStatus(row) === "Disagrees"
                  ? "text-xs font-semibold text-red-700 dark:text-red-400"
                  : "text-xs font-semibold text-neutral-600 dark:text-neutral-400"}>
                  {alignmentStatus(row)}
                </span>
              )}
              {!isAlignmentFile && coderKeys.length > 0 && (() => {
                const { votes: votesVal, total: totalVotesVal } = agreement(row);

                const ratioText = `${votesVal}/${totalVotesVal}`;
                const isNoMajority = votesVal <= totalVotesVal / 2;
                const highlightRed = isNoMajority && !hasCoding;

                // Get flagged coder names
                const flaggedCount = coderFlags.filter(f => f.flagged).length;

                return (
                  <>
                    <span className="inline-flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">
                      <span>
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold ${
                            highlightRed
                              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/30 dark:bg-red-950/20 dark:text-red-300"
                              : "border-stone-200 bg-white text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400"
                          }`}
                        >
                          {ratioText}
                        </span>
                      </span>
                      {flaggedCount > 0 && (
                        <span>
                          Flags:{" "}
                          <span className="font-mono px-1.5 py-0.5 rounded text-[10px] border border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700 dark:bg-amber-950/20 dark:text-amber-300">
                            {flaggedCount}
                          </span>
                        </span>
                      )}
                    </span>
                  </>
                );
              })()}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
