// The "Game report" card: shown at the start of a game (ply 0) on the review page. Both players' accuracy, the six
// kinds of move that matter (a count jumps to the next move of its kind), and a short story of the game: a lost one
// begins with the reason it was lost. The biggest lesson carries the shield tag "Safe?" when the move itself was not safe.
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Phase } from '../../contracts/types';
import { MIN_PHASE_MOVES } from '../../contracts/config';
import { thinkWords, type LongThink } from '../../eval/longThink';
import { infoOf } from '../board/labels';
import { MarkGlyph } from '../board/MarkGlyph';
import { SpotQuestion } from '../framework/SpotQuestion';
import { Badge, Card, cx } from '../kit';
import { ALL_KINDS, REPORT_KINDS, nextOf, type GameReport, type PhaseRow, type SideReport } from './gameReport';

const PHASE_NAME: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middle game', endgame: 'Endgame' };
const LINK_BTN = 'text-left text-sm text-accent hover:underline';

const rounded = (v: number | null) => (v === null ? '–' : String(Math.round(v)));

/** A part of the game with too few of a side's moves for a fair number: it shows "–" (gameReport.ts phasesOf). */
const tooFew = (v: number | null, n: number) => v === null && n > 0 && n < MIN_PHASE_MOVES;

/** One side's accuracy in one part of the game; a dash that says why when there were too few moves. */
function PhaseCell({ v, n }: { v: number | null; n: number }) {
  if (tooFew(v, n)) {
    return (
      <span className="text-center text-sm font-semibold tabular" title={`Only ${n} move${n === 1 ? '' : 's'} in this part: too few for a fair number`}>
        –
      </span>
    );
  }
  return <span className="text-center text-sm font-semibold tabular">{rounded(v)}</span>;
}

/** One side's accuracy: a big number, and chess.com's under it when the game came with one. */
function AccuracyTile({ side }: { side: SideReport }) {
  return (
    <div className="rounded-xl border border-line/70 bg-raised/50 px-2 py-1 text-center">
      <p className="text-2xl leading-8 font-bold tabular">{rounded(side.accuracy)}</p>
      {side.chessCom !== null && <p className="text-[11px] text-muted tabular">chess.com {side.chessCom.toFixed(1)}</p>}
    </div>
  );
}

/** His longest think, when several moves were equally good there; the move is a link. */
function Think({ t, onGo }: { t: LongThink; onGo: (ply: number) => void }) {
  const [before, move, after] = thinkWords(t);
  return (
    <p className="mt-1 text-sm text-muted tabular">
      {before}<button type="button" className={LINK_BTN} onClick={() => onGo(t.ply)}>{move}</button>{after}
    </p>
  );
}

