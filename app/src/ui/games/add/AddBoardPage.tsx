// Add a game by playing its moves (/games/add/board): the shared board frame, as on the review (tools on the left, the
// board in the middle, the shared panel on the right). The player plays both sides from the normal start; the panel has
// the details (your side and the result are required), the moves, Undo and "Save this game". The game is saved in My
// games labelled "Added by hand", and the engine reviews it at once (never the coach).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { Repeat2, Save, Undo2 } from 'lucide-react';
import type { Color, Termination } from '../../../contracts/types';
import { useApp } from '../../../store/useApp';
import { reviewSoon } from '../../analyse/reviewSoon';
import { Board } from '../../board/Board';
import { BoardTools, RailButton } from '../../board/BoardTools';
import { playSound } from '../../board/sounds';
import { BoardFrame } from '../../frame/BoardFrame';
import { FullScreenTile } from '../../frame/FullScreenTile';
import { PlayerBar } from '../../frame/PlayerBar';
import { MovesPart } from '../../frame/MovesPart';
import { PANEL_BAR, PANEL_GOLD, PANEL_PART, SidePanel } from '../../frame/SidePanel';
import { materialOf } from '../../frame/material';
import { cx } from '../../kit';
import { GameDetails, useDetails } from './GameDetails';
import { detailsOf, manualRecord, type GameFacts } from './manualGame';
import type { PgnResult } from './readPasted';

interface BoardMove { ply: number; san: string; uci: string; fen: string }
/** How the game on the board ended, if it did: the result it gives, and in words. */
interface BoardEnd { result: PgnResult; ended: Termination; text: string }

export const NO_MOVES_YET = 'Play the moves of the game first.';

function endOf(c: Chess): BoardEnd | null {
  if (c.isCheckmate()) {
    const winner = c.turn() === 'w' ? 'Black' : 'White';
    return { result: winner === 'White' ? '1-0' : '0-1', ended: 'checkmate', text: `Checkmate. ${winner} wins.` };
  }
  if (c.isStalemate()) return { result: '1/2-1/2', ended: 'stalemate', text: 'Stalemate. A draw.' };
  if (c.isInsufficientMaterial()) return { result: '1/2-1/2', ended: 'insufficient', text: 'Not enough pieces left to checkmate. A draw.' };
  if (c.isThreefoldRepetition()) return { result: '1/2-1/2', ended: 'repetition', text: 'The same position came up three times. A draw.' };
  return null;
}

export default function AddBoardPage() {
  const navigate = useNavigate();
  const username = useApp((s) => s.settings.username);
  const addGames = useApp((s) => s.addGames);
  const chess = useRef(new Chess());
  const [moves, setMoves] = useState<BoardMove[]>([]);
  const [end, setEnd] = useState<BoardEnd | null>(null);
  const fen = moves.length ? moves[moves.length - 1].fen : DEFAULT_POSITION;
  const last = moves[moves.length - 1];
  const [orientation, setOrientation] = useState<Color>('white');
  const facts = useMemo<GameFacts>(() => (end ? { result: end.result } : {}), [end]);
  const { draft, set } = useDetails(facts, username);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const details = detailsOf(draft);

  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        flip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function onMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') {
    const c = chess.current;
    try {
      const mv = c.move({ from, to, promotion });
      setMoves((m) => [...m, { ply: m.length + 1, san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), fen: c.fen() }]);
      setEnd(endOf(c));
    } catch {
      playSound('error');
    }
  }

  function undo() {
    const c = chess.current;
    if (!c.undo()) return;
    setMoves((m) => m.slice(0, -1));
    setEnd(endOf(c));
  }

  async function save() {
    setTried(true);
    setProblem(null);
    if (!moves.length || typeof details === 'string') return;
    setSaving(true);
    try {
      const rec = manualRecord(
        { startFen: DEFAULT_POSITION, moves: moves.map((m) => ({ san: m.san })), ...(end ? { ended: end.ended } : {}) },
        details,
        { now: Date.now(), playerName: username.trim() || 'You' },
      );
      await addGames([rec]);
      reviewSoon([rec.id]);
      navigate(`/games/${encodeURIComponent(rec.id)}`);
    } catch (e) {
      setProblem(`The game could not be saved. ${e instanceof Error ? e.message : ''}`.trim());
      setSaving(false);
    }
  }

  // the bars: "You" on the side chosen, the opponent's name (or Opponent) on the other
  const material = materialOf(fen);
  const nameOf = (c: Color) => (!draft.side ? (c === 'white' ? 'White' : 'Black') : c === draft.side ? 'You' : draft.opponent.trim() || 'Opponent');
  const bar = (c: Color) => <PlayerBar color={c} name={nameOf(c)} you={draft.side === c} material={material[c]} />;
  const turn = chess.current.turn() === 'w' ? 'White' : 'Black';
  const why = !moves.length ? NO_MOVES_YET : typeof details === 'string' ? details : null;

  const rail = (
    <BoardTools rail>
      <RailButton icon={<Repeat2 size={17} />} name="Flip" keyHint="F" title="Flip the board (F)" onClick={flip} />
      <FullScreenTile />
    </BoardTools>
  );

  const panel = (
    <SidePanel
      back={{ to: '/games/add', label: 'Add a game' }}
      title="Play the moves of a game"
      moves={<MovesPart moves={moves.map((m) => ({ ply: m.ply, san: m.san }))} current={last?.ply ?? 0} onSelect={() => {}} />}
      note={(problem || (tried && why)) && <p className="text-bad">{problem ?? why}</p>}
      controls={(
        <>
          {moves.length > 0 && <button type="button" className={PANEL_BAR} onClick={undo}><Undo2 size={15} aria-hidden /> Undo</button>}
          <button type="button" className={cx(PANEL_GOLD, 'flex-[2]')} disabled={saving} onClick={() => void save()}><Save size={15} aria-hidden /> Save this game</button>
        </>
      )}
    >
      <div className={PANEL_PART} data-status>
        <p className="text-sm">
          {end ? <b>{end.text}</b> : <>Play both sides, from the first move. <span className="text-muted">{turn} to move.</span></>}
        </p>
      </div>
      <div className="p-3">
        <GameDetails value={draft} onChange={set} />
      </div>
    </SidePanel>
  );

  return (
    <BoardFrame
      rail={rail}
      top={bar(orientation === 'white' ? 'black' : 'white')}
      bottom={bar(orientation)}
      board={
        <Board
          fen={fen} orientation={orientation} movable={end?.ended === 'checkmate' || end?.ended === 'stalemate' ? 'none' : 'both'}
          onMove={onMove} lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
        />
      }
      side={panel}
    />
  );
}
