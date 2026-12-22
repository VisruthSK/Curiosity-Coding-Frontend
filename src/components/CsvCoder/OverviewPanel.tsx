import { useState } from "preact/hooks";
import { Icon, StatusPill, styles } from "./ui";
import type { CsvRow } from "./types";
import { alignmentStatus, coderAgreement, coderFields, isBlankOrNA, LABEL_FIELD, NATURAL_DIRECTION, NOTES_FIELD } from "./utils";
import type { RowOrder, RowSort } from "./utils";

type OverviewPanelProps = {
  isCompareFile: boolean;
  isAlignmentFile: boolean;
  rows: CsvRow[];
  onOpenRow: (index: number) => void;
  sort: RowSort;
  onSort: (sort: RowSort) => void;
  fileHasModel: boolean;
};

function hasFlag(row: CsvRow) {
  return Object.keys(row).some(key =>
    key.toLowerCase().endsWith("flag") && String(row[key] ?? "").trim().toUpperCase() === "TRUE");
}

function CompareStatus({ row, hasCoding }: { row: CsvRow; hasCoding: boolean }) {
  const coderKeys = coderFields(row);
  if (!coderKeys.length) return null;

  const { votes, total } = coderAgreement(row);
  const flaggedCount = coderKeys.filter(key => {
    const flagKey = Object.keys(row).find(k => k.toLowerCase() === `${key.toLowerCase()}flag`);
    return flagKey && String(row[flagKey] || "").trim().toUpperCase() === "TRUE";
  }).length;

  return (
    <span className="inline-flex items-center gap-2 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
      <span className={votes <= total / 2 && !hasCoding
        ? "inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 dark:border-red-900/30 dark:bg-red-950/20 dark:text-red-300"
        : styles.statusInactive}>
        {votes}/{total}
      </span>
      {flaggedCount > 0 && (
        <span>
          Flags:{" "}
          <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-700 dark:border-amber-700 dark:bg-amber-950/20 dark:text-amber-300">
            {flaggedCount}
          </span>
        </span>
      )}
    </span>
  );
}

export function OverviewPanel({ isCompareFile, isAlignmentFile, rows, onOpenRow, sort, onSort, fileHasModel }: OverviewPanelProps) {
  const [filter, setFilter] = useState<"all" | "uncoded" | "flagged" | "disagreement">("all");
  const filters = [["all", "All"], ["uncoded", "Uncoded"], ["flagged", "Flagged"], ["disagreement", "Disagreement"]] as const;
  const filteredRows = rows.map((row, index) => ({ row, index })).filter(({ row }) => {
    if (filter === "uncoded") return isBlankOrNA(row[LABEL_FIELD]);
    if (filter === "flagged") return hasFlag(row);
    if (filter === "disagreement") {
      if (isAlignmentFile) return alignmentStatus(row) === "Disagrees";
      if (!isCompareFile) return false;
      const { votes, total } = coderAgreement(row);
      return total > 0 && votes <= total / 2;
    }
    return true;
  });
  return (
    <section className={`${styles.panel} xl:col-span-2`}>
      <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-neutral-700 dark:text-neutral-300">
        <Icon name="listChecks" />
        Overview
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div aria-label="Filter questions" className="flex flex-wrap gap-2" role="group">
          {filters.filter(([value]) => value !== "disagreement" || isCompareFile).map(([value, label]) => (
            <button aria-pressed={filter === value} className={`${styles.smallSecondaryButton} ${filter === value ? "border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/30 dark:text-blue-200" : ""}`} onClick={() => setFilter(value)} type="button" key={value}>
              {label}
            </button>
          ))}
        </div>
        {isCompareFile && (
          <div className="flex items-center gap-2">
            <select
              aria-label="Sort by"
              className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
              onChange={(event) => {
                const order = event.currentTarget.value as RowOrder;
                onSort({ order, descending: NATURAL_DIRECTION[order] });
              }}
              value={sort.order}
            >
              <option value="agreement">Agreement</option>
              <option value="question">Question #</option>
              {fileHasModel && <option value="entropy">Model uncertainty</option>}
            </select>
            <button
              aria-label={sort.descending ? "Descending" : "Ascending"}
              className={styles.smallSecondaryButton}
              onClick={() => onSort({ ...sort, descending: !sort.descending })}
              title={sort.descending ? "Descending" : "Ascending"}
              type="button"
            >
              {sort.descending ? "↓" : "↑"}
            </button>
          </div>
        )}
      </div>

      {filteredRows.length === 0 && <p className="text-sm text-neutral-500 dark:text-neutral-400">No questions match this filter.</p>}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredRows.map(({ row, index }) => {
          const hasCoding = !isBlankOrNA(row[LABEL_FIELD]);
          const hasNotes = !isBlankOrNA(row[NOTES_FIELD]);
          const isFlagged = hasFlag(row);


          return (
            <button
              className={`flex w-full cursor-pointer flex-col items-start gap-3 rounded-lg border p-3 text-left transition ${
                isFlagged ? styles.flagged : `border-stone-200 bg-stone-50 dark:border-neutral-800 dark:bg-neutral-800 ${styles.interactiveSurface}`
              }`}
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
                {isAlignmentFile ? (
                  <span className={alignmentStatus(row) === "Disagrees"
                    ? "text-xs font-semibold text-red-700 dark:text-red-400"
                    : "text-xs font-semibold text-neutral-600 dark:text-neutral-400"}>
                    {alignmentStatus(row)}
                  </span>
                ) : isCompareFile && <CompareStatus row={row} hasCoding={hasCoding} />}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
