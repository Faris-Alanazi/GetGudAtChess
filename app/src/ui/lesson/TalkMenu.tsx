// How the coach talks, behind the three dots of the panel: his tone, and whether he reads his words aloud. The same in a lesson and
// beside a game. His voice and the use of Claude are chosen once, in Settings.
import type { ReactNode } from 'react';
import { Check, Volume2, VolumeX } from 'lucide-react';
import { STYLES, type Style } from '../../coach/brain/talk';
import type { LessonTalking } from '../../coach/lesson/useTalk';
import { useApp } from '../../store/useApp';
import { MoreMenu } from '../games/review/parts';

const tick = (on: boolean): ReactNode => (on ? <Check size={15} className="text-accent" aria-hidden /> : <span className="w-[15px]" aria-hidden />);

export function TalkMenu({ style, onStyle, talk }: { style: Style; onStyle: (s: Style) => void; talk: Pick<LessonTalking, 'aloud'> }) {
  const aloud = useApp((s) => !!s.settings.coachAloud);
  const save = useApp((s) => s.saveSettings);
  return (
    <MoreMenu items={[
      ...STYLES.map((x) => ({ label: x.name, icon: tick(x.id === style), onClick: () => onStyle(x.id) })),
      { label: aloud ? 'Stop reading aloud' : 'Read it aloud', icon: aloud ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />, hidden: !talk.aloud.can, onClick: () => void save({ coachAloud: !aloud }) },
    ]} />
  );
}
