// Grades the hearing on sentences somebody else wrote down with their meaning (phrases.*.json): good, bad, odd, or passed on.
import { load, uciToSan } from '../../../core/board';
import { askBoard, fearBoard, planBoard } from '../judge';
import { hear } from './hear';
import type { Heard, Hearing } from './types';
import { earAt } from './scenes';

export interface Phrase { id: string; at: string; text: string; means: Means; sure: 'clear' | 'fair' | 'open'; or?: Means }
interface Means { kind: string; mind?: string; move?: string; on?: 'plan' | 'fear' | 'after'; moves?: string[]; about?: string; style?: string; then?: Means; yes?: boolean }

/** good: sure and right. bad: sure, wrong, and it moves the lesson. odd: sure and wrong, but nothing is lost. on: not sure, so it is passed on. */
export type Grade = 'good' | 'bad' | 'odd' | 'on';

const DOES: Record<string, string[]> = { wait: ['wait'], repeat: ['repeat'], show: ['show'], skip: ['skip', 'next'], next: ['next', 'skip', 'more'], hint: ['hint'] };
/** What moves the lesson when it is taken for that. */
const moves = (h: Heard): boolean => h.kind === 'mind' || h.kind === 'move' || h.kind === 'guess' || h.kind === 'unsure' || h.kind === 'notThat' || (h.kind === 'do' && /^(show|skip|next|test|more|better)$/.test(h.what));

function fits(h: Heard, m: Means, fen: { plan: string | null; fear: string | null; after: string; here: string | null }): boolean | 'move' {
  const san = (f: string | null, u: string | undefined): string | null => (f && u ? uciToSan(f, u) : null);
  switch (m.kind) {
    case 'answer': {
      if (m.yes !== undefined) return h.kind === 'guess' && h.yes === m.yes;
      if (m.mind) {
        if (h.kind !== 'mind' || h.mind !== m.mind) return false;
        const got = m.on === 'after' ? h.reply : h.uci;
        // a move it names must be the right one; one it does not name is no fault
        if (got && m.move && san(m.on === 'after' ? fen.after : m.on === 'fear' ? fen.fear : fen.plan, got) !== m.move) return 'move';
        return true;
      }
      return h.kind === 'move' && san(fen.here, h.uci) === m.move;
    }
    // only the piece is as good: he is asked where it goes
    case 'several': return (h.kind === 'which' && h.moves.map((u) => san(fen.here, u)).every((x) => m.moves!.includes(x ?? ''))) || (h.kind === 'piece' && m.moves!.every((x) => x.startsWith(h.piece.toUpperCase())));
    case 'notsure': return h.kind === 'unsure' || (h.kind === 'mind' && h.mind === 'forgot');
    case 'illegal': return h.kind === 'impossible';
    case 'style': return h.kind === 'style' && h.style === m.style;
    case 'undo': return h.kind === 'notThat';
    // three of his questions have a button of their own
    case 'ask': return h.kind === 'ask' || (h.kind === 'do' && ((h.what === 'practise' && /practi/.test(m.about ?? '')) || (h.what === 'tell' && /how to|next time/.test(m.about ?? '')) || (h.what === 'better' && /should have|better/.test(m.about ?? ''))));
    case 'talk': return h.kind === 'social';
    case 'unclear': return h.kind === 'lost';
    default: return h.kind === 'do' && (DOES[m.kind] ?? []).includes(h.what);
  }
}

/** `asked`: what it only guessed counts too ("Do you mean this?"). */
export function grade(p: Phrase, asked = false): { grade: Grade; got: Hearing } {
  const ear = earAt(p.at);
  const got = hear(p.text, ear);
  const m = ear.m!;
  const here = ear.stage === 'find' ? askBoard(m) : ear.stage === 'show' ? (ear.fear ? fearBoard(m) : planBoard(m)) : null;
  const fen = { plan: planBoard(m), fear: fearBoard(m), after: askBoard(m), here };
  if (!got.sure && !(asked && got.heard.kind !== 'lost')) return { grade: 'on', got };
  const x = [p.means, ...(p.or ? [p.or] : [])].map((k) => fits(got.heard, k, fen));
  if (x.includes(true)) return { grade: 'good', got };
  // the meaning is right and only the move beside it is not: the coach would show the wrong move
  if (x.includes('move')) return { grade: 'bad', got };
  return { grade: moves(got.heard) ? 'bad' : 'odd', got };
}

export function counts(ps: Phrase[]): Record<Grade, number> {
  const n: Record<Grade, number> = { good: 0, bad: 0, odd: 0, on: 0 };
  for (const p of ps) n[grade(p).grade]++;
  return n;
}

/** For looking at one half while building: a line per sentence that is not good. */
export function report(ps: Phrase[], want: Grade[] = ['bad', 'odd']): string {
  return ps.flatMap((p) => {
    const { grade: g, got } = grade(p);
    if (!want.includes(g)) return [];
    const ear = earAt(p.at);
    const m = ear.m!;
    const say = (u?: string): string => (u ? [planBoard(m), fearBoard(m), askBoard(m), m.fenBefore, m.fenAfter].map((f) => (f && load(f) ? uciToSan(f, u) : null)).find(Boolean) ?? u : '');
    const h = got.heard as unknown as Record<string, unknown>;
    const short = Object.entries(h).filter(([k]) => k !== 'fen').map(([k, v]) => (/^(uci|reply)$/.test(k) ? `${k}:${say(v as string)}` : k === 'moves' ? `moves:${(v as string[]).map(say)}` : k === 'kind' ? v : `${k}:${v}`)).join(' ');
    const mean = (x: Means): string => Object.entries(x).map(([k, v]) => (k === 'kind' ? v : `${k}:${typeof v === 'object' && !Array.isArray(v) ? mean(v as Means) : v}`)).join(' ');
    return [`${g.toUpperCase().padEnd(4)} ${p.id} ${p.at} [${p.sure}] "${p.text}"\n       meant ${mean(p.means)}${p.or ? ` OR ${mean(p.or)}` : ''}\n       heard ${got.sure ? '' : '(not sure) '}${short}`];
  }).join('\n');
}
