import { useState } from 'react';
import { Copy, Share2 } from 'lucide-react';
import { useApp } from '../lib/app';
import { useI18n } from '../lib/i18n';
import { add, decimal, hm, sum, ZERO, type Sum } from '../lib/time';
import type { Entry } from '../lib/types';
import { Note, Sheet, Skeleton, Switch, useToast } from '../ui/ui';

/** Timane for månaden som ferdig tekst: alle namn og kor mange timar dei har */
export function MonthText({ open, onClose, es, month }: { open: boolean; onClose: () => void; es: Entry[] | null; month: string }) {
  const { t } = useI18n(); const { org, members } = useApp(); const toast = useToast(); const [all, setAll] = useState(false), [parts, setParts] = useState(false); const h = t('t', 't', 'h');
  const shut = (es ?? []).filter((e) => e.ended_at && e.status !== 'rejected'), wait = shut.filter((e) => e.status === 'submitted'); const use = all ? shut : shut.filter((e) => e.status !== 'submitted');
  const per = members.map((m) => ({ m, s: use.filter((e) => e.member_id === m.id).reduce<Sum>((n, e) => add(n, sum(e, org)), ZERO) })).filter((x) => x.m.status === 'active' || x.s.total > 0); const total = per.reduce((n, x) => n + x.s.total, 0);
  const line = (n: number) => (n < 0.5 ? `0 ${h}` : `${hm(n, h)} (${decimal(n)})`);
  const extra = (s: Sum) => ([[t('kveld og natt', 'kveld og natt', 'evening and night'), s.evening], [t('laurdag', 'lørdag', 'Saturday'), s.saturday], [t('sundag', 'søndag', 'Sunday'), s.sunday], [t('heilagdag', 'helligdag', 'public holiday'), s.holiday]] as [string, number][]).filter(([, n]) => n >= 0.5).map(([l, n]) => `${l} ${decimal(n)}`).join(', ');
  const text = [`${t('Her kjem timane for', 'Her kommer timene for', 'Here are the hours for')} ${month}:`, '', ...per.flatMap(({ m, s }) => [`${m.display_name}: ${line(s.total)}`, ...(parts && extra(s) ? [`   ${t('av dette', 'av dette', 'of which')}: ${extra(s)}`] : [])]), '', `${t('Til saman', 'Til sammen', 'In total')}: ${line(total)}`, ...(all && wait.length ? ['', `(${wait.length} ${t('føringar er ikkje godkjende enno', 'føringer er ikke godkjent ennå', 'entries are not approved yet')})`] : [])].join('\n');
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast(t('Teksten er kopiert', 'Teksten er kopiert', 'Text copied')); } catch { toast(t('Fekk ikkje kopiert. Hald inne på teksten og kopier.', 'Fikk ikke kopiert. Hold inne på teksten og kopier.', 'Could not copy. Press and hold the text to copy.'), true); } };
  return <Sheet open={open} onClose={onClose} title={t('Eksporter timar', 'Eksporter timer', 'Export hours')}>{!es ? <Skeleton h={200} /> : <div className="space-y-4">
    {wait.length > 0 && !all && <Note kind="wait">{wait.length} {wait.length === 1 ? t('føring er ikkje godkjend og er ikkje med.', 'føring er ikke godkjent og er ikke med.', 'entry is not approved and is left out.') : t('føringar er ikkje godkjende og er ikkje med.', 'føringer er ikke godkjent og er ikke med.', 'entries are not approved and are left out.')}</Note>}
    <pre className="num select-text whitespace-pre-wrap rounded-2xl bg-surface p-4 font-sans text-[.9375rem] leading-relaxed" data-testid="maanad">{text}</pre>
    <div className="grid grid-cols-2 gap-3"><button className="btn" onClick={copy}><Copy size={19} />{t('Kopier', 'Kopier', 'Copy')}</button><button className="btn ink" onClick={async () => { if (!navigator.share) return copy(); try { await navigator.share({ text }); } catch (e) { if ((e as Error).name !== 'AbortError') copy(); } }}><Share2 size={19} />{t('Send', 'Send', 'Share')}</button></div>
    <div className="card rows">{wait.length > 0 && <Switch on={all} onChange={setAll} label={t('Ta med det som ikkje er godkjent', 'Ta med det som ikke er godkjent', 'Include unapproved hours')} />}<Switch on={parts} onChange={setParts} label={t('Vis kveld, helg og heilagdag', 'Vis kveld, helg og helligdag', 'Show evening, weekend and holiday')} /></div></div>}</Sheet>;
}
