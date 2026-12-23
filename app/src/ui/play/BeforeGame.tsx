// What the Play page shows before a game, as wide as every other page: the set-up (the kind of game, then its settings),
// the note about a paused game, and the reason when a game cannot go on here. What the choices mean: setup.ts.
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, Pause, Play, Plus, Swords, type LucideIcon } from 'lucide-react';
import { STYLES, isStyle } from '../../coach/brain/talk';
import { BOT_LEVELS } from '../../core';
import { botWords } from '../../eval';
import { useApp, type GoneWhy } from '../../store/useApp';
import { Board } from '../board/Board';
import { Button, Card, Segmented, Tile } from '../kit';
import { turnOf } from './helpers';
import { KIND_NAME, pausedRow, restoreGame, type PausedGame, type PlayMode } from './paused';
import { TIMES, customTime, timeOf, timeWords, type SetupChoice, type startFrom } from './setup';

const KINDS: { mode: PlayMode; icon: LucideIcon; what: string }[] = [
  { mode: 'normal', icon: Swords, what: 'With a clock. Nobody helps you.' },
  { mode: 'safety', icon: GraduationCap, what: 'No clock. He stops you at a mistake and talks with you.' },
];

// ----- the set-up -----

export function Setup({ choice, theirs, from, onChange, onStart }: {
  choice: SetupChoice;
  /** How well the people he meets play: it names the bot's levels (eval/botMatch.ts). */
  theirs: number | null;
  /** Where the game starts (setup.ts): the normal start, or the position of the link. */
  from: ReturnType<typeof startFrom>;
  onChange: (p: Partial<SetupChoice>) => void;
  onStart: () => void;
}) {
  const coachStyle = useApp((s) => s.settings.coachStyle);
  const saveSettings = useApp((s) => s.saveSettings);
  const withCoach = choice.mode === 'safety';
  const style = STYLES.find((x) => x.id === (isStyle(coachStyle) ? coachStyle : 'straight'))!;
  const bot = botWords(choice.level, theirs);
  return (
    <>
      {from.note && <Card className="border-warn/40"><p className="text-sm text-warn">{from.note}</p></Card>}
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Kind of game">
        {KINDS.map((k) => (
          <Tile key={k.mode} icon={k.icon} title={KIND_NAME[k.mode]} status={k.what} on={choice.mode === k.mode} onClick={() => onChange({ mode: k.mode })} />
        ))}
      </div>
      <Card>
        <div className="flex flex-col gap-5 md:flex-row">
          {from.custom && (
            <div className="w-52 shrink-0" data-start-position>
              <Board picture fen={from.fen} orientation={choice.color === 'black' ? 'black' : 'white'} movable="none" />
              <p className="mt-2 text-sm text-muted">The game starts here.<br />{turnOf(from.fen) === 'white' ? 'White' : 'Black'} moves first.</p>
            </div>
          )}
          <div className="grid min-w-0 flex-1 content-start gap-x-3 gap-y-5 md:grid-cols-2">
            <Field name="You play">
              <Segmented
                wide label="You play" value={choice.color} onChange={(v) => onChange({ color: v })}
                options={[{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }, { value: 'random', label: 'Random' }]}
              />
            </Field>
            {withCoach ? (
              <Field name="How the coach talks" means={style.what}>
                <Segmented
                  wide label="How the coach talks" value={style.id} onChange={(v) => void saveSettings({ coachStyle: v })}
                  options={STYLES.map((x) => ({ value: x.id, label: x.name }))}
                />
              </Field>
            ) : (
              <Field name="Time" means={choice.time === 'custom' ? <OwnTime choice={choice} onChange={onChange} /> : timeWords(timeOf(choice))}>
                <Segmented
                  wide label="Time" value={choice.time} onChange={(v) => onChange({ time: v })}
                  options={TIMES.map((t) => ({ value: t.id, label: t.label }))}
                />
              </Field>
            )}
            <Field name="Bot strength">
              <Segmented
                wide label="Bot strength" value={choice.level} onChange={(v) => onChange({ level: v })}
                options={BOT_LEVELS.map((b) => ({ value: b.level, label: String(b.level) }))}
              />
            </Field>
            {/* beside the numbers, as high as they are, so a long sentence moves nothing */}
            <p className="flex items-center text-sm text-muted md:min-h-12 md:self-end" data-level>
              <span><b className="text-ink">{bot.name}.</b> {bot.note}</span>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:col-span-2">
              <Button variant="primary" icon={Play} onClick={onStart} className="w-full sm:w-auto">Start the game</Button>
              {withCoach && <p className="text-sm text-muted">A game with the coach does not count in your progress.</p>}
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}

/** One setting: its name, the choices, and what the chosen one means. */
function Field({ name, means, children }: { name: string; means?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 text-sm text-muted">{name}</p>
      {children}
      {means && <div className="mt-1.5 flex min-h-7 flex-wrap items-center text-sm text-muted">{means}</div>}
    </div>
  );
}

/** His own time: the same sentence as for the others, with the two numbers to fill in. */
function OwnTime({ choice, onChange }: { choice: SetupChoice; onChange: (p: Partial<SetupChoice>) => void }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <NumberBox label="Minutes for each side" value={choice.customMin} onSet={(n) => onChange(customTime(n, choice.customInc))} />
      minute{choice.customMin === 1 ? '' : 's'} each, and
      <NumberBox label="Seconds more after every move" value={choice.customInc} onSet={(n) => onChange(customTime(choice.customMin, n))} />
      more second{choice.customInc === 1 ? '' : 's'} after every move.
    </span>
  );
}

