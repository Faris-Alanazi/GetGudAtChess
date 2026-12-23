import { useEffect } from 'react';
import { PlugZap } from 'lucide-react';
import { SERVER_DOWN_MESSAGE, startServerChecks, useServerDown } from './serverHealth';

/** A banner on every page while the app's helper program is not answering. It lies over the page: nothing below it moves. */
export default function ServerBanner() {
  const down = useServerDown();
  useEffect(() => startServerChecks(), []);
  if (!down) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-50 border-b border-bad/40 bg-[#3a1518] px-4 py-3 text-sm text-[#ffd9d9] shadow-lg">
      <div className="mx-auto flex max-w-7xl items-start gap-3">
        <PlugZap size={20} className="mt-0.5 shrink-0 text-bad" aria-hidden />
        <p className="leading-relaxed">{SERVER_DOWN_MESSAGE}</p>
      </div>
    </div>
  );
}
