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
      group: code === note.code ? "Top code" : inSet.has(code) ? "In the 90% code set" : "Other codes",
    }));
    const chart = Plot.plot({
      width: Math.max(element.clientWidth, 320),
      height: 220,
      marginLeft: 44,
      style: { background: "transparent", color: "currentColor", fontSize: "11px" },
      x: { domain: note.probabilities.map(([code]) => code), label: null, padding: 0.25 },
      y: { domain: [0, 1], grid: true, label: "Probability", tickFormat: "%" },
      color: {
        domain: ["Top code", "In the 90% code set", "Other codes"],
        range: ["#2563eb", "#60a5fa", "#bfdbfe"],
        legend: true,
      },
      marks: [
        Plot.barY(data, {
          x: "code",
          y: "probability",
          fill: "group",
          rx: 3,
          tip: { format: { y: (value: number) => `${(100 * value).toFixed(1)}%`, fill: false } },
        }),
        Plot.ruleY([0]),
      ],
    });
    element.replaceChildren(chart);
    return () => chart.remove();
  }, [note]);
  return <div aria-label={`Model probability for every code, highest ${note.code}`} className="w-full text-neutral-600 dark:text-neutral-300" ref={container} role="img" />;
}

function WordContributions({ note }: { note: ModelNote }) {
  const largest = Math.max(...note.words.map(([, value]) => Math.abs(value)), 1e-9);
  return (
    <div>
      <p className="text-base leading-8 text-neutral-950 dark:text-neutral-50">
        {note.words.map(([word, value], index) => {
          const strength = Math.min(Math.abs(value) / largest, 1);
          const color = value >= 0 ? `rgba(37, 99, 235, ${0.08 + 0.5 * strength})` : `rgba(234, 88, 12, ${0.08 + 0.5 * strength})`;
          return (
            <span key={index}>
              <span
                className="rounded px-0.5"
                style={{ backgroundColor: Math.abs(value) < 0.005 ? "transparent" : color }}
                title={`${word}: ${value >= 0 ? "+" : ""}${value.toFixed(2)} toward ${note.code}`}
              >
                {word}
              </span>{" "}
            </span>
          );
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-neutral-600 dark:text-neutral-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ backgroundColor: "rgba(37, 99, 235, 0.5)" }} />
          Pushes toward {note.code}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded" style={{ backgroundColor: "rgba(234, 88, 12, 0.5)" }} />
          Pushes away from {note.code}
        </span>
        <span>Shading: how much removing the word lowers the model's probability of {note.code}</span>
      </div>
    </div>
  );
}

export function ModelDetails({ codings }: { codings: ModelCoding[] }) {
  return (
    <div className="grid gap-4 sm:col-span-3">
      {codings.map(({ coder, note }) => (
        <div className="grid gap-4 rounded-lg border border-blue-100 bg-blue-50/40 p-4 dark:border-blue-900/40 dark:bg-blue-950/20" key={coder}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xs font-semibold uppercase text-neutral-500">{coder}</span>
            <span className="text-sm text-neutral-700 dark:text-neutral-300">
              Top code <span className="font-semibold text-neutral-950 dark:text-neutral-50">{note.code}</span>
            </span>
            {note.codeSet.length > 0 && (
              <span className="text-sm text-neutral-700 dark:text-neutral-300">
                90% code set{" "}
                <span className="font-semibold text-neutral-950 dark:text-neutral-50">{note.codeSet.join(", ")}</span>
              </span>
            )}
          </div>
          {note.words.length > 0 ? (
            <WordContributions note={note} />
          ) : (
            <p className="text-sm text-neutral-500">No word contributions for this question.</p>
          )}
          <div>
            <div className="mb-1 text-xs font-semibold uppercase text-neutral-500">Probability of each code</div>
            <Histogram note={note} />
          </div>
        </div>
      ))}
    </div>
  );
}