/** A number he types. It is taken when he leaves the box; an empty box keeps the number it had. */
function NumberBox({ label, value, onSet }: { label: string; value: number; onSet: (n: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      inputMode="numeric" maxLength={3} aria-label={label} value={typed ?? value}
      onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))}
      onBlur={() => {
        if (typed) onSet(Number(typed));
        setTyped(null);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      className="h-7 w-12 rounded-lg border border-line bg-bg text-center text-sm text-ink tabular"
    />
  );
}

// ----- while a game is paused -----

/** Go on with the paused game, or start a new one (the paused one stays in My games). */
export function PausedNote({ games, onContinue, onNew }: { games: PausedGame[]; onContinue: (p: PausedGame) => void; onNew: () => void }) {
  const p = games[0];
  const row = pausedRow(p, Date.now());
  const fen = useMemo(() => restoreGame(p)?.fen, [p]);
  const one = games.length === 1;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4" data-paused-note>
        {fen && <div className="w-44 shrink-0"><Board picture fen={fen} orientation={p.playerColor} movable="none" /></div>}
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold">{one ? 'You have a paused game' : `You have ${games.length} paused games`}</h2>
          {!one && <p className="mt-1 text-sm text-muted">The last one you played:</p>}
          <p className="mt-1 text-sm"><b>{row.against}</b>{row.kind && <span className="text-muted"> · {row.kind}</span>}</p>
          <p className="mt-1 text-sm text-muted">{row.side} · {row.moves} · last played {row.when}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon={Play} onClick={() => onContinue(p)}>Continue</Button>
            <Button icon={Plus} onClick={onNew}>Start a new game</Button>
          </div>
          <p className="mt-3 text-sm text-muted">A new game leaves {one ? 'this one' : 'them'} in <Link to="/games" className="underline">My games</Link>.</p>
        </div>
      </div>
    </Card>
  );
}

// ----- a game that cannot go on here -----

/** Why a game is not on the board here: another tab has it, ended it or deleted it. */
const ELSEWHERE: Record<GoneWhy | 'busy', { title: string; text: string }> = {
  busy: { title: 'This game is open in another tab', text: 'Go on with it there. A game is played in one tab at a time, so no move is lost.' },
  over: { title: 'This game was ended in another tab', text: 'It was finished or resigned there, so it is no longer played here.' },
  deleted: { title: 'This game was deleted in another tab', text: 'It is no longer played here.' },
  wiped: { title: 'Everything was deleted in another tab', text: 'This game was deleted too, so it is no longer played here.' },
};

export function Elsewhere({ why, onOk }: { why: GoneWhy | 'busy'; onOk: () => void }) {
  return (
    <Card title={ELSEWHERE[why].title} icon={Pause}>
      <p className="text-sm text-muted" data-elsewhere={why}>{ELSEWHERE[why].text}</p>
      <Button className="mt-4" onClick={onOk}>OK</Button>
    </Card>
  );
}

/** A paused game whose record is damaged. */
export function Broken({ onDelete, onLater }: { onDelete: () => void; onLater: () => void }) {
  return (
    <Card title="This paused game could not be opened" icon={Pause}>
      <p className="text-sm text-muted">One of its moves no longer plays. Delete it, then start a new game.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="danger" onClick={onDelete}>Delete it</Button>
        <Button onClick={onLater}>Not now</Button>
      </div>
    </Card>
  );
}
