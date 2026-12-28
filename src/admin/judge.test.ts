import { expect, it } from 'vitest';
import { judge } from './Overview';
import type { Entry, Shift } from '../lib/types';
const H = 36e5, T = Date.parse('2026-12-28T14:00:00Z'), iso = (h: number) => new Date(T + h * H).toISOString();
const shift = { id: 's', member_id: 'm', starts_at: iso(0), ends_at: iso(7), note: null, published: true } as Shift;
const e = (a: number, b: number | null, pause = false) => ({ id: 'e', started_at: iso(a), ended_at: b === null ? null : iso(b), breaks: pause ? [{ id: 'b', started_at: iso(a + 1), ended_at: null }] : [] }) as unknown as Entry;
it.each([
  ['før vakta', [], -1, 'planned'], ['innan slingringsmonn', [], 0.05, 'planned'], ['forsinka', [], 0.25, 'late'], ['ikkje møtt', [], 1, 'noshow'], ['på jobb', [e(0, null)], 2, 'work'], ['pause', [e(0, null, true)], 2, 'break'], ['ferdig', [e(0, 7)], 8, 'done'], ['gløymt ut', [e(0, null)], 8, 'forgot'],
] as [string, Entry[], number, string][])('%s', (_n, es, h, want) => expect(judge(shift, es, T + h * H, 5).sign).toBe(want));
it('seint inn og tidleg ut', () => { expect(judge(shift, [e(0.5, 6)], T + 8 * H, 5)).toMatchObject({ lateBy: 30, leftBy: 60 }); expect(judge(shift, [e(0.05, 6.95)], T + 8 * H, 5)).toMatchObject({ lateBy: 0, leftBy: 0 }); });
it('utan vakt blir ingen skulda for noko', () => expect(judge(null, [], T, 5).sign).toBe('planned'));
