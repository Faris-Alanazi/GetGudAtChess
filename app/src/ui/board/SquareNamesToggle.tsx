// A small switch to show or hide the name of every square (a1, e4 ...) on all boards.
// Mount it next to any board; it changes the same setting as the switch in Settings.
import { useApp } from '../../store/useApp';

export function SquareNamesToggle({ className = '' }: { className?: string }) {
  const on = useApp((s) => s.settings.squareNames === true);
  const save = useApp((s) => s.saveSettings);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => void save({ squareNames: !on })}
      title={on ? 'Hide the square names' : 'Show the name of every square'}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors ${
        on ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line bg-raised text-muted hover:text-ink'
      } ${className}`}
    >
      <span className="font-mono text-xs font-bold tracking-tight" aria-hidden>e4</span>
      <span>Square names</span>
    </button>
  );
}

export default SquareNamesToggle;
