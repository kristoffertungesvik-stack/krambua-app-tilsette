import { useEffect, useState } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { refresh, useApp, useLoad } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rows, sb } from '../lib/supabase';
import { addDays, at, cap, clock, dayOf, fmtDay, hm, isHoliday, monday, weekNo } from '../lib/time';
import { live, MySwaps, SwapSheet, useSwaps } from './Swaps';
import type { Shift } from '../lib/types';
import { Failed, Field, Form, Head, Note, Seg, Sheet, Skeleton, useAct } from '../ui/ui';

/** Vaktplan for veka. I kontrollpanelet kan leiar leggje til, endre og fjerne vakter. */
export function Plan({ admin = false }: { admin?: boolean }) {
  const { t, loc } = useI18n(); const { org, me, members } = useApp(); const today = dayOf(Date.now());
  const [week, setWeek] = useState(monday(today)); const [view, setView] = useState<'mine' | 'all'>(admin ? 'all' : 'mine'); const [ed, setEd] = useState<{ s?: Shift; day: string } | null>(null); const [give, setGive] = useState<Shift | null>(null); const swaps = (useSwaps().data ?? []).filter(live);
  const q = useLoad(`plan:${admin}:${week}`, () => rows<Shift[]>(sb.from('shifts').select('id,member_id,starts_at,ends_at,note,published').eq('organization_id', org.id).gte('starts_at', at(week, '00:00').toISOString()).lt('starts_at', at(addDays(week, 7), '00:00').toISOString()).order('starts_at')));
  const name = (id: string | null) => (id ? members.find((m) => m.id === id)?.display_name ?? '–' : t('Ledig vakt', 'Ledig vakt', 'Open shift'));
  const list = (q.data ?? []).filter((s) => admin || view === 'all' || s.member_id === me.id);
  const hours = (q.data ?? []).filter((s) => admin || s.member_id === me.id).reduce((n, s) => n + (Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 6e4, 0);
  return <><Head title={admin ? t('Vaktplan', 'Vaktplan', 'Schedule') : t('Vakter', 'Vakter', 'Shifts')} sub={`${t('Veke', 'Uke', 'Week')} ${weekNo(week)}${hours ? ` · ${hm(hours, t('t', 't', 'h'))}` : ''}`} right={<div className="flex gap-1.5">
      <button className="btn sm !px-0 w-11" aria-label={t('Førre veke', 'Forrige uke', 'Previous week')} onClick={() => setWeek(addDays(week, -7))}><ChevronLeft size={20} /></button>
      {week !== monday(today) && <button className="btn sm" onClick={() => setWeek(monday(today))}>{t('I dag', 'I dag', 'Today')}</button>}
      <button className="btn sm !px-0 w-11" aria-label={t('Neste veke', 'Neste uke', 'Next week')} onClick={() => setWeek(addDays(week, 7))}><ChevronRight size={20} /></button></div>} />
    {!admin && <MySwaps />}{!admin && <div className="mb-5"><Seg label={t('Vis', 'Vis', 'Show')} value={view} onChange={setView} options={[['mine', t('Mine vakter', 'Mine vakter', 'My shifts')], ['all', t('Alle sine', 'Alles', 'Everyone')]]} /></div>}
    {q.error && !q.data ? <Failed error={q.error} retry={q.reload} /> : !q.data ? <Skeleton h={420} /> : <div className="card rows">{Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => { const ss = list.filter((s) => dayOf(s.starts_at) === d); return <div key={d} className="flex gap-3 px-4 py-3">
      <div className="w-12 shrink-0 pt-1.5 text-center" aria-label={fmtDay(d, loc)}><span className="small block text-muted">{fmtDay(d, loc, { weekday: 'short' }).replace('.', '')}</span><span className="num mx-auto grid h-9 w-9 place-items-center rounded-full text-lg font-bold" style={d === today ? { background: 'var(--ink)', color: 'var(--bg)' } : isHoliday(d) ? { color: 'var(--brand)' } : undefined}>{+d.slice(8)}</span></div>
      <div className="min-w-0 flex-1 space-y-2 self-center">{ss.map((s) => { const mine = s.member_id === me.id; const inner = <><span className="num font-semibold">{clock(s.starts_at)}–{clock(s.ends_at)}</span>{(admin || view === 'all') && <span className="block">{name(s.member_id)}{mine && !admin && <span className="text-muted"> ({t('deg', 'deg', 'you')})</span>}</span>}{s.note && <span className="small block text-muted">{s.note}</span>}{!s.published && <span className="pill wait mt-1">{t('Utkast', 'Utkast', 'Draft')}</span>}</>;
        const st = { borderLeft: `4px solid ${!s.member_id ? 'var(--orange-ink)' : mine ? 'var(--green)' : 'var(--muted)'}`, background: 'var(--fill)' }; return admin ? <button key={s.id} className="press block w-full rounded-xl px-3 py-2 text-left" style={st} onClick={() => setEd({ s, day: d })}>{inner}</button> : mine && Date.parse(s.starts_at) > Date.now() ? <button key={s.id} className="press flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left" style={st} disabled={swaps.some((x) => x.shift_id === s.id)} onClick={() => setGive(s)}><span className="min-w-0 flex-1">{inner}</span>{swaps.some((x) => x.shift_id === s.id) ? <span className="pill wait">{t('Byte på gang', 'Bytte på gang', 'Swap pending')}</span> : <span className="small flex shrink-0 items-center gap-1 font-semibold text-muted"><ArrowLeftRight size={16} />{t('Byt', 'Bytt', 'Swap')}</span>}</button> : <div key={s.id} className="rounded-xl px-3 py-2" style={st}>{inner}</div>; })}
        {!ss.length && !admin && <span className="text-muted">{t('Fri', 'Fri', 'Off')}</span>}</div>
      {admin && <button className="press grid h-11 w-11 shrink-0 place-items-center self-center rounded-full bg-fill" aria-label={`${t('Ny vakt', 'Ny vakt', 'New shift')} ${fmtDay(d, loc)}`} onClick={() => setEd({ day: d })}><Plus size={20} /></button>}</div>; })}</div>}
    {!admin && <SwapSheet shift={give} onClose={() => setGive(null)} />}{admin && <ShiftSheet ed={ed} onClose={() => setEd(null)} week={q.data ?? []} />}</>;
}

