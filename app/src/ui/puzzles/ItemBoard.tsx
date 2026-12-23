// One item on the board, in the same frame for every kind of practice: the study board's tools on the left (locked until
// the answer is out), the score bar, the board, and the panel with the question and, in its place, the answer. The panel
// ends where its words end, and its bar holds the buttons of the moment: the helps while he thinks, then the steps and
// the way on. The session asks with it (SessionScreen.tsx), the summary opens an item again with it (SummaryView.tsx).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import type { TrainerItem } from '../../trainer/types';
import { useApp } from '../../store/useApp';
import { ArrowKey } from '../board/ArrowKey';
import { badgeFor } from '../board/labels';
import { BoardFrame } from '../frame/BoardFrame';
import { PlayerBar } from '../frame/PlayerBar';
import { reveal } from '../frame/reveal';
import { PANEL_GOLD, PANEL_PART, SidePanel } from '../frame/SidePanel';
import { FrameworkSide, FrameworkUnder } from '../framework/Framework';
import { Badge } from '../kit';
import { useSessionKeys } from '../kit/keys';
import { StudyEvalBar, StudyLines, StudyMoves, StudyRail, studyBar, useStudy, type Study } from '../study';
import { TapBoard } from '../train/TapBoard';
import { CHECKED_KEY } from '../train/vision/LookAnswer';
import { placeOf } from './address';
import { keyOf } from './keys';
import { AnswerPart, GamePart, Headline, LookPart, SafeAsk, askBar } from './panel';
import { isOver, type Act, type Play } from './play';
import { askingOf, shownOf, sideOf, soFarOf, type Known, type Sight } from './shown';
import { saveWords } from './words';

/** The bar under the board names the side to move only: no taken pieces. */
const NO_MATERIAL = { taken: [], plus: 0 };
/** A punishment is played out one move at a time, this long apart. */
const PLAY_OUT_MS = 900;

const NOTHING: Sight = {};
const squares = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];

