// Full screen: the app fills the whole window, its menu is hidden and the board grows to fit.
// Pages with a board show <FocusButton /> and read useFocus((s) => s.on) to arrange themselves:
// - size the board column with the class max-w-[min(100%,var(--board-fit))] (the variable grows in full screen),
// - put the class "cc-focus-hide" on anything that is not needed while playing (titles, hints).
import { useEffect } from 'react';
import { create } from 'zustand';
import { Maximize2, Minimize2 } from 'lucide-react';

interface FocusState {
  on: boolean;
  set(on: boolean): void;
  /** How many rail Full screen tiles are on the page (ui/frame/FullScreenTile.tsx). */
  tiles: number;
  addTile(d: 1 | -1): void;
}

export const useFocus = create<FocusState>()((set) => ({
  on: false,
  set: (on) => set({ on }),
  tiles: 0,
  addTile: (d) => set((s) => ({ tiles: s.tiles + d })),
}));

/** Turns full screen on or off. If the browser refuses its own full screen, the app's wide layout still applies. */
export async function setFullScreen(on: boolean): Promise<void> {
  useFocus.getState().set(on);
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
    else if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // no browser full screen here: nothing else to do
  }
}

/** Mount once, in App: keeps the page in step with the browser (Esc leaves full screen) and marks the page for CSS. */
export function useFocusSync(): void {
  const on = useFocus((s) => s.on);
  useEffect(() => {
    document.documentElement.classList.toggle('cc-focus', on);
    return () => document.documentElement.classList.remove('cc-focus');
  }, [on]);
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) useFocus.getState().set(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
}

/** The button a page shows to enter or leave full screen. */
export function FocusButton({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const on = useFocus((s) => s.on);
  const Icon = on ? Minimize2 : Maximize2;
  const label = on ? 'Exit full screen' : 'Full screen';
  return (
    <button
      type="button"
      onClick={() => void setFullScreen(!on)}
      aria-pressed={on}
      title={label}
      aria-label={label}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 text-sm text-muted transition-colors hover:text-ink ${className}`}
    >
      <Icon size={15} aria-hidden />
      {!compact && <span>{label}</span>}
    </button>
  );
}
