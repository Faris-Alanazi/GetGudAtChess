// The app's mark: an ivory chess knight in a black cowboy hat with a small gold crown and sunglasses, on a round
// base, with a gold outline. A picture with a see-through background (public/logo.png and the smaller
// public/logo-128.png); it is made from the source drawing by a script, so it is never redrawn by hand here.
// Every place that shows it also shows the app's name next to it, so the picture itself has an empty alt text
// (a screen reader reads the name once, not twice).

export const APP_NAME = 'GetGudAtChess';

export function Logo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <img
      src={size <= 64 ? '/logo-128.png' : '/logo.png'}
      width={size}
      height={size}
      alt=""
      draggable={false}
      className={`shrink-0 select-none${className ? ` ${className}` : ''}`}
    />
  );
}
