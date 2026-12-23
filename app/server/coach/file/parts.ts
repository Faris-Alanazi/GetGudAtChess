// The frame of the player file: a list of parts, the most important first. When it gets too long, whole parts are left out from
// the end, never half a line, and a last line says which ones.

export interface FilePart {
  title: string;
  /** None: there is nothing to say yet, and the part is not in the file. */
  lines: string[];
}

const textOf = (p: FilePart): string => `## ${p.title}\n${p.lines.join('\n')}`;

export function fitted(parts: FilePart[], most: number): string {
  const all = parts.filter((p) => p.lines.length);
  for (let n = all.length; ; n--) {
    const out = all.slice(n);
    const text = [...all.slice(0, n).map(textOf), ...(out.length ? [`(Left out here to keep this file short: ${out.map((p) => p.title).join('; ')}.)`] : [])].join('\n\n');
    if (text.length <= most || n <= 1) return text;
  }
}

/** A day as every line of the file writes it. Never "yesterday": a talk can go on over days, and its file stays as it was. */
export const dayText = (t: number): string => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const MODE_NAME = { rapid: 'Rapid', blitz: 'Blitz', bullet: 'Bullet', daily: 'Daily' } as const;

/** "1 game", "3 games" */
export const some = (n: number, what: string): string => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`;

/** A text of somebody else (a summary, what he said), at most this long: to the end of a sentence when there is one, else of a word. */
export function shortened(text: string, most: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= most) return t;
  const cut = t.slice(0, most);
  const end = Math.max(...['. ', '? ', '! '].map((x) => `${cut} `.lastIndexOf(x)));
  if (end >= most / 3) return cut.slice(0, end + 1);
  return `${cut.slice(0, Math.max(1, cut.lastIndexOf(' '))).replace(/[,;:]$/, '')}…`;
}
