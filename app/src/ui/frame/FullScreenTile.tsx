// The rail's Full screen tile (the board frame, ui/frame). While one is on the page, the app's floating "Exit full
// screen" button stays hidden (App.tsx): the tile itself leaves full screen.
import { useEffect } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { RailButton } from '../board/BoardTools';
import { setFullScreen, useFocus } from '../kit/focus';

export function FullScreenTile() {
  const on = useFocus((s) => s.on);
  useEffect(() => {
    useFocus.getState().addTile(1);
    return () => useFocus.getState().addTile(-1);
  }, []);
  return (
    <RailButton icon={on ? <Minimize2 size={17} /> : <Maximize2 size={17} />} name="Full screen" on={on}
      title={on ? 'Exit full screen' : 'Full screen'} onClick={() => void setFullScreen(!on)} />
  );
}
