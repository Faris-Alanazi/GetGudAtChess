// What the coach costs. Every call goes on the bill of the talk and of the day, and the page hears of it when the turn ends.
import { plainApiError, type Reply } from './claude';
import { addSpend, coachSettings, spentToday } from './data';
import { CONTEXT_WINDOW, contextTokens, costOfReply } from './prices';
import { saveSession, type CoachSessionRecord, type Emit } from './session';

export async function pay(s: CoachSessionRecord, reply: Reply): Promise<void> {
  const usd = costOfReply(s.model, reply);
  s.costUsd += usd;
  s.lastContextTokens = contextTokens(reply.usage);
  await addSpend(usd);
}

/** The end of every turn: the talk is kept, and the page hears what it cost. */
async function finish(s: CoachSessionRecord, costBefore: number, emit: Emit): Promise<void> {
  await saveSession(s);
  const [todayUsd, { dailyCapUsd: capUsd }] = await Promise.all([spentToday(), coachSettings()]);
  emit({
    type: 'usage',
    usage: {
      turnUsd: s.costUsd - costBefore, sessionUsd: s.costUsd, todayUsd, capUsd,
      contextTokens: s.lastContextTokens, memoryPct: Math.round((1000 * s.lastContextTokens) / CONTEXT_WINDOW) / 10,
    },
  });
  emit({ type: 'done' });
}

/** One turn of a talk: what goes wrong in it is told to him in plain words, and in any case the talk is kept. */
export async function turnOf(s: CoachSessionRecord, emit: Emit, answer: () => Promise<void>): Promise<CoachSessionRecord> {
  const before = s.costUsd;
  try {
    await answer();
  } catch (e) {
    emit({ type: 'error', message: plainApiError(e) });
  } finally {
    await finish(s, before, emit);
  }
  return s;
}
