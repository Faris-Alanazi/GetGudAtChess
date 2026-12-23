// "Engines at once": one control with the same choices everywhere (Settings and the Analyse page).
import type { EngineKind } from '../../engine/files';
import { engineCountChoices, engineCountHere } from '../../engine/workers';
import { Segmented } from '../kit';

export function EnginesAtOnce({ engine, value, onChange }: { engine: EngineKind; value: number; onChange: (n: number) => void }) {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  const auto = engineCountHere(engine, 0);
  return (
    <Segmented<number>
      label="Engines at once"
      value={value}
      onChange={onChange}
      options={[{ value: 0, label: `Automatic (${auto})` }, ...engineCountChoices(cores, value).map((n) => ({ value: n, label: String(n) }))]}
    />
  );
}
