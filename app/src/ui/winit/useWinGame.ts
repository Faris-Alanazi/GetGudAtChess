// Plays one game on "Win it": his moves, the engine that judges each of them, and the bot's answers. Two engines work side
// by side (the judge and the bot), so he waits for one of them at most. Leaving the page throws the game away; a result is
// saved the moment a game stops, and once more when he takes the move back and ends it better.
import { useEffect, useRef, useState } from 'react';
import { EnginePool, botMove } from '../../core';
import { evenLevel } from '../../eval';
import type { WinResult, WinTask } from '../../trainer/winit';
import { enough } from '../../trainer/winit';
import { playSound } from '../board/sounds';
import { sleep, turnOf } from '../play/helpers';
import { useOpponentsLoss } from '../play/useOpponentsLoss';
import { begin, fenOf, isHisTurn, judgeMove, resultOf, stopHere, stopOf, takeBack, withAnswer, withMove, type WinPlay, type WinStop } from './game';

/** The defender in the mates and stalemates looks at this many positions: it defends as well as it can. */
const DEFENDER_NODES = 200_000;
/** The bot never answers faster than this: he should see his own move first. */
const PAUSE_MS = 600;

export interface WinGame {
  play: WinPlay;
  fen: string;
  /** What he waits for: the bot's move, or the engine's longer look at his own. */
  busy: 'bot' | 'engine' | null;
  hisTurn: boolean;
  /** The game is decided: he may end it with "That's enough". */
  canEnd: boolean;
  error: string | null;
  move(uci: string): boolean;
  end(): void;
  takeBack(): void;
  /** After a problem with the engine: ask it again. */
  retry(): void;
}

export function useWinGame(task: WinTask, save: (r: WinResult) => Promise<void>): WinGame {
  // in his own games the bot plays like the people he meets, or at the easiest level while nobody knows how they play
  const level = evenLevel(useOpponentsLoss()) ?? 1;
  const [play, setPlay] = useState<WinPlay>(begin);
  const [busy, setBusy] = useState<WinGame['busy']>(null);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const pool = useRef<EnginePool | null>(null);
  /** Raised by everything that makes an answer on its way worthless. */
  const run = useRef(0);
  useEffect(() => {
    pool.current = new EnginePool(2);
    return () => {
      run.current++;
      pool.current?.terminate();
      pool.current = null;
    };
  }, []);

  function finish(p: WinPlay, stop: WinStop) {
    run.current++;
    const done = stopHere(p, stop);
    setPlay(done);
    setBusy(null);
    const result = resultOf(task, startedAt.current, done, Date.now());
    if (result) void save(result);
    // a moment after the last move's own sound
    window.setTimeout(() => playSound(stop.won ? 'win' : 'missed'), 450);
  }

  /** His winning chance in a position, by a look of `nodes` positions. */
  async function chance(fen: string, nodes: number): Promise<number> {
    const [best] = await pool.current!.analyse(fen, { nodes, multipv: 1 });
    if (!best) return 50;
    return turnOf(fen) === task.color ? best.win : 100 - best.win;
  }
  const answer = async (fen: string): Promise<string> =>
    task.kind === 'game' ? botMove(pool.current!, fen, level) : (await pool.current!.analyse(fen, { nodes: DEFENDER_NODES, multipv: 1 }))[0].uci;

  async function reply(p: WinPlay) {
    const mine = ++run.current;
    const live = () => mine === run.current;
    const fen = fenOf(task.fen, p);
    setError(null);
    setBusy('bot');
    try {
      const wait = sleep(PAUSE_MS);
      const theirs = answer(fen);
      theirs.catch(() => {}); // told below, or worthless by then
      let judged = p;
      // a basic mate needs no judge: only a stalemate, a lost piece or fifty moves can spoil it
      if (task.kind !== 'mate') {
        const word = await judgeMove(task.fen, p, chance, () => { if (live()) setBusy('engine'); });
        if (!live()) return;
        judged = withAnswer(p, word.chance);
        if (word.slip) return finish(judged, { won: false, how: 'gone', ...word.slip });
        setBusy('bot');
      }
      const uci = await theirs;
      await wait;
      if (!live()) return;
      const next = withMove(task.fen, judged, uci);
      if (!next) throw new Error('The bot has no move here.');
      const stop = stopOf(task.fen, next, task.color);
      if (stop) return finish(next, stop);
      setPlay(next);
      setBusy(null);
    } catch (e) {
      if (!live()) return;
      setBusy(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const hisTurn = isHisTurn(play) && !busy;
  const canEnd = task.kind === 'game' && hisTurn && enough(play.after);
  return {
    play, busy, hisTurn, canEnd, error,
    fen: fenOf(task.fen, play),
    move(uci) {
      const next = hisTurn ? withMove(task.fen, play, uci) : null;
      if (!next) return false;
      setPlay(next);
      const stop = stopOf(task.fen, next, task.color);
      if (stop) finish(next, stop);
      else void reply(next);
      return true;
    },
    end() {
      if (canEnd) finish(play, { won: true, how: 'enough' });
    },
    takeBack() {
      run.current++;
      setBusy(null);
      setError(null);
      setPlay(takeBack(play));
    },
    retry() {
      if (!play.stop && !isHisTurn(play)) void reply(play);
    },
  };
}
