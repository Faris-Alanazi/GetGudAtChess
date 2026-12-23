// Node only (the pack script and its test; never imported by the app's pages).
// Reads a .csv or .csv.zst line by line. A file cut off in the middle is fine: it stops there and keeps what was
// read. Two kinds of .zst are read:
//   - a plain zstd file (starts with 28 b5 2f fd): as a stream;
//   - a pzstd file, which is what the Lichess database uses (starts with 50 2a 4d 18): many blocks, each with a
//     12-byte "skippable" header in front that holds the size of the block. Node's stream reader stops at that
//     header ("Unknown frame descriptor"), so these are read block by block.
import { closeSync, createReadStream, fstatSync, openSync, readSync } from 'node:fs';
import { createInterface } from 'node:readline';
import zlib from 'node:zlib';
import type { Readable } from 'node:stream';

export interface CsvRead { lines: number; error?: string }

const SKIPPABLE = 0x184d2a50;   // zstd "skippable frame" magics are 0x184D2A50 to 0x184D2A5F
const HEAD = 12;                // magic (4) + payload size (4) + the payload: the size of the block that follows (4)

/** True when these 12 bytes are a pzstd block header. */
function isBlockHeader(head: Buffer): boolean {
  return ((head.readUInt32LE(0) & 0xfffffff0) >>> 0) === SKIPPABLE && head.readUInt32LE(4) === 4;
}

/** A pzstd file, block by block; null when the file is not one. */
function readPzstd(file: string, onLine: (line: string) => void): CsvRead | null {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const head = Buffer.alloc(HEAD);
    if (size < HEAD || readSync(fd, head, 0, HEAD, 0) < HEAD || !isBlockHeader(head)) return null;
    const unpack = (zlib as unknown as { zstdDecompressSync?: (b: Buffer) => Buffer }).zstdDecompressSync;
    if (!unpack) throw new Error('This Node version cannot read .zst files; unpack the file first.');
    const decoder = new TextDecoder('utf-8');
    let pos = 0;
    let lines = 0;
    let rest = '';              // the start of a line whose end is in the next block
    let error: string | undefined;
    while (pos < size) {
      if (pos + HEAD > size || readSync(fd, head, 0, HEAD, pos) < HEAD) { error = 'the file ends inside a block header'; break; }
      if (!isBlockHeader(head)) { error = `no block header at byte ${pos}`; break; }
      const n = head.readUInt32LE(8);
      if (pos + HEAD + n > size) { error = 'the file ends in the middle of a block'; break; }
      const block = Buffer.alloc(n);
      if (readSync(fd, block, 0, n, pos + HEAD) < n) { error = 'a block could not be read whole'; break; }
      let text: string;
      try {
        text = decoder.decode(unpack(block), { stream: true });
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
        break;
      }
      const parts = (rest + text).split('\n');
      rest = parts.pop() ?? '';
      for (const l of parts) {
        lines++;
        onLine(l.endsWith('\r') ? l.slice(0, -1) : l);
      }
      pos += HEAD + n;
    }
    // the last line has no line break after it: it is whole only when the file was read to its end
    if (!error && rest) {
      lines++;
      onLine(rest);
    }
    return error ? { lines, error } : { lines };
  } finally {
    closeSync(fd);
  }
}

export async function readCsvLines(file: string, onLine: (line: string) => void): Promise<CsvRead> {
  if (file.endsWith('.zst')) {
    const blocks = readPzstd(file, onLine);
    if (blocks) return blocks;
  }
  const raw = createReadStream(file);
  let input: Readable = raw;
  if (file.endsWith('.zst')) {
    const make = (zlib as unknown as { createZstdDecompress?: () => NodeJS.ReadWriteStream }).createZstdDecompress;
    if (!make) throw new Error('This Node version cannot read .zst files; unpack the file first.');
    const z = make() as unknown as Readable;
    raw.on('error', (e) => z.destroy(e));
    input = raw.pipe(z as unknown as NodeJS.WritableStream) as unknown as Readable;
  }
  let lines = 0;
  let error: string | undefined;
  // registered before the line reader, so a stream error is never lost
  input.on('error', (e: Error) => { error ??= e.message; });
  const rl = createInterface({ input, crlfDelay: Infinity });
  const failed = new Promise<void>((resolve) => {
    input.on('error', () => {
      rl.close();
      resolve();
    });
  });
  const read = (async () => {
    try {
      for await (const line of rl) {
        lines++;
        onLine(line);
      }
    } catch (e) {
      error ??= e instanceof Error ? e.message : String(e);
    }
  })();
  await Promise.race([read, failed]);
  // an error can arrive just after the reader ended: give it one turn of the event loop
  await new Promise<void>((resolve) => setImmediate(resolve));
  return error ? { lines, error } : { lines };
}
