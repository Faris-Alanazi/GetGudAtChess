// The app's own daily copies (server/autoBackup.ts), as the Settings page asks for them, and how one is named there.
import { apiCall } from './db';

export interface Copy {
  id: string;
  at: number;
  /** 'auto' the copy of a day; 'before' what was there when he went back to an older copy. */
  kind: 'auto' | 'before';
  records: number;
  bytes: number;
}

export const listCopies = async (): Promise<Copy[]> => (await apiCall<{ list: Copy[] }>('GET', '/api/backups')).list;
/** Everything becomes what it was in that copy; what is there now is kept as a copy first. */
export const goBackTo = (id: string): Promise<{ records: number }> => apiCall('POST', '/api/backups/restore', { id });
export const deleteCopies = async (): Promise<void> => void (await apiCall('DELETE', '/api/backups'));

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Today, 23:40", "Yesterday, 09:05", "Sunday 14 December, 10:32". */
export function whenMade(at: number, now: number): string {
  const d = new Date(at);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = (t: number) => new Date(t).toDateString();
  const before = new Date(now);
  before.setDate(before.getDate() - 1);
  if (day(at) === day(now)) return `Today, ${time}`;
  if (day(at) === before.toDateString()) return `Yesterday, ${time}`;
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${time}`;
}

/** "5,042 items, 7.8 MB" */
export function sizeWords(c: Pick<Copy, 'records' | 'bytes'>): string {
  const mb = c.bytes / 1e6;
  return `${c.records.toLocaleString('en')} item${c.records === 1 ? '' : 's'}, ${mb >= 0.1 ? mb.toFixed(1) : '0.1'} MB`;
}
