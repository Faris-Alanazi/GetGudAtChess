// The open talk about his chess, as a card as wide as the page: on the Coach page, and at the bottom of Progress once he has
// pressed its button. It is one talk: started on one of the two pages, it goes on on the other.
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../ui/kit';
import { useCoachStatus, useMind } from '../status';
import { Conversation, type Chip } from './Conversation';
import { useCoachChat, type CoachChat } from './useCoachChat';
import { useReadyAnswers } from '../../ui/evaluation/useReadyAnswers';

const usd = (n: number) => (n < 1 ? `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}¢` : `$${n.toFixed(2)}`);

export function TalkCard({ explain, onTurn }: {
  /** He pressed "Explain my evaluation": the coach begins with it. */
  explain?: boolean;
  /** A talk went on or ended (the list of past talks is read again). */
  onTurn?: (chat: Pick<CoachChat, 'id' | 'working'>) => void;
}) {
  const ready = useReadyAnswers();
  const chat = useCoachChat({ mode: 'talk', keep: 'talk', daily: true, ready });
  const { id, working } = chat;
  const latest = useRef({ chat, ready, onTurn });
  latest.current = { chat, ready, onTurn };

  const all = ready.find((r) => r.id === 'all');
  const can = !!all;
  // a moment later: React starts a page twice while the app is run this way, and the first start must stay silent
  const begun = useRef(false);
  useEffect(() => {
    if (!explain || !can || begun.current) return;
    const t = window.setTimeout(() => {
      begun.current = true;
      const now = latest.current;
      const a = now.ready.find((r) => r.id === 'all');
      if (a && now.chat.lines.at(-1)?.text !== a.says.at(-1)) now.chat.ask(a);
    }, 60);
    return () => window.clearTimeout(t);
  }, [explain, can]);
  useEffect(() => { latest.current.onTurn?.({ id, working }); }, [id, working]);

  // after the explanation he can hear more of it, when somebody is there who knows more
  const explained = chat.asked.has('all') && !chat.lines.some((l) => l.text === MORE);
  const chips: Chip[] = [
    ...(chat.mind && explained ? [{ label: MORE, go: () => chat.more(MORE, 'all') }] : []),
    ...ready.filter((r) => !chat.asked.has(r.id)).map((r) => ({ label: r.ask, go: () => chat.ask(r) })),
  ];
  return (
    <Card>
      <Conversation
        chat={chat}
        place="page"
        title="Ask the coach"
        hello={`About your games, your progress, an opening, anything in chess.${chat.mic ? ' Type it, or press the microphone and talk.' : ''}`}
        placeholder={chat.lines.length ? 'Ask on…' : 'Ask me anything…'}
        chips={chips}
        foot={<Foot />}
      />
    </Card>
  );
}
const MORE = 'Tell me more';

/** What talking costs, or why he does not understand everything. */
function Foot() {
  const { mind, off } = useMind();
  const status = useCoachStatus((s) => s.status);
  if (mind === undefined) return null;
  if (!mind) {
    return (
      <p className="text-xs text-muted">
        These questions I answer by myself. To understand anything you ask, {off ? 'I need Claude, and it is switched off' : 'I need a Claude key'}: <Link to={off ? '/settings#coach' : '/settings#keys'} className="text-accent hover:underline">Settings</Link>.
      </p>
    );
  }
  return status ? <p className="text-xs text-muted tabular">Spent on talking today: {usd(status.spentTodayUsd)} of {usd(status.dailyCapUsd)}. The questions to press are free.</p> : null;
}
