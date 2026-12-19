import * as Plot from "@observablehq/plot";
import { useEffect, useRef } from "preact/hooks";
import type { ModelCoding, ModelNote } from "./utils";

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

export function ShadedWords({ note }: { note: ModelNote }) {
  const largest = Math.max(...note.phrases.map(([, , value]) => Math.abs(value)), 1e-9);
  const rival = note.versus ?? "other codes";
  const pieces: { text: string; value: number | null }[] = [];
  let cursor = 0;
  for (const [start, end, value] of note.phrases) {
    if (start > cursor) pieces.push({ text: note.words.slice(cursor, start).join(" "), value: null });
    pieces.push({ text: note.words.slice(start, end).join(" "), value });
    cursor = end;
  }
  if (cursor < note.words.length) pieces.push({ text: note.words.slice(cursor).join(" "), value: null });
  const flip = note.flip;
  return (
    <>
      {pieces.map(({ text, value }, index) =>
        value === null ? (
          <span key={index}>{text} </span>
        ) : (
          <span key={index}>
            <span
              className="group relative cursor-default rounded px-0.5 transition-shadow hover:ring-2 hover:ring-neutral-400/60"
              data-contribution={value}
              style={{ backgroundColor: shade(value, largest) }}
            >
              {text}
              <span
                className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block dark:bg-neutral-100 dark:text-neutral-900"
                role="tooltip"
              >
                <span className="tabular-nums">{value >= 0 ? "+" : "−"}{Math.abs(value).toFixed(2)}</span>{" "}
                favours {value >= 0 ? `${note.code} over ${rival}` : `${rival} over ${note.code}`}
              </span>
            </span>{" "}
          </span>
        ),
      )}
      <span className="mt-3 block text-sm leading-6 text-neutral-600 dark:text-neutral-400">
        {flip
          ? <>Without “{note.words.slice(flip[0], flip[1]).join(" ")}” the model would say <strong className="font-semibold text-neutral-900 dark:text-neutral-100">{flip[2]}</strong>.</>
          : <>No phrase of up to three words changes {note.code} on its own.</>}
      </span>
      {note.phrases.length > 0 && (
        <span aria-hidden="true" className="mt-2 flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
          <span>toward {note.versus ?? "other codes"}</span>
          <span
            className="h-2 w-32 rounded-full"
            style={{ background: `linear-gradient(to right in oklch, ${shade(-1, 1)}, transparent, ${shade(1, 1)})` }}
          />
          <span>toward {note.code}</span>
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
