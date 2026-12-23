/** Brings a part of the panel beside the board to the top of its scrolling middle, unless its beginning is well in view already. */
export function reveal(part: string): void {
  const body = document.querySelector('[data-side-body]');
  const el = body?.querySelector(part);
  if (!body || !el) return;
  const [b, e] = [body.getBoundingClientRect(), el.getBoundingClientRect()];
  if (e.top < b.top - 1 || e.top > b.bottom - 140) body.scrollTo({ top: body.scrollTop + e.top - b.top });
}
