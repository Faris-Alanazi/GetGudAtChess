// The Sound part of Settings: pick a set, set how loud it is, and hear it (a short game, or one sound at a time).
import { useState } from 'react';
import { Play, Volume1, Volume2, VolumeX } from 'lucide-react';
import type { Settings } from '../../contracts/types';
import { useApp } from '../../store/useApp';
import { DEFAULT_VOLUME, SHORT_GAME_SECONDS, SOUND_KINDS, SOUND_SETS, playShortGame, playSound, setSoundSet, setSoundVolume, type SoundSet } from '../board/sounds';
import { Button, Segmented } from '../kit';

export function SoundSettings() {
  const settings = useApp((s) => s.settings);
  const saveSettings = useApp((s) => s.saveSettings);
  const [playing, setPlaying] = useState(false);
  const chosen = SOUND_SETS.find((s) => s.id === settings.soundSet) ?? SOUND_SETS[0];
  const volume = settings.soundVolume ?? DEFAULT_VOLUME;
  const off = chosen.id === 'off';

  function pick(id: SoundSet) {
    void saveSettings({ soundSet: id as Settings['soundSet'] });
    setSoundSet(id);
    playSound('move', { set: id, square: 'e4', piece: 'n' });
    playSound('capture', { set: id, square: 'd5', piece: 'n', after: 0.45 });
  }
  function shortGame() {
    playShortGame(chosen.id);
    setPlaying(true);
    window.setTimeout(() => setPlaying(false), SHORT_GAME_SECONDS * 1000);
  }

  return (
    <div data-sound-settings>
      <p className="mb-2 text-xs text-muted">Sound</p>
      <Segmented<SoundSet>
        label="Sound"
        value={chosen.id}
        onChange={pick}
        options={SOUND_SETS.map((s) => ({ value: s.id, label: s.name, icon: s.id === 'off' ? VolumeX : Volume2 }))}
      />
      <p className="mt-2 text-sm text-muted">{chosen.about}</p>
      {!off && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button icon={Play} size="sm" onClick={shortGame} disabled={playing}>{playing ? 'Playing\u2026' : 'Hear a short game'}</Button>
            <label className="flex min-w-56 flex-1 items-center gap-2 text-sm text-muted">
              <Volume1 size={17} aria-hidden />
              <span className="sr-only">Volume</span>
              <input
                type="range" min={0} max={100} step={5} value={volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSoundVolume(v);
                  void saveSettings({ soundVolume: v });
                }}
                onPointerUp={() => playSound('move', { set: chosen.id, square: 'e4', piece: 'n' })}
                onKeyUp={() => playSound('move', { set: chosen.id, square: 'e4', piece: 'n' })}
                className="min-w-0 flex-1 accent-accent"
              />
              <span className="w-10 text-right tabular">{volume}%</span>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted">One by one:</span>
            {SOUND_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => playSound(k.id, { set: chosen.id })}
                className="min-h-9 rounded-lg border border-line bg-raised px-2.5 text-xs text-muted transition-colors hover:text-ink"
              >
                {k.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