function ShiftSheet({ ed, onClose, week }: { ed: { s?: Shift; day: string } | null; onClose: () => void; week: Shift[] }) {
  const { t, loc } = useI18n(); const { org, members } = useApp(); const [busy, run] = useAct(); const [cur, setCur] = useState(ed);
  const [who, setWho] = useState(''); const [a, setA] = useState(''); const [b, setB] = useState(''); const [note, setNote] = useState('');
  useEffect(() => { if (!ed) return; setCur(ed); setWho(ed.s?.member_id ?? ''); setA(ed.s ? clock(ed.s.starts_at) : ''); setB(ed.s ? clock(ed.s.ends_at) : ''); setNote(ed.s?.note ?? ''); }, [ed]);
  const s = cur && a ? at(cur.day, a) : null; let e = cur && b ? at(cur.day, b) : null; if (s && e && e <= s) e = at(addDays(cur!.day, 1), b);
  const clash = who && s && e ? week.find((x) => x.id !== cur?.s?.id && x.member_id === who && Date.parse(x.starts_at) < +e! && Date.parse(x.ends_at) > +s) : null;
  const done = () => { onClose(); refresh(); };
  const save = () => run(async () => { const v = { organization_id: org.id, member_id: who || null, starts_at: s!.toISOString(), ends_at: e!.toISOString(), note: note.trim() || null }; const { error } = cur?.s ? await sb.from('shifts').update(v).eq('id', cur.s.id) : await sb.from('shifts').insert(v); if (error) throw error; done(); }, t('Vakta er lagra', 'Vakten er lagret', 'Shift saved'));
  const del = () => run(async () => { const { error } = await sb.from('shifts').delete().eq('id', cur!.s!.id); if (error) throw error; done(); }, t('Vakta er fjerna', 'Vakten er fjernet', 'Shift removed'));
  return <Sheet open={!!ed} onClose={onClose} title={cur?.s ? t('Endre vakt', 'Endre vakt', 'Edit shift') : t('Ny vakt', 'Ny vakt', 'New shift')}><Form onSubmit={save}>
    <p className="text-muted">{cur && cap(fmtDay(cur.day, loc))}</p>
    <Field label={t('Tilsett', 'Ansatt', 'Employee')}><select className="field" name="who" value={who} onChange={(x) => setWho(x.target.value)}><option value="">{t('Ledig vakt', 'Ledig vakt', 'Open shift')}</option>{members.filter((m) => m.status === 'active' || m.id === who).map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select></Field>
    <div className="grid grid-cols-2 gap-3"><Field label={t('Frå', 'Fra', 'From')}><input className="field num" type="time" name="from" value={a} onChange={(x) => setA(x.target.value)} /></Field><Field label={t('Til', 'Til', 'To')}><input className="field num" type="time" name="to" value={b} onChange={(x) => setB(x.target.value)} /></Field></div>
    <Field label={t('Merknad (valfri)', 'Merknad (valgfri)', 'Note (optional)')}><input className="field" maxLength={200} value={note} onChange={(x) => setNote(x.target.value)} /></Field>
    {clash && <Note kind="wait">{t('Personen har alt ei vakt', 'Personen har allerede en vakt', 'This person already has a shift')} {clock(clash.starts_at)}–{clock(clash.ends_at)}.</Note>}
    <button className="btn ink w-full" disabled={busy || !s || !e}>{t('Lagre', 'Lagre', 'Save')}</button>
    {cur?.s && <button type="button" className="btn bad w-full" disabled={busy} onClick={del}><Trash2 size={18} />{t('Fjern vakta', 'Fjern vakten', 'Remove shift')}</button>}
  </Form></Sheet>;
}
