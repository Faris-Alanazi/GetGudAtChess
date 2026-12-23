// Small shared building blocks. Every page uses these so the app looks like one thing.
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, X } from 'lucide-react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------- Button ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
  size?: 'md' | 'sm';
  block?: boolean;
}
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-deep hover:bg-[#f8c95a] font-semibold',
  secondary: 'bg-raised text-ink border border-line hover:bg-line',
  ghost: 'text-ink hover:bg-raised',
  danger: 'bg-bad/15 text-bad border border-bad/30 hover:bg-bad/25',
};
/** `type`: only a button that says "submit" sends the form around it (without a type every button in a form does, also "Cancel"). */
export function Button({ variant = 'secondary', icon: Icon, size = 'md', block, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      {...rest}
      className={cx(
        'inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-xl text-sm transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' ? 'px-3' : 'px-4',
        block && 'w-full',
        VARIANTS[variant],
        className,
      )}
    >
      {Icon && <Icon size={18} strokeWidth={2} className="shrink-0" aria-hidden />}
      {children}
    </button>
  );
}

// ---------- Card ----------
export function Card({ title, icon: Icon, action, children, className }: {
  title?: ReactNode; icon?: LucideIcon; action?: ReactNode; children?: ReactNode; className?: string;
}) {
  return (
    <section className={cx('rounded-[16px] border border-line/70 bg-surface p-4 sm:p-5', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {title && (
            <h2 className="flex items-center gap-2 text-base font-semibold">
              {Icon && <Icon size={18} className="text-muted" aria-hidden />}
              {title}
            </h2>
          )}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

// ---------- Badge ----------
type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';
const TONES: Record<Tone, string> = {
  neutral: 'bg-raised text-muted border-line',
  good: 'bg-good/12 text-good border-good/25',
  warn: 'bg-warn/12 text-warn border-warn/25',
  bad: 'bg-bad/12 text-bad border-bad/25',
  info: 'bg-info/12 text-info border-info/25',
};
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', TONES[tone], className)}>
      {children}
    </span>
  );
}

// ---------- ProgressBar ----------
export function ProgressBar({ value, max = 100, label, tone }: { value: number; max?: number; label?: ReactNode; tone?: Tone }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  // no tone: plain progress (how far through), in the brand gold; tone 'good' is for a share that is a result (right answers)
  const bar = tone ? { neutral: 'bg-muted', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', info: 'bg-info' }[tone] : 'bg-accent';
  return (
    <div>
      {label && <div className="mb-1.5 flex justify-between text-xs text-muted">{label}</div>}
      <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cx('h-full rounded-full transition-[width] duration-300', bar)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------- Segmented ----------
export function Segmented<T extends string | number>({ options, value, onChange, label, className, wide, small }: {
  options: { value: T; label: string; icon?: LucideIcon; /** the mouse-over tip */ title?: string }[]; value: T; onChange: (v: T) => void; label?: string; className?: string;
  /** As wide as its place, the choices sharing it equally (the tabs of a panel). */
  wide?: boolean;
  /** Low enough for the top bar of a panel. */
  small?: boolean;
}) {
  return (
    <div className={cx(small ? 'gap-0.5 rounded-lg p-0.5' : 'gap-1 rounded-xl p-1', 'max-w-full border border-line bg-bg', wide ? 'flex w-full' : 'inline-flex flex-wrap', className)} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center gap-1.5 text-sm transition-colors',
              small ? 'min-h-6 rounded-md' : 'min-h-9 rounded-lg',
              wide ? 'min-w-0 flex-1 justify-center whitespace-nowrap px-1' : small ? 'px-2' : 'px-3',
              on ? 'bg-raised text-ink shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink',
            )}
          >
            {Icon && <Icon size={15} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------- Chips ----------
/** One way to choose what to practise, on every page: a row of pills, one or several on. `count` stands behind the name. */
export function Chips<T extends string>({ options, on, onToggle, label, single, className }: {
  options: { value: T; label: string; count?: number }[];
  on: readonly T[];
  onToggle: (v: T) => void;
  label: string;
  /** Only one can be on (the page switches the others off). */
  single?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('flex flex-wrap gap-2', className)} role={single ? 'radiogroup' : 'group'} aria-label={label}>
      {options.map((o) => {
        const lit = on.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            {...(single ? { role: 'radio', 'aria-checked': lit } : { 'aria-pressed': lit })}
            onClick={() => onToggle(o.value)}
            className={cx(
              'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors',
              lit ? 'border-accent/40 bg-accent/12 text-accent' : 'border-line bg-raised text-muted hover:text-ink',
            )}
          >
            {o.label}
            {o.count !== undefined && <span className="tabular opacity-70">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ---------- Tile ----------
/** One thing to go to or to start: an icon, its name and one short line. The same tile on every page. */
export function Tile({ to, onClick, icon: Icon, title, status, right, disabled, on }: {
  to?: string; onClick?: () => void; icon: LucideIcon; title: string; status?: ReactNode;
  /** What stands at the right end (a number, a badge). */
  right?: ReactNode;
  disabled?: boolean;
  /** One of several big choices (their parent has role="radiogroup"): whether this one is chosen. */
  on?: boolean;
}) {
  const cls = cx(
    'flex min-h-20 w-full items-center gap-3 rounded-[16px] border px-4 py-3 text-left transition-colors',
    on ? 'border-accent/50 bg-accent/10' : 'border-line/70 bg-surface',
    disabled ? 'opacity-45' : !on && 'hover:bg-raised',
  );
  const body = (
    <>
      <span className={cx('shrink-0 rounded-xl p-2.5', on ? 'bg-accent/15 text-accent' : 'bg-raised text-muted')}>
        <Icon size={22} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {status && <span className="block text-sm text-muted tabular">{status}</span>}
      </span>
      {right}
    </>
  );
  if (to && !disabled) return <Link to={to} className={cls}>{body}</Link>;
  return <button type="button" onClick={onClick} disabled={disabled} className={cls} {...(on !== undefined ? { role: 'radio', 'aria-checked': on } : {})}>{body}</button>;
}

// ---------- Toggle (used by settings; not in the contract but handy) ----------
export function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-sm">{label}</span>
        {help && <span className="block text-xs text-muted">{help}</span>}
      </span>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-line')}
      >
        <span className={cx('absolute top-1 h-5 w-5 rounded-full shadow transition-[left]', checked ? 'left-6 bg-deep' : 'left-1 bg-ink')} />
      </button>
    </label>
  );
}

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, actions }: {
  open: boolean; onClose: () => void; title: string; children?: ReactNode; actions?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="cc-fade-in w-full max-w-md rounded-[16px] border border-line bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close">
            Close
          </Button>
        </div>
        <div className="text-sm text-muted">{children}</div>
        {actions && <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>}
      </div>
    </div>
  );
}

// ---------- Page ----------
/**
 * The frame of every list page: the title always starts at the same place, whatever stands beside or under it. The
 * row beside it holds the page's own switches or buttons, the line under it the page's tabs. `back`: the way up on a
 * narrow screen (on a wide one the side menu is always there, so no second link says the same).
 */
export function Page({ title, subtitle, actions, tabs, back, children, wide }: {
  /** Left out by a page that draws its own top row. */
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; tabs?: ReactNode;
  back?: { to: string; label: string }; children?: ReactNode; wide?: boolean;
}) {
  return (
    <div data-page className={cx('mx-auto w-full px-4 pb-28 pt-4 sm:px-6 md:pb-10 md:pt-6', wide ? 'max-w-7xl' : 'max-w-5xl')}>
      {(title || actions) && (
        <header className="mb-4">
          {back && (
            <Link to={back.to} className="inline-flex min-h-9 items-center gap-1 text-sm text-accent hover:underline md:hidden">
              <ArrowLeft size={14} aria-hidden /> {back.label}
            </Link>
          )}
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight">{title}</h1>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          {tabs && <div className="mt-2">{tabs}</div>}
        </header>
      )}
      <div className="space-y-4">{children}</div>
    </div>
  );
}

// ---------- EmptyState ----------
export function EmptyState({ icon: Icon, title, text, action }: { icon?: LucideIcon; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[16px] border border-dashed border-line bg-surface/50 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 rounded-2xl bg-raised p-3 text-muted">
          <Icon size={26} aria-hidden />
        </div>
      )}
      <h3 className="text-base font-semibold">{title}</h3>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

// ---------- Stat ----------
export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  const color = tone ? { neutral: 'text-ink', good: 'text-good', warn: 'text-warn', bad: 'text-bad', info: 'text-info' }[tone] : 'text-ink';
  return (
    <div className="rounded-xl border border-line/60 bg-raised/40 p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={cx('mt-0.5 text-xl font-semibold tabular', color)}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export { cx };