/** A line that goes on by itself to its end; it stops for good as soon as he steps or plays himself. */
function usePlayOut(study: Study, on: boolean, id: number) {
  const mine = useRef<{ id: number; at: number } | null>(null);
  const { at, astray, steps } = study;
  useEffect(() => {
    if (!on) { mine.current = null; return; }
    if (mine.current?.id !== id) mine.current = { id, at };
    if (mine.current.at !== at || astray) { mine.current.at = -1; return; }
    if (at >= steps.length) return;
    const t = window.setTimeout(() => {
      mine.current = { id, at: at + 1 };
      study.go(at + 1);
    }, PLAY_OUT_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, id, at, astray, steps.length]);
}

export function ItemBoard({ item, play, n, title, badge, right, head, tags = [], helps = false, next, onAct = () => {} }: {
  item: TrainerItem;
  play: Play;
  /** Its number in the sitting: a new one gets a fresh board, so it starts without a sound. */
  n: number;
  title: string;
  badge?: string;
  right?: ReactNode;
  head?: ReactNode;
  /** "From your game", "Missed before": at the right end under the board. */
  tags?: string[];
  /** "Hint" and "Show the answer" (a rush has neither). */
  helps?: boolean;
  /** The gold button once the answer is out (`back`: it leads back, not on). */
  next: { label: string; back?: boolean; onClick: () => void };
  onAct?: (a: Act) => void;
}) {
  const over = isOver(play);
  const side = sideOf(play);
  // what he chose to look at belongs to this item only
  const [chosen, setChosen] = useState<{ n: number; sight: Sight }>({ n, sight: {} });
  const sight = chosen.n === n ? chosen.sight : NOTHING;
  const onSight = (s: Sight) => setChosen({ n, sight: s });

  // his own positions: the engine's saved line from there, and their answer to the move he played in the game
  const place = placeOf(item);
  const analysis = useApp((s) => (place ? s.analyses[place.gameId] : undefined));
  const ply = place?.ply;
  const known = useMemo<Known>(() => ({
    pv: analysis?.moves.find((m) => m.ply === ply)?.lines?.[0]?.pv,
    punish: analysis?.ledger.find((e) => e.ply === ply)?.refutation,
  }), [analysis, ply]);
  const shown = useMemo(() => (over ? shownOf(play, known, sight) : null), [over, play, known, sight]);
  const so = shown ? null : soFarOf(play);

  const study = useStudy({
    startFen: shown?.startFen ?? so!.startFen, line: shown?.line ?? so!.line, at: shown?.at ?? so!.line.length,
    bottom: side, open: over, why: shown?.why, marks: shown?.marks,
    // a move he missed: what was wrong with his own is the lesson, so Why? opens by itself
    whyStart: { item: n, open: over && play.kind === 'puzzle' && play.end === 'missed' },
    save: { label: saveWords(item), source: 'practice', ...(place ? { gameId: place.gameId, ply: item.kind === 'look' ? place.ply : Math.max(0, place.ply - 1) } : {}) },
  });
  usePlayOut(study, !!shown?.playOut, n);
  // the question and the verdict are at the top of the panel: into view, wherever he had scrolled
  useEffect(() => reveal('*'), [n, over]);

  // ----- the one gold button: Next once the answer is out; for board vision it checks first -----
  const looking = play.kind === 'look' && !over ? play.round : null;
  const gold = over ? { label: next.label, on: true, press: next.onClick }
    : !looking ? { label: 'Next', on: false, press: () => {} }
      : {
        label: looking.phase === 'checked' ? 'Next look' : looking.picked.length ? `Check (${looking.picked.length})` : 'Nothing: check',
        on: looking.phase !== 'move', press: () => onAct({ type: 'check' }),
      };
  const GoldIcon = looking && looking.phase !== 'checked' ? Check : over && next.back ? ArrowLeft : ArrowRight;
  const goldButton = (
    <button type="button" className={PANEL_GOLD} disabled={!gold.on} onClick={gold.press} title="Enter or the space bar" data-gold>
      <GoldIcon size={16} aria-hidden /> {gold.label}
    </button>
  );
  useSessionKeys((key) => {
    const k = keyOf(key, play, helps);
    if (!k || (k === 'gold' && !gold.on)) return false;
    if (k === 'gold') gold.press();
    else onAct(k);
    return true;
  });

  // ----- the board: the study board once the answer is out; before that only what he may see and move -----
  const asking = over ? null : askingOf(play);
  const mark = asking?.wrong ? badgeFor(asking.wrong, 'blunder')
    : shown?.badge && study.at === shown.at && !study.astray ? badgeFor(shown.badge.square, shown.badge.mark) : null;
  const board = (
    <TapBoard
      key={n}
      {...study.board}
      {...(asking ? {
        fen: asking.fen, lastMove: asking.last ? squares(asking.last) : undefined, movable: asking.movable, shapes: asking.shapes,
        onMove: (from: string, to: string, promotion?: string) => onAct({ type: 'move', uci: from + to + (promotion ?? '') }),
      } : {})}
      highlights={asking?.squares}
      badge={mark}
      tappable={looking?.phase === 'ask'}
      onTap={(square) => onAct({ type: 'tap', square })}
    />
  );

  // ----- under the board: whose move it is (find the move says it in its question), then what the colours mean; at the
  // right end, while he thinks, where the item is from (then the panel tells what he played there) -----
  const arrows = shown && !study.astray && !study.why.open ? shown.marks?.(study.at) ?? [] : [];
  const under = play.kind === 'look'
    ? (play.round.phase === 'checked' ? <span className="text-sm text-muted">{CHECKED_KEY}</span>
      : <span className="text-sm text-warn" role="status">{play.round.note}</span>)
    : asking ? play.kind === 'safe' && <PlayerBar color={asking.turn} name={`${asking.turn === 'white' ? 'White' : 'Black'} to move`} material={NO_MATERIAL} />
      : <ArrowKey colours={arrows.map((s) => s.brush)} />;

  return (
    <BoardFrame
      rail={<StudyRail study={study} locked="Opens when the answer is out" />}
      evalBar={<StudyEvalBar study={study} />}
      top={null}
      bottom={(
        <div className="flex w-full min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">{under}</div>
          {!over && tags.length > 0 && <div className="flex shrink-0 gap-1.5">{tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>}
        </div>
      )}
      onWheelStep={study.wheel}
      board={board}
      side={(
        <SidePanel
          title={title}
          badge={badge && <Badge>{badge}</Badge>}
          right={right}
          head={head}
          // the line of the answer; board vision asks about one move only, so its list begins with his own tries
          moves={over && (play.kind !== 'look' || study.astray) ? <StudyMoves study={study} /> : undefined}
          note={!over && play.kind === 'puzzle' && play.hint ? <span className="text-muted">The piece on the green square moves. After a hint this one comes back.</span> : undefined}
          controls={studyBar(study, over ? goldButton : askBar(play, helps, onAct, goldButton))}
        >
          <div className={PANEL_PART} data-item>
            <Headline play={play} sight={sight} />
            {play.kind === 'look' ? <LookPart play={play} sight={sight} onSight={onSight} />
              : over ? <AnswerPart item={item} play={play} pv={known.pv} />
                : play.kind === 'safe' ? <SafeAsk play={play} /> : null}
            {over && <GamePart item={item} play={play} sight={sight} onSight={onSight} />}
          </div>
          <StudyLines study={study} />
          {/* the list "Before every move" helps him think; once the answer is out only the question that finds it is named (AnswerPart) */}
          {play.kind === 'puzzle' && !over && (
            <div className="px-3 py-2">
              <FrameworkSide />
              <FrameworkUnder />
            </div>
          )}
        </SidePanel>
      )}
    />
  );
}
