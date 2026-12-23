// The small sign of a move mark: an icon when the mark has one, its text otherwise.
import { BookOpen, Check, Star, ThumbsUp, X } from 'lucide-react';
import type { MarkInfo } from './labels';

export function MarkGlyph({ info, size = 13 }: { info: Pick<MarkInfo, 'mark' | 'icon'>; size?: number }) {
  const common = { size, 'aria-hidden': true, className: 'shrink-0' } as const;
  switch (info.icon) {
    case 'star':
      return <Star {...common} strokeWidth={0} fill="currentColor" />;
    case 'thumb':
      return <ThumbsUp {...common} strokeWidth={2.6} />;
    case 'check':
      return <Check {...common} strokeWidth={3.4} />;
    case 'cross':
      return <X {...common} strokeWidth={3.4} />;
    case 'book':
      return <BookOpen {...common} strokeWidth={2.6} />;
    default:
      return <span aria-hidden>{info.mark}</span>;
  }
}

/** A mark as a pill: sign and name in the mark's own colour. For lists and headers. */
export function MarkPill({ info, title }: { info: MarkInfo; title?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ color: info.color, background: `${info.color}24` }}
      title={title ?? info.help}
    >
      <MarkGlyph info={info} /> {info.name}
    </span>
  );
}

export default MarkGlyph;
