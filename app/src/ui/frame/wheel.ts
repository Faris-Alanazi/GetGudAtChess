// The mouse wheel over the board steps through the moves: one notch, one move. Trackpads send many small deltas;
// they add up to one step at a time, so a quick swipe never skips many moves at once.

const LINE_PX = 40;

/** Returns a function that takes each wheel event's deltaY (and deltaMode) and answers -1, 0 or 1 (1 = forward). */
export function wheelStepper(threshold = 50): (deltaY: number, deltaMode?: number) => -1 | 0 | 1 {
  let sum = 0;
  return (deltaY, deltaMode = 0) => {
    const d = deltaMode === 1 ? deltaY * LINE_PX : deltaMode === 2 ? deltaY * 800 : deltaY;
    if (d === 0) return 0;
    if (sum !== 0 && Math.sign(d) !== Math.sign(sum)) sum = 0;
    sum += d;
    if (Math.abs(sum) < threshold) return 0;
    const step = sum > 0 ? 1 : -1;
    sum = 0;
    return step;
  };
}
