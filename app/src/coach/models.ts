// The names of the Claude models he can choose from, in his words. The server says which ones there are (server/coach/models.ts).

const WORDS: Record<string, string> = {
  'claude-sonnet-5-6': 'Sonnet 5.6: the right one for almost everything',
  'claude-opus-5-6': 'Opus 5.6: thinks deepest, costs twice as much',
  'claude-haiku-5-5': 'Haiku 5.5: the quickest and cheapest',
};
/** A model this page has no words for yet goes by its own name: "claude-sonnet-6-1" is "Sonnet 6.1". */
export function modelWords(id: string): string {
  const x = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?$/.exec(id);
  return WORDS[id] ?? (x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? `.${x[3]}` : ''}` : id);
}
