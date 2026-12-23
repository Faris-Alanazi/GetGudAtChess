// What was said on the page since his last message here: the answers the app gives by itself, at once and without a model.
// The coach reads them, so that it knows them and does not say them again, and they stand in the saved talk.
export interface SaidLine { who: 'coach' | 'you'; text: string }

const MAX_LINES = 24;
const MAX_LETTERS = 400;

/** One line of plain text. Square brackets are the app's own mark in a message, so words that come from a page have none. */
export const plainLine = (text: string, max = MAX_LETTERS): string =>
  text.replace(/\s+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').trim().slice(0, max).trim();

export function readSaid(raw: unknown): SaidLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): SaidLine[] => {
    const l = (x ?? {}) as Record<string, unknown>;
    if ((l.who !== 'coach' && l.who !== 'you') || typeof l.text !== 'string') return [];
    const text = plainLine(l.text);
    return text ? [{ who: l.who, text }] : [];
  }).slice(-MAX_LINES);
}

const lines = (said: readonly SaidLine[]): string => said.map((l) => `${l.who === 'you' ? 'Player' : 'You (the coach)'}: ${l.text}`).join('\n');

export const saidNote = (said: readonly SaidLine[]): string => (said.length
  ? `[Said on the page before this] The app answered these at once, in your name and with checked facts. The player has read them: do not say them again.\n${lines(said)}`
  : '');