export function GameReportCard({ report, youName, themName, youFirst, ply, phases, full, onFull, onGo }: {
  report: GameReport;
  youName: string;
  themName: string;
  /** The player's column first (left) or second. */
  youFirst: boolean;
  /** The move on the board, for "next of this kind": the game's own ply, like every ply of the report. */
  ply: number;
  /** Accuracy per part of the game for both sides, or null when the saved data does not hold it. */
  phases: PhaseRow[] | null;
  /** The full list (all ten kinds and the parts of the game) or the short one (six kinds). */
  full: boolean;
  onFull: (full: boolean) => void;
  /** Go to a move. `stay`: the report stays on screen (a count button, so its next click finds the next one). */
  onGo: (ply: number, stay?: boolean) => void;
}) {
  const cols: { side: SideReport; name: string; you: boolean }[] = [
    { side: report.you, name: youName, you: true },
    { side: report.them, name: themName, you: false },
  ];
  if (!youFirst) cols.reverse();

  // a count: in the kind's colour and a button when above 0, grey otherwise
  const count = (plies: number[], color: string, label: string) =>
    plies.length ? (
      <button
        type="button"
        onClick={() => onGo(nextOf(plies, ply), true)}
        title={`${label}: go to the next one`}
        aria-label={`${label}: ${plies.length}. Go to the next one`}
        className="mx-auto min-h-6 min-w-9 rounded-md px-2 text-base leading-6 font-bold tabular hover:bg-raised"
        style={{ color }}
      >
        {plies.length}
      </button>
    ) : (
      <span className="block text-center text-base text-muted tabular">0</span>
    );

  return (
    <Card className="shrink-0 p-3! sm:p-4!" title={report.head ?? 'Game report'}>
      <p className="-mt-1 text-sm tabular">{report.story}</p>
      {(report.turn || report.lesson) && (
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
          {report.turn && (
            <button type="button" className={LINK_BTN} onClick={() => onGo(report.turn!.ply)}>{report.head ? 'Go to' : 'Turning point:'} move {report.turn.moveNumber}</button>
          )}
          {report.lesson && (
            <button type="button" className={LINK_BTN} onClick={() => onGo(report.lesson!.ply)}>
              {report.lesson.aside ? 'Costliest move' : 'Biggest lesson, move'} {report.lesson.moveNumber}: {report.lesson.name.charAt(0).toLowerCase()}{report.lesson.name.slice(1)}
            </button>
          )}
          {report.lesson && <SpotQuestion spot={report.lesson.spot} />}
        </div>
      )}
      {report.think && <Think t={report.think} onGo={onGo} />}

      <div className="mt-2 grid grid-cols-[6.5rem_1fr_1.75rem_1fr] items-center gap-x-2 gap-y-0.5">
        <span />
        {cols.map((c, i) => (
          <span key={c.name + i} className={cx('flex min-w-0 items-center justify-center gap-1.5 text-sm font-medium', i === 1 && 'col-start-4')}>
            {c.you ? <Badge tone="info">You</Badge> : <span className="truncate" title={c.name}>{c.name}</span>}
          </span>
        ))}
        <span className="text-sm text-muted">Accuracy</span>
        <AccuracyTile side={cols[0].side} />
        <span />
        <AccuracyTile side={cols[1].side} />

        {(full ? ALL_KINDS : REPORT_KINDS).map((k) => {
          const info = infoOf(k);
          return (
            <div key={k} className="contents">
              <span className="text-sm">{info.name}</span>
              {count(cols[0].side.plies[k], info.color, `${cols[0].you ? 'Your' : 'Their'} ${info.name.toLowerCase()} moves`)}
              <span className="mx-auto flex h-5 w-5 items-center justify-center rounded-full" style={{ background: info.color, color: info.fg }} title={info.name}>
                <MarkGlyph info={info} size={12} />
              </span>
              {count(cols[1].side.plies[k], info.color, `${cols[1].you ? 'Your' : 'Their'} ${info.name.toLowerCase()} moves`)}
            </div>
          );
        })}

        {full && phases?.map((r) => {
          const vals = youFirst ? [r.you, r.them] : [r.them, r.you];
          const counts = youFirst ? [r.youMoves, r.themMoves] : [r.themMoves, r.youMoves];
          return (
            <div key={r.phase} className="contents">
              <span className="text-sm text-muted">{PHASE_NAME[r.phase]}</span>
              <PhaseCell v={vals[0]} n={counts[0]} />
              <span />
              <PhaseCell v={vals[1]} n={counts[1]} />
            </div>
          );
        })}
      </div>
      {full && phases?.some((r) => tooFew(r.you, r.youMoves) || tooFew(r.them, r.themMoves)) && (
        <p className="mt-1 text-xs text-muted">– = fewer than {MIN_PHASE_MOVES} moves in that part</p>
      )}
      <button type="button" aria-expanded={full} onClick={() => onFull(!full)} className="mt-1 inline-flex min-h-8 items-center gap-1 rounded-lg px-1 text-sm text-accent hover:underline">
        {full ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        {full ? 'Show less' : 'Show all'}
      </button>
    </Card>
  );
}

export default GameReportCard;
