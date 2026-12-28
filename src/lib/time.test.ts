import { describe, expect, it } from 'vitest';
import { at, dayOf, fmtDay, holidays, local, monday, monthRange, sum, weekNo } from './time';
import { toCsv } from './csv';
const org = { breaks_paid: false, evening_from: '18:00:00' };
const e = (a: Date, b: Date, breaks: [Date, Date][] = [], m = 0) => ({ started_at: a.toISOString(), ended_at: b.toISOString(), manual_break_min: m, breaks: breaks.map(([x, y], i) => ({ id: '' + i, started_at: x.toISOString(), ended_at: y.toISOString() })) });

describe('tid', () => {
  it('norsk klokketid sommar og vinter', () => { expect(at('2026-01-10', '09:00').toISOString()).toBe('2026-01-10T08:00:00.000Z'); expect(at('2026-07-10', '09:00').toISOString()).toBe('2026-07-10T07:00:00.000Z'); expect(local('2026-12-31T23:30:00Z')).toEqual(['2027-01-01', '00:30']); });
  it('nattvakt når klokka blir stilt', () => { expect(sum(e(at('2026-10-24', '22:00'), at('2026-10-25', '06:00')), org).total).toBe(540); expect(sum(e(at('2026-03-28', '22:00'), at('2026-03-29', '06:00')), org).total).toBe(420); });
  it('vekenummer', () => { expect(weekNo('2026-12-28')).toBe(53); expect(weekNo('2027-01-03')).toBe(53); expect(weekNo('2027-01-04')).toBe(1); expect(monday('2027-01-03')).toBe('2026-12-28'); });
  it('månad over nyttår', () => expect(monthRange('2026-12-28')).toEqual(['2026-12-01', '2027-01-01']));
  it('heilagdagar 2027', () => { const h = holidays(2027); for (const d of ['2027-03-25', '2027-03-26', '2027-03-28', '2027-03-29', '2027-05-06', '2027-05-16', '2027-05-17']) expect(h.has(d)).toBe(true); expect(h.has('2027-12-24')).toBe(false); });
  it('nynorske datoar', () => { expect(fmtDay('2026-12-27', 'nn-NO')).toBe('sundag 27. desember'); expect(fmtDay('2026-12-29', 'nn-NO', { weekday: 'short', day: 'numeric', month: 'short' })).toBe('tys. 29. des.'); expect(fmtDay('2026-12-01', 'nn-NO', { month: 'long', year: 'numeric' })).toBe('desember 2026'); });
  it('dato i norsk tid', () => expect(dayOf('2026-06-30T22:30:00Z')).toBe('2026-07-01'));
});
describe('timar', () => {
  it('ubetalt pause blir trekt frå, betalt ikkje', () => {
    const x = e(at('2026-12-28', '14:00'), at('2026-12-28', '22:00'), [[at('2026-12-28', '18:00'), at('2026-12-28', '18:30')]], 10);
    expect(sum(x, org)).toMatchObject({ total: 440, evening: 210, breaks: 40 });
    expect(sum(x, { ...org, breaks_paid: true })).toMatchObject({ total: 480, evening: 240 });
  });
  it('laurdag, sundag og heilagdag', () => { expect(sum(e(at('2026-12-26', '20:00'), at('2026-12-27', '04:00')), org)).toMatchObject({ total: 480, saturday: 240, sunday: 240, holiday: 240, evening: 480 }); });
});
it('csv: norsk format og ingen formlar', () => { expect(toCsv([['a;b', '=1+1', 'x"y', 5]])).toBe('\ufeff"a;b";\'=1+1;"x""y";5\r\n'); });
