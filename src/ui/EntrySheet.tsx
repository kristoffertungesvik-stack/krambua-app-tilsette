import { useEffect, useState } from 'react';
import { refresh, useApp } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { rpc } from '../lib/supabase';
import { addDays, at, clock, dayOf, hm } from '../lib/time';
import type { Entry } from '../lib/types';
import { Field, Form, Note, Sheet, useAct } from './ui';

export interface Draft { entry?: Entry; day?: string; member?: string; start?: string; end?: string }
/** Før eller rett timar. Same skjema for tilsette og leiar; databasen avgjer kva kvar av dei får lov til. */
export function EntrySheet({ draft, onClose, admin }: { draft: Draft | null; onClose: () => void; admin?: boolean }) {
  const { t } = useI18n(); const { org, me, members } = useApp(); const [busy, run] = useAct();
  const [d, setD] = useState(draft); useEffect(() => { if (draft) setD(draft); }, [draft]);
  const [day, setDay] = useState(''); const [a, setA] = useState(''); const [b, setB] = useState(''); const [brk, setBrk] = useState('0'); const [why, setWhy] = useState(''); const [who, setWho] = useState(me.id);
  useEffect(() => { if (!draft) return; const e = draft.entry; setDay(draft.day ?? dayOf(e?.started_at ?? Date.now())); setA(draft.start ?? (e ? clock(e.started_at) : '')); setB(draft.end ?? (e?.ended_at ? clock(e.ended_at) : '')); setBrk(String(e?.manual_break_min ?? 0)); setWhy(''); setWho(e?.member_id ?? draft.member ?? me.id); }, [draft, me.id]);
  const start = day && a ? at(day, a) : null; let end = day && b ? at(day, b) : null; const over = !!(start && end && end <= start); if (over) end = at(addDays(day, 1), b);
  const stamped = d?.entry?.breaks.length ?? 0;
  const go = () => run(async () => { await rpc('save_entry', { p_org: org.id, p_id: d?.entry?.id ?? null, p_member: who, p_start: start!.toISOString(), p_end: end!.toISOString(), p_break_min: +brk || 0, p_reason: why }); onClose(); refresh(); }, t('Lagra og sendt til godkjenning', 'Lagret og sendt til godkjenning', 'Saved and sent for approval'));
  return <Sheet open={!!draft} onClose={onClose} title={d?.entry ? t('Rett timane', 'Rett timene', 'Correct hours') : t('Før timar', 'Før timer', 'Enter hours')}>
    <Form onSubmit={go}>
      {admin && !d?.entry && <Field label={t('Tilsett', 'Ansatt', 'Employee')}><select className="field" value={who} onChange={(e) => setWho(e.target.value)}>{members.filter((m) => m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}</select></Field>}
      <Field label={t('Dato', 'Dato', 'Date')}><input className="field" type="date" name="day" max={dayOf(Date.now())} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label={t('Start', 'Start', 'Start')}><input className="field num" type="time" name="start" value={a} onChange={(e) => setA(e.target.value)} /></Field><Field label={t('Slutt', 'Slutt', 'End')}><input className="field num" type="time" name="end" value={b} onChange={(e) => setB(e.target.value)} /></Field></div>
      {start && end && <p className="text-muted" aria-live="polite">{hm((+end - +start) / 6e4, t('t', 't', 'h'))}{over && ' · ' + t('sluttar dagen etter', 'slutter dagen etter', 'ends the next day')}</p>}
      {org.use_breaks && <Field label={t('Pause i minutt', 'Pause i minutter', 'Break in minutes')} hint={stamped ? t('Kjem i tillegg til pausane som er stempla.', 'Kommer i tillegg til pausene som er stemplet.', 'Added to the breaks already clocked.') : undefined}><input className="field num" name="brk" inputMode="numeric" value={brk} onChange={(e) => setBrk(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Field>}
      <Field label={t('Kvifor?', 'Hvorfor?', 'Why?')} hint={t('Endringa og grunngivinga blir lagra i historikken.', 'Endringen og begrunnelsen blir lagret i historikken.', 'The change and reason are kept in the history.')}><input className="field" name="why" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder={t('Til dømes: gløymde å stemple ut', 'For eksempel: glemte å stemple ut', 'For example: forgot to clock out')} /></Field>
      {d?.entry?.status === 'approved' && <Note kind="wait">{t('Timane er godkjende. Endrar du dei, må dei godkjennast på nytt.', 'Timene er godkjent. Endrer du dem, må de godkjennes på nytt.', 'These hours are approved. Changing them requires a new approval.')}</Note>}
      <button className="btn ink w-full" disabled={busy || !start || !end || why.trim().length < 3}>{t('Lagre', 'Lagre', 'Save')}</button>
    </Form></Sheet>;
}
