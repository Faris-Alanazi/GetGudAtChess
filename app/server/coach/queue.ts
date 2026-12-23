// One reply at a time for each conversation: a second message waits until the first one is answered.
const last = new Map<string, Promise<unknown>>();

export function inTurn<T>(id: string, work: () => Promise<T>): Promise<T> {
  const mine = (last.get(id) ?? Promise.resolve()).then(work, work);
  const settled = mine.catch(() => undefined);
  last.set(id, settled);
  void settled.then(() => { if (last.get(id) === settled) last.delete(id); });
  return mine;
}
