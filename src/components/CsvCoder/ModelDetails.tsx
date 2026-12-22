import * as Plot from "@observablehq/plot";
import { useEffect, useRef, useState } from "preact/hooks";
import { codingOptions } from "../../data/codingOptions";
import type {
  BoundaryEdit, IdeaShare, ModelCoding, ModelNote, ShapleyNote, SimilarQuestion } from "./utils";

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

const TOOLTIP_ROOM = 180;
const WEAK_TOTAL = 0.5;

function placeTooltip(event: { currentTarget: HTMLElement }) {
  const word = event.currentTarget.getBoundingClientRect();
  const box = (event.currentTarget.closest("[data-question-text]") ?? event.currentTarget.parentElement)!.getBoundingClientRect();
  const middle = (word.left + word.right) / 2;
  event.currentTarget.dataset.tip = middle - box.left < TOOLTIP_ROOM ? "start" : box.right - middle < TOOLTIP_ROOM ? "end" : "center";
}

const TOOLTIP_PLACE =
  "left-1/2 -translate-x-1/2 group-data-[tip=start]:left-0 group-data-[tip=start]:translate-x-0 group-data-[tip=end]:left-auto group-data-[tip=end]:right-0 group-data-[tip=end]:translate-x-0";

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
              onMouseEnter={placeTooltip}
              style={{ backgroundColor: shade(value, largest), boxShadow: `0 0 0 2px ${shade(value, largest)}` }}
            >
              {text}
              <span
                className={`pointer-events-none absolute bottom-full z-20 mb-1.5 hidden whitespace-nowrap ${TOOLTIP_PLACE} rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block dark:bg-neutral-100 dark:text-neutral-900`}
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
  canOpen,
  measure = (value) => `similarity ${value.toFixed(2)}`,
}: {
  title: string;
  items: SimilarQuestion[];
  onOpen?: (text: string) => void;
  canOpen?: (text: string) => boolean;
  measure?: (value: number) => string;
}) {
  if (items.length === 0) return null;
  return (
    <span className="grid content-start gap-1.5">
      <span className="text-xs font-semibold uppercase text-neutral-500 dark:text-neutral-500">{title}</span>
      {items.map(({ text, code, detail, similarity }) => {
        const source = detail === "model" ? "Model's code" : detail === "human" ? "Human code" : `Human code, ${detail}`;
        const tip = similarity === null ? source : `${source} · ${measure(similarity)}`;
        const body = (
          <>
            <span
              className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${
                detail === "model"
                  ? "border border-dashed border-neutral-400 text-neutral-600 dark:border-neutral-500 dark:text-neutral-300"
                  : "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
              }`}
            >
              {code || "NA"}
            </span>
            <span className="line-clamp-2 text-sm leading-5 text-neutral-700 dark:text-neutral-300">{text}</span>
            <span
              className={`pointer-events-none absolute bottom-full z-20 mb-1.5 hidden w-max max-w-xs rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block dark:bg-neutral-100 dark:text-neutral-900 ${TOOLTIP_PLACE}`}
              role="tooltip"
            >
              {tip}
            </span>
          </>
        );
        return onOpen && (canOpen?.(text) ?? true) ? (
          <button
            className="group relative flex items-start gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-white dark:hover:bg-neutral-900"
            data-similarity={similarity ?? undefined}
            key={text}
            onClick={() => onOpen(text)}
            onMouseEnter={placeTooltip}
            type="button"
          >
            {body}
          </button>
        ) : (
          <span
            className="group relative flex items-start gap-2 px-1.5 py-1"
            data-similarity={similarity ?? undefined}
            key={text}
            onMouseEnter={placeTooltip}
          >
            {body}
          </span>
        );
      })}
    </span>
  );
}

function covers(idea: IdeaShare, word: number) {
  return idea.spans.some(([start, end]) => start <= word && word < end);
}

function wordValues(shapley: ShapleyNote, count: number) {
  const values = Array.from({ length: count }, () => 0);
  for (const idea of shapley.ideas) {
    const covered = values.map((_, word) => word).filter((word) => covers(idea, word));
    for (const word of covered) values[word] += idea.logOdds / covered.length;
  }
  return values;
}

function percent(share: number) {
  return `${share >= 0 ? "" : "−"}${Math.round(100 * Math.abs(share))}%`;
}

export function IdeaWords({
  note,
  shapley,
  question,
  active,
}: {
  note: ModelNote;
  shapley: ShapleyNote;
  question: string;
  active: number | null;
}) {
  const bounds = wordBounds(question);
  const values = wordValues(shapley, bounds.length);
  const largest = Math.max(...values.map(Math.abs), 1e-9);
  const rival = shapley.rival ?? "other codes";
  const pieces: { text: string; word: number | null }[] = [];
  let cursor = 0;
  bounds.forEach(([start, end], word) => {
    if (start > cursor) pieces.push({ text: question.slice(cursor, start), word: null });
    pieces.push({ text: question.slice(start, end), word });
    cursor = end;
  });
  if (cursor < question.length) pieces.push({ text: question.slice(cursor), word: null });
  return (
    <>
      {pieces.map(({ text, word }, index) => {
        if (word === null || values[word] === 0) return <span key={index}>{text}</span>;
        const ideas = shapley.ideas.filter((idea) => covers(idea, word));
        const highlighted = active !== null && covers(shapley.ideas[active], word);
        const dimmed = active !== null && !highlighted;
        return (
          <span
            className={`group relative cursor-default rounded-sm [box-decoration-break:clone] transition-opacity ${
              highlighted ? "outline-2 outline-neutral-800 dark:outline-neutral-100" : "hover:outline-2 hover:outline-neutral-400/60"
            } ${dimmed ? "opacity-40" : ""}`}
            data-shapley={values[word]}
            key={index}
            onMouseEnter={placeTooltip}
            style={{ backgroundColor: shade(values[word], largest), boxShadow: `0 0 0 2px ${shade(values[word], largest)}` }}
          >
            {text}
            <span
              className={`pointer-events-none absolute bottom-full z-20 mb-1.5 hidden w-max max-w-xs ${TOOLTIP_PLACE} rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block dark:bg-neutral-100 dark:text-neutral-900`}
              role="tooltip"
            >
              {ideas.map((idea) => (
                <span className="block" key={idea.idea}>
                  <span className="tabular-nums">{percent(idea.share)}</span> {idea.share >= 0 ? `for ${note.code}` : `for ${rival}`}: {idea.idea}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </>
  );
}

export function IdeaList({
  note,
  shapley,
  onActive,
}: {
  note: ModelNote;
  shapley: ShapleyNote;
  onActive: (index: number | null) => void;
}) {
  const largest = Math.max(...shapley.ideas.map(({ share }) => Math.abs(share)), 1e-9);
  const decisive = new Set(shapley.minimalSet);
  const [opened, setOpened] = useState<number | null>(null);
  const chosen = note.probabilities.find(([code]) => code === note.code)?.[1] ?? null;
  return (
    <span className="mt-4 grid gap-1.5 border-t border-stone-200 pt-3 dark:border-neutral-700">
      <span className="text-xs font-semibold uppercase text-neutral-500 dark:text-neutral-500">Ideas behind {note.code}</span>
      {shapley.ideas.map((idea, index) => (
        <span
          className="grid grid-cols-[5rem_3rem_1fr] items-start gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-white dark:hover:bg-neutral-900"
          data-idea={idea.idea}
          key={idea.idea}
          onMouseEnter={() => onActive(index)}
          onMouseLeave={() => onActive(null)}
        >
          <span className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
            <span
              className="block h-full rounded-full"
              style={{ width: `${(100 * Math.abs(idea.share)) / largest}%`, backgroundColor: idea.share >= 0 ? TOWARD : AWAY }}
            />
          </span>
          <span className="text-right font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">{percent(idea.share)}</span>
          <span className="leading-5 text-neutral-700 dark:text-neutral-300">
            {idea.concept && (
              <span className="mr-1.5 rounded bg-blue-50 px-1 py-0.5 text-[10px] font-semibold uppercase text-blue-800 dark:bg-blue-950/60 dark:text-blue-200" data-concept>
                {idea.concept}
              </span>
            )}
            {idea.idea}
            {decisive.has(idea.idea) && (
              <span className="ml-1.5 rounded bg-neutral-200 px-1 py-0.5 text-[10px] font-semibold uppercase text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200">
                decisive
              </span>
            )}
            {idea.without && (
              <button
                aria-expanded={opened === index}
                className="block text-left text-xs text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100"
                data-without={idea.without.code}
                onClick={() => setOpened(opened === index ? null : index)}
                type="button"
              >
                Without it:{" "}
                {idea.without.code === note.code ? (
                  <>
                    still <span className="font-semibold">{note.code}</span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-100">{idea.without.code}</span> {codeLabel(idea.without.code)}
                  </>
                )}
                , {note.code} {chosen === null ? "" : `${Math.round(chosen * 100)}% → `}
                {Math.round(idea.without.probability * 100)}%
                {idea.without.rival && idea.without.rivalBefore !== null && idea.without.rivalProbability !== null && (
                  <>
                    , {idea.without.rival} {Math.round(idea.without.rivalBefore * 100)}% → {Math.round(idea.without.rivalProbability * 100)}%
                  </>
                )}{" "}
                <span className="underline decoration-dotted">{opened === index ? "hide edit" : "see edit"}</span>
              </button>
            )}
            {idea.without && opened === index && (
              <span className="mt-1 block rounded border-l-2 border-stone-300 bg-white px-2 py-1 text-xs italic text-neutral-700 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
                {idea.without.question}
              </span>
            )}
          </span>
        </span>
      ))}
      {shapley.wording >= 0.25 && (
        <span className="px-1.5 text-xs text-neutral-500 dark:text-neutral-400" data-wording>
          How the question is worded carries {Math.round(shapley.wording * 100)}% of the effect; those ideas are not listed.
        </span>
      )}
      {shapley.ideas.reduce((total, idea) => total + Math.abs(idea.logOdds), 0) < WEAK_TOTAL && (
        <span className="px-1.5 text-xs text-neutral-500 dark:text-neutral-400" data-weak>
          None of these ideas moves the decision much; the shares divide a small effect.
        </span>
      )}
      {shapley.minimalSet.length > 0 && shapley.codeWithout && (
        <span className="px-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          Without the decisive {shapley.minimalSet.length === 1 ? "idea" : "ideas"}, the model would code it{" "}
          <span className="font-semibold text-neutral-700 dark:text-neutral-200">{shapley.codeWithout}</span> {codeLabel(shapley.codeWithout)}.
        </span>
      )}
    </span>
  );
}

function changedWords(original: string, edited: string) {
  const kept = new Set(original.toLowerCase().split(/\s+/));
  return edited.split(/(\s+)/).map((piece, index) =>
    /\S/.test(piece) && !kept.has(piece.toLowerCase()) ? (
      <mark className="rounded-sm bg-amber-100 px-0.5 text-neutral-900 dark:bg-amber-500/30 dark:text-neutral-50" key={index}>
        {piece}
      </mark>
    ) : (
      <span key={index}>{piece}</span>
    ),
  );
}

function BoundaryList({ edits, question }: { edits: BoundaryEdit[]; question: string }) {
  if (edits.length === 0) return null;
  return (
    <span className="mt-4 grid gap-1.5 border-t border-stone-200 pt-3 dark:border-neutral-700">
      <span className="text-xs font-semibold uppercase text-neutral-500 dark:text-neutral-500">Would be coded differently if</span>
      {edits.map((edit) => (
        <span
          className="group relative grid grid-cols-[4.5rem_1fr] gap-2 px-1.5 py-1 text-sm"
          data-boundary={edit.code}
          key={edit.code}
          onMouseEnter={placeTooltip}
        >
          <span className="font-mono text-xs text-neutral-600 dark:text-neutral-400">
            <span className="font-semibold text-neutral-800 dark:text-neutral-100">{edit.code}</span> {Math.round(edit.probability * 100)}%
          </span>
          <span className="leading-5 text-neutral-700 dark:text-neutral-300">{changedWords(question, edit.question)}</span>
          <span
            className={`pointer-events-none absolute bottom-full z-20 mb-1.5 hidden w-max max-w-xs rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block dark:bg-neutral-100 dark:text-neutral-900 ${TOOLTIP_PLACE}`}
            role="tooltip"
          >
            {edit.code} {codeLabel(edit.code)}
          </span>
        </span>
      ))}
    </span>
  );
}

export function Explanation({
  note,
  question,
  onOpenQuestion,
  canOpenQuestion,
}: {
  note: ModelNote;
  question: string;
  onOpenQuestion?: (text: string) => void;
  canOpenQuestion?: (text: string) => boolean;
}) {
  const [view, setView] = useState<"ideas" | "words">(note.shapley?.view ?? "ideas");
  useEffect(() => setView(note.shapley?.view ?? "ideas"), [note]);
  const [active, setActive] = useState<number | null>(null);
  const [focus, setFocus] = useState(0);
  const options = note.shapley ? [{ code: note.code, ideas: note.shapley.ideas }, ...note.shapley.alternatives] : [];
  const chosen = options[Math.min(focus, options.length - 1)];
  const shapley =
    note.shapley && chosen && focus > 0 ? { ...note.shapley, ideas: chosen.ideas, minimalSet: [], codeWithout: null } : note.shapley;
  const shownNote = chosen && focus > 0 ? { ...note, code: chosen.code } : note;
  const showIdeas = shapley !== null && (view === "ideas" || note.phrases.length === 0);
  return (
    <>
      {note.reason && <span className="mb-3 block text-sm leading-6 text-neutral-600 dark:text-neutral-400">{note.reason}</span>}
      {shapley && note.phrases.length > 0 && (
        <span className="mb-2 flex w-max rounded-md border border-stone-200 p-0.5 text-xs font-medium dark:border-neutral-700" role="group">
          {(["ideas", "words"] as const).map((option) => (
            <button
              aria-pressed={view === option}
              className={`rounded px-2 py-0.5 ${view === option ? "bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900" : "text-neutral-600 dark:text-neutral-400"}`}
              key={option}
              onClick={() => setView(option)}
              type="button"
            >
              {option === "ideas" ? "Ideas" : "Words"}
            </button>
          ))}
        </span>
      )}
      {showIdeas && options.length > 1 && (
        <span className="mb-2 flex w-max gap-1 text-xs font-medium" role="group">
          {options.map((option, index) => (
            <button
              aria-pressed={focus === index}
              className={`rounded border px-2 py-0.5 font-mono ${focus === index ? "border-neutral-800 bg-neutral-800 text-white dark:border-neutral-200 dark:bg-neutral-200 dark:text-neutral-900" : "border-stone-300 text-neutral-600 dark:border-neutral-600 dark:text-neutral-400"}`}
              data-focus={option.code}
              key={option.code}
              onClick={() => {
                setFocus(index);
                setActive(null);
              }}
              type="button"
            >
              {option.code}
            </button>
          ))}
        </span>
      )}
      {showIdeas ? (
        <IdeaWords active={active} note={shownNote} question={question} shapley={shapley} />
      ) : note.phrases.length > 0 ? (
        <ShadedWords note={note} question={question} />
      ) : (
        question
      )}
      {showIdeas && <IdeaList note={shownNote} onActive={setActive} shapley={shapley} />}
      {showIdeas && note.shapley && <BoundaryList edits={note.shapley.boundary} question={question} />}
      {(note.sameDay.length > 0 || note.coded.length > 0 || note.taught.length > 0) && (
        <span className="mt-4 grid gap-4 border-t border-stone-200 pt-3 dark:border-neutral-700 sm:grid-cols-2">
          <SimilarList canOpen={canOpenQuestion} items={note.sameDay} onOpen={onOpenQuestion} title="Similar today" />
          <SimilarList items={note.coded} title="Coded like" />
          <span className="sm:col-span-2">
            <SimilarList
              items={note.taught}
              measure={(share) => `${Math.round(share * 100)}% of the training pull toward ${note.code}`}
              title={`Likely learned ${note.code} from`}
            />
          </span>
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
