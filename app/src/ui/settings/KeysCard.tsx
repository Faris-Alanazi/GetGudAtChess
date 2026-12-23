// Settings: every key the app uses, in one card. Each
// is saved through the same route (server/coach/keys.ts); the page never sees a key again, only "Key set".
// The Lichess key is free and counts for the worldwide move numbers (server/explorer/explorer.ts).
import { KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { coachApi } from '../../coach/api';
import { KeyRow, type KeysSet } from '../../coach/CoachSettings';
import { WORLD_SOURCE } from '../../contracts/explorer';
import { Card } from '../kit';

const TOKEN_PAGE = 'https://lichess.org/account/oauth/token/create';

/** `onSaved`: a key changed (the coach card reads its status again). The links "add your key" land here (#keys). */
export function KeysCard({ onSaved }: { onSaved?: () => void }) {
  const [keys, setKeys] = useState<KeysSet | null>(null);
  useEffect(() => {
    let gone = false;
    void Promise.all([
      coachApi.status().catch(() => null),
      fetch('/api/explorer/status')
        .then((r) => r.json() as Promise<{ lichessKey?: boolean }>)
        .catch(() => ({ lichessKey: false })),
    ]).then(([s, w]) => {
      if (!gone) setKeys({ anthropicKey: !!s?.anthropicKey, elevenLabsKey: !!s?.elevenLabsKey, lichessKey: !!w.lichessKey });
    });
    return () => {
      gone = true;
    };
  }, []);
  const saved = (k: KeysSet) => {
    setKeys(k);
    onSaved?.();
  };
  return (
    <div id="keys">
      <Card title="Keys" icon={KeyRound}>
        {!keys ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : (
          <div className="space-y-2">
            <KeyRow name="ANTHROPIC_API_KEY" label="Coach (Claude)" set={keys.anthropicKey} onSaved={saved} />
            <KeyRow name="ELEVENLABS_API_KEY" label="Voice (ElevenLabs)" set={keys.elevenLabsKey} onSaved={saved} />
            <KeyRow name="LICHESS_TOKEN" label="Worldwide (Lichess)" set={keys.lichessKey} onSaved={saved} />
            <p className="pt-1 text-xs text-muted" title={WORLD_SOURCE}>
              The Lichess key is free:{' '}
              <a href={TOKEN_PAGE} target="_blank" rel="noreferrer" className="text-accent hover:underline">make one on Lichess</a>,
              tick nothing, press Create, paste it here.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
