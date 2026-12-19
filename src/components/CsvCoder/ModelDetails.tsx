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

function WordContributions({ note }: { note: ModelNote }) {
  const largest = Math.max(...note.words.map(([, value]) => Math.abs(value)), 1e-9);
  return (
    <p className="text-base leading-8">
      {note.words.map(([word, value], index) => {
        const strength = Math.min(Math.abs(value) / largest, 1);
        const color = value >= 0 ? `rgba(37, 99, 235, ${0.6 * strength})` : `rgba(234, 88, 12, ${0.6 * strength})`;
        return (
          <span key={index}>
            <span className="rounded px-0.5" style={{ backgroundColor: color }} title={`${value >= 0 ? "+" : ""}${value.toFixed(2)} toward ${note.code}`}>
              {word}
            </span>{" "}
          </span>
        );
      })}
    </p>
  );
}

export function ModelDetails({ codings }: { codings: ModelCoding[] }) {
  return codings.map(({ coder, note }) => (
    <div className="mt-3 grid gap-2 border-t border-stone-100 pt-3 dark:border-neutral-800" key={coder}>
      {note.words.length > 0 && <WordContributions note={note} />}
      <Histogram note={note} />
    </div>
  ));
}
