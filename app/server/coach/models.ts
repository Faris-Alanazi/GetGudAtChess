// Which Claude models the coach may use: the one list he chooses from in Settings, a saved older choice brought up to date,
// and the older model that stands in when his account may not use the newest one.

/** The standard for talking. */
export const TALK_MODEL = 'claude-sonnet-5-6';
/** The summary at the end of a talk is a small job: always the small model. */
export const WRAP_UP_MODEL = 'claude-haiku-5-5';

/** What he can choose from, the standard first. */
export const CHAT_MODELS = [TALK_MODEL, 'claude-opus-5-6', 'claude-haiku-5-5'];

const NEWEST: Record<string, string> = { sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6', haiku: 'claude-haiku-5-5' };

/** His saved choice today: an older version becomes the newest one of its family, which costs the same or less. */
export function currentModel(saved: unknown): string {
  if (typeof saved !== 'string') return TALK_MODEL;
  if (CHAT_MODELS.includes(saved)) return saved;
  return NEWEST[/^claude-([a-z]+)/.exec(saved)?.[1] ?? ''] ?? TALK_MODEL;
}

const OLDER: Record<string, string> = { 'claude-sonnet-5-6': 'claude-sonnet-5-5', 'claude-opus-5-6': 'claude-opus-5-5' };

/** The model to try once when his account may not use this one. */
export const olderModel = (model: string): string | undefined => OLDER[model];
