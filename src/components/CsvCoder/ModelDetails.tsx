import * as Plot from "@observablehq/plot";
import { useEffect, useRef } from "preact/hooks";
import { codingOptions } from "../../data/codingOptions";
import type { ModelCoding, ModelNote, SimilarQuestion } from "./utils";

function codeLabel(code: string) {
  return codingOptions.find((option) => option.code === code)?.label ?? "";
}

function Histogram({ note }: { note: ModelNote }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const inSet = new Set(note.codeSet);
    const data = note.probabilities.map(([code, probability]) => ({
      code,
      probability,
      group: code === note.code ? "Top code" : inSet.has(code) ? "90% code set" : "Other",
    }));
    const chart = Plot.plot({
      width: Math.max(element.clientWidth, 320),
      height: 200,
      x: { domain: note.probabilities.map(([code]) => code), label: null },
      y: { domain: [0, 1], grid: true, label: null, tickFormat: "%" },
      color: { domain: ["Top code", "90% code set", "Other"], range: ["#2563eb", "#60a5fa", "#bfdbfe"], legend: true },
      marks: [
        Plot.barY(data, {
          x: "code",
          y: "probability",
          fill: "group",
          tip: { format: { y: (value: number) => `${(100 * value).toFixed(1)}%`, fill: false } },
        }),
        Plot.ruleY([0]),
      ],
    });
    element.replaceChildren(chart);
    return () => chart.remove();
  }, [note]);
  return (
    <div
      aria-label={`Model probability for every code, highest ${note.code}`}
      className="w-full"
      ref={container}
      role="img"
    />
  );
}

const TOWARD = "#2563eb";
const AWAY = "#ea580c";
const STRONGEST = 60;

function shade(value: number, largest: number) {
  const share = Math.round(STRONGEST * Math.min(Math.abs(value) / largest, 1));
  return `color-mix(in oklch, ${value >= 0 ? TOWARD : AWAY} ${share}%, transparent)`;
}

function wordBounds(text: string): [number, number][] {
  return [...text.matchAll(/\S+/g)].map((match) => [match.index, match.index + match[0].length]);
}

export function ShadedWords({ note, question }: { note: ModelNote; question: string }) {
  const largest = Math.max(...note.phrases.map(([, , value]) => Math.abs(value)), 1e-9);
  const rival = note.versus ?? "other codes";
  const matches = wordBounds(question).length === note.words.length;
  const text = matches ? question : note.words.join(" ");
  const bounds = wordBounds(text);
  const pieces: { text: string; value: number | null }[] = [];
  let cursor = 0;
  for (const [start, end, value] of note.phrases) {
    const from = bounds[start][0];
    if (from > cursor) pieces.push({ text: text.slice(cursor, from), value: null });
    pieces.push({ text: text.slice(from, bounds[end - 1][1]), value });
    cursor = bounds[end - 1][1];
  }
  if (cursor < text.length) pieces.push({ text: text.slice(cursor), value: null });
  return (
    <>
      {pieces.map(({ text, value }, index) =>
        value === null ? (
          <span key={index}>{text}</span>
        ) : (
            <span
              className="group relative cursor-default rounded-sm [box-decoration-break:clone] hover:outline-2 hover:outline-neutral-400/60"
              data-contribution={value}
              style={{ backgroundColor: shade(value, largest), boxShadow: `0 0 0 2px ${shade(value, largest)}` }}
            >
              {text}
              <span
                className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block dark:bg-neutral-100 dark:text-neutral-900"
                role="tooltip"
              >
                <span className="tabular-nums">{value >= 0 ? "+" : "−"}{Math.abs(value).toFixed(2)}</span>{" "}
                favours {value >= 0 ? `${note.code} over ${rival}` : `${rival} over ${note.code}`}
              </span>
            </span>
        ),
      )}
      {note.phrases.length > 0 && (
        <span aria-hidden="true" className="mt-3 grid gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-400">
          {[
            [note.code, shade(1, 1)],
            [note.versus, shade(-1, 1)],
          ].map(([code, color]) =>
            code ? (
              <span className="flex items-center gap-2" key={code}>
                <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: color ?? undefined }} />
                <span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">{code}</span> {codeLabel(code)}
                </span>
              </span>
            ) : null,
          )}
        </span>
      )}
    </>
  );
}

function SimilarList({
  title,
  items,
  onOpen,
}: {
  title: string;
  items: SimilarQuestion[];
  onOpen?: (text: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <span className="grid content-start gap-1.5">
      <span className="text-xs font-semibold uppercase text-neutral-500 dark:text-neutral-500">{title}</span>
      {items.map(({ text, code, detail }) => {
        const body = (
          <>
            <span
              className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${
                detail === "model"
                  ? "border border-dashed border-neutral-400 text-neutral-600 dark:border-neutral-500 dark:text-neutral-300"
                  : "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
              }`}
              title={detail === "model" ? "Model's code" : detail === "human" ? "Human code" : `Human code, ${detail}`}
            >
              {code || "NA"}
            </span>
            <span className="line-clamp-2 text-sm leading-5 text-neutral-700 dark:text-neutral-300">{text}</span>
          </>
        );
        return onOpen ? (
          <button
            className="flex items-start gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-white dark:hover:bg-neutral-900"
            key={text}
            onClick={() => onOpen(text)}
            type="button"
          >
            {body}
          </button>
        ) : (
          <span className="flex items-start gap-2 px-1.5 py-1" key={text}>
            {body}
          </span>
        );
      })}
    </span>
  );
}

export function Explanation({
  note,
  question,
  onOpenQuestion,
}: {
  note: ModelNote;
  question: string;
  onOpenQuestion?: (text: string) => void;
}) {
  return (
    <>
      {note.phrases.length > 0 ? <ShadedWords note={note} question={question} /> : question}
      {(note.sameDay.length > 0 || note.coded.length > 0) && (
        <span className="mt-4 grid gap-4 border-t border-stone-200 pt-3 dark:border-neutral-700 sm:grid-cols-2">
          <SimilarList items={note.sameDay} onOpen={onOpenQuestion} title="Similar today" />
          <SimilarList items={note.coded} title="Coded like" />
        </span>
      )}
    </>
  );
}

export function ModelDetails({ codings }: { codings: ModelCoding[] }) {
  return codings.map(({ coder, note }) => (
    <div className="mt-3 grid gap-2 border-t border-stone-100 pt-3 dark:border-neutral-800" key={coder}>
      <Histogram note={note} />
    </div>
  ));
}
