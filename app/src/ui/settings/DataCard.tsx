// The Data card in Settings: a backup file of his own, the copies the app makes by itself, and "Delete everything".
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, History, Trash2, Upload } from 'lucide-react';
import { type Copy, deleteCopies, goBackTo, listCopies, sizeWords, whenMade } from '../../store/backups';
import { db, exportEverything, importEverything } from '../../store/db';
import { useApp } from '../../store/useApp';
import { useRun } from '../analyse/runStore';
import { dateInput } from '../goal/fields';
import { Button, Card, Modal, Toggle, cx } from '../kit';

/** `onWiped`: "Delete everything" ran (also when it failed half-way): the rest of the page forgets what it showed. */
export function DataCard({ onWiped }: { onWiped: (ok: boolean) => void }) {
  const resetAll = useApp((s) => s.resetAll);
  const fileInput = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [copies, setCopies] = useState<Copy[] | null>(null);
  const [ask, setAsk] = useState<'back' | 'delete' | null>(null);
  const [chosen, setChosen] = useState('');
  const [copiesToo, setCopiesToo] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = Date.now();

  const load = useCallback(() => listCopies().then(setCopies, () => setCopies(null)), []);
  useEffect(() => void load(), [load]);

  async function save() {
    const data = await exportEverything();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `getgudatchess-backup-${dateInput(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg('Backup saved to your downloads.');
  }

  /** Puts other data in place of what is there now, then opens the page again with it. */
  async function replace(bring: () => Promise<{ records: number }>) {
    setBusy(true);
    try {
      // a check that is running would save its results over the games that are loaded
      useRun.getState().stop();
      // a save already on its way lands first, or it would slip in among the other records
      await db.settle();
      const { records } = await bring();
      setMsg(`Brought back ${records.toLocaleString('en')} saved items. Reloading…`);
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'That file could not be read.');
      setBusy(false);
      void load();
    } finally {
      setAsk(null);
    }
  }

  async function wipe() {
    setBusy(true);
    let ok = false;
    try {
      // a check that is running would go on saving results for games that are gone
      useRun.getState().stop();
      await resetAll();
      if (copiesToo) await deleteCopies();
      ok = true;
      setMsg('Everything was deleted.');
    } catch {
      setMsg('That did not work. Start the app again, then try once more.');
    } finally {
      setBusy(false);
      setAsk(null);
      onWiped(ok);
      void load();
    }
  }

  const last = copies?.[0];

  return (
    <Card title="Data" icon={Download}>
      <p className="mb-3 text-xs text-muted">Saved on this computer only.</p>
      <div className="flex flex-wrap gap-2">
        <Button icon={Download} onClick={() => void save()}>Save a backup</Button>
        <Button icon={Upload} disabled={busy} onClick={() => fileInput.current?.click()}>Load a backup</Button>
        <Button variant="danger" icon={Trash2} disabled={busy} onClick={() => { setCopiesToo(false); setAsk('delete'); }}>Delete everything</Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void replace(async () => importEverything(JSON.parse(await f.text())));
            e.target.value = '';
          }}
        />
      </div>
      {msg && <p className="mt-3 text-sm text-muted" aria-live="polite">{msg}</p>}

      {copies && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line/60 pt-4" data-own-copies>
          <div className="min-w-0">
            <p className="text-sm font-medium">Copies the app makes by itself</p>
            <p className="text-sm text-muted">
              {last
                ? <>One a day, for a week, then one a week for a month. Last one: {whenMade(last.at, now).replace(/^[TY]/, (x) => x.toLowerCase())}.</>
                : 'One a day while the app is open. The first one is made two minutes after you start the app.'}
            </p>
          </div>
          {last && <Button size="sm" icon={History} disabled={busy} onClick={() => { setChosen(last.id); setAsk('back'); }}>Go back to a copy</Button>}
        </div>
      )}

      <Modal
        open={ask === 'back'}
        onClose={() => setAsk(null)}
        title="Go back to a copy"
        actions={
          <>
            <Button onClick={() => setAsk(null)}>Cancel</Button>
            <Button variant="primary" icon={History} disabled={busy || !chosen} onClick={() => void replace(() => goBackTo(chosen))}>Go back</Button>
          </>
        }
      >
        <p>Your games, training and settings become what they were then. What is here now is kept as a copy first, so you can undo this.</p>
        <div role="radiogroup" aria-label="Copies" className="mt-3 max-h-72 space-y-1.5 overflow-y-auto">
          {copies?.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={chosen === c.id}
              onClick={() => setChosen(c.id)}
              className={cx(
                'flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors',
                chosen === c.id ? 'border-accent bg-accent/10' : 'border-line hover:bg-raised',
              )}
            >
              <span className="text-ink">{whenMade(c.at, now)}{c.kind === 'before' && <span className="text-muted">, before you went back</span>}</span>
              <span className="shrink-0 text-xs tabular">{sizeWords(c)}</span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal
        open={ask === 'delete'}
        onClose={() => setAsk(null)}
        title="Delete everything?"
        actions={
          <>
            <Button onClick={() => setAsk(null)}>Keep my data</Button>
            <Button variant="danger" icon={Trash2} disabled={busy} onClick={() => void wipe()}>Yes, delete everything</Button>
          </>
        }
      >
        <p>This removes your games, their analysis, your training progress, your talks with the coach and your settings from this app. Your games on chess.com are not touched.</p>
        {!!copies?.length && (
          <div className="mt-3 text-ink">
            <Toggle checked={copiesToo} onChange={setCopiesToo} label={copies.length === 1 ? 'Delete the app’s own copy too' : `Delete the app’s own ${copies.length} copies too`} />
          </div>
        )}
        <p className="mt-2">{copies?.length && !copiesToo ? 'You can still bring everything back from a copy.' : 'It cannot be undone.'}</p>
      </Modal>
    </Card>
  );
}
