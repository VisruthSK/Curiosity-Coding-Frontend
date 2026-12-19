import type { ModelCoding, ModelNote } from "./utils";

const CHART_HEIGHT = 160;
const BAR_WIDTH = 22;
const BAR_GAP = 8;
const AXIS_WIDTH = 36;
const LABEL_HEIGHT = 22;
const TOP_PADDING = 18;
const GRID = [0, 0.25, 0.5, 0.75, 1];

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function Histogram({ note }: { note: ModelNote }) {
  const width = AXIS_WIDTH + note.probabilities.length * (BAR_WIDTH + BAR_GAP);
  const height = TOP_PADDING + CHART_HEIGHT + LABEL_HEIGHT;
  const y = (value: number) => TOP_PADDING + CHART_HEIGHT * (1 - value);
  const inSet = new Set(note.codeSet);
  return (
    <svg
      aria-label={`Model probability for every code, highest ${note.code}`}
      className="h-auto w-full max-w-full text-neutral-500 dark:text-neutral-400"
      role="img"
      viewBox={`0 0 ${width} ${height}`}
    >
      {GRID.map((tick) => (
        <g key={tick}>
          <line
            className="stroke-stone-200 dark:stroke-neutral-800"
            strokeWidth={1}
            x1={AXIS_WIDTH}
            x2={width}
            y1={y(tick)}
            y2={y(tick)}
          />
          <text className="fill-current text-[10px]" dominantBaseline="middle" textAnchor="end" x={AXIS_WIDTH - 6} y={y(tick)}>
            {percent(tick)}
          </text>
        </g>
      ))}
      {note.probabilities.map(([code, probability], index) => {
        const x = AXIS_WIDTH + BAR_GAP / 2 + index * (BAR_WIDTH + BAR_GAP);
        const barHeight = Math.max(CHART_HEIGHT * probability, probability > 0 ? 1 : 0);
        const top = TOP_PADDING + CHART_HEIGHT - barHeight;
        const highlighted = inSet.has(code) || code === note.code;
        return (
          <g key={code}>
            <title>{`${code}: ${(probability * 100).toFixed(1)}%${inSet.has(code) ? " (in the 90% code set)" : ""}`}</title>
            <rect fill="transparent" height={CHART_HEIGHT + LABEL_HEIGHT} width={BAR_WIDTH + BAR_GAP} x={x - BAR_GAP / 2} y={TOP_PADDING} />
            <rect
              className={highlighted ? "fill-blue-600 dark:fill-blue-400" : "fill-blue-200 dark:fill-blue-900"}
              height={barHeight}
              rx={Math.min(4, barHeight / 2)}
              width={BAR_WIDTH}
              x={x}
              y={top}
            />
            {code === note.code && (
              <text className="fill-neutral-800 text-[10px] font-semibold dark:fill-neutral-200" textAnchor="middle" x={x + BAR_WIDTH / 2} y={top - 5}>
                {percent(probability)}
              </text>
            )}
            <text
              className={`text-[11px] ${code === note.code ? "fill-neutral-900 font-semibold dark:fill-neutral-100" : "fill-current"}`}
              textAnchor="middle"
              x={x + BAR_WIDTH / 2}
              y={TOP_PADDING + CHART_HEIGHT + 15}
            >
              {code}
            </text>
          </g>
        );
      })}
      <line className="stroke-neutral-400 dark:stroke-neutral-600" strokeWidth={1} x1={AXIS_WIDTH} x2={width} y1={y(0)} y2={y(0)} />
    </svg>
  );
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
