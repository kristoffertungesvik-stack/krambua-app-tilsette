import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { sb, rpc } from '../lib/supabase';
import { useI18n, type Lang } from '../lib/i18n';
import { Field, Form, Note, Seg, useAct } from '../ui/ui';

export function Frame({ children }: { children: ReactNode }) {
  const { lang, setLang, t } = useI18n();
  return <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5" style={{ paddingTop: 'max(2.5rem, env(safe-area-inset-top, 0px))', paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}>
    <div className="my-auto"><img src={import.meta.env.BASE_URL + 'icon-192.png'} alt="" width={76} height={76} className="mb-6 rounded-[20px]" style={{ boxShadow: 'var(--shadow)' }} />{children}</div>
    <div className="mt-8"><Seg<Lang> label={t('Språk', 'Språk', 'Language')} value={lang} onChange={setLang} options={[['nn', 'Nynorsk'], ['nb', 'Bokmål'], ['en', 'English']]} /></div>
  </main>;
}
const Google = () => <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" /><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.800l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.200C6.500 42.600 14.600 48 24 48z" /></svg>;

export function Login() {
  const { t } = useI18n(); const [busy, run] = useAct();
  const [mode, setMode] = useState<'in' | 'new'>('in'); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [google, setGoogle] = useState(false);
  // vis Google-knappen berre når Google faktisk er sett opp i Supabase, så ingen knapp er død
  useEffect(() => { if (import.meta.env.MODE !== 'demo') fetch(import.meta.env.VITE_SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: import.meta.env.VITE_SUPABASE_KEY } }).then((r) => r.json()).then((s) => setGoogle(!!s?.external?.google)).catch(() => {}); }, []);
  const go = () => run(async () => {
    if (mode === 'in') { const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw }); if (error) throw error; return; }
    if (pw.length < 10) throw new Error('Password should');
    const { data, error } = await sb.auth.signUp({ email: email.trim(), password: pw }); if (error) throw error;
    if (!data.session) throw new Error('already registered');
  });
  return <Frame><h1 className="title mb-2">{t('Hei! Logg inn på Krambua', 'Hei! Logg inn på Krambua', 'Sign in to Krambua')}</h1>
    <p className="mb-6 text-muted">{t('Berre for tilsette som har fått invitasjon.', 'Bare for ansatte som har fått invitasjon.', 'Only for staff with an invitation.')}</p>
    {google && <><button className="btn ink w-full" disabled={busy} onClick={() => run(async () => { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + import.meta.env.BASE_URL, queryParams: { prompt: 'select_account' } } }); if (error) throw error; })}><Google />{t('Hald fram med Google', 'Fortsett med Google', 'Continue with Google')}</button>
      <div className="small my-5 flex items-center gap-3 text-muted"><span className="h-px flex-1 bg-line" />{t('eller med e-post', 'eller med e-post', 'or with email')}<span className="h-px flex-1 bg-line" /></div></>}
    <div className="mb-4"><Seg label={t('Innlogging', 'Innlogging', 'Sign-in')} value={mode} onChange={setMode} options={[['in', t('Logg inn', 'Logg inn', 'Sign in')], ['new', t('Fyrste gong', 'Første gang', 'First time')]]} /></div>
    <Form onSubmit={go}>
      <Field label={t('E-post', 'E-post', 'Email')} hint={mode === 'new' ? t('Bruk den same adressa som invitasjonen vart laga med.', 'Bruk samme adresse som invitasjonen ble laget med.', 'Use the address your invitation was made with.') : undefined}><input className="field" type="email" name="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label={t('Passord', 'Passord', 'Password')} hint={mode === 'new' ? t('Minst 10 teikn. Ikkje bruk eit du har andre stader.', 'Minst 10 tegn. Ikke bruk et du har andre steder.', 'At least 10 characters, not used elsewhere.') : undefined}><input className="field" type="password" name="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} enterKeyHint="go" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <button className={'btn w-full ' + (google ? '' : 'ink')} disabled={busy || !email || !pw}>{mode === 'in' ? t('Logg inn', 'Logg inn', 'Sign in') : t('Lag innlogging', 'Lag innlogging', 'Create login')}</button>
    </Form>
    {mode === 'in' && <p className="small mt-4 text-muted">{t('Gløymt passordet? Be leiaren din om ny innloggingskode.', 'Glemt passordet? Be lederen din om ny innloggingskode.', 'Forgot your password? Ask your manager for a new login code.')}</p>}
  </Frame>;
}

export function Invite({ state, email, onDone }: { state: 'need_code' | 'none'; email: string; onDone: () => Promise<void> }) {
  const { t } = useI18n(); const [busy, run] = useAct(); const [code, setCode] = useState(''); const [bad, setBad] = useState(false);
  const out = <button className="btn mt-3 w-full" onClick={() => sb.auth.signOut({ scope: 'local' })}>{t('Bruk ein annan konto', 'Bruk en annen konto', 'Use another account')}</button>;
  if (state === 'none') return <Frame><h1 className="title mb-3">{t('Ingen invitasjon enno', 'Ingen invitasjon ennå', 'No invitation yet')}</h1>
    <p className="mb-6 text-muted">{t('Du er logga inn som', 'Du er logget inn som', 'You are signed in as')} <b className="text-ink">{email}</b>. {t('Be leiaren din invitere akkurat denne adressa.', 'Be lederen din invitere akkurat denne adressen.', 'Ask your manager to invite exactly this address.')}</p>
    <button className="btn ink w-full" disabled={busy} onClick={() => run(onDone)}>{t('Eg er invitert no, sjekk att', 'Jeg er invitert nå, sjekk igjen', 'I have been invited, check again')}</button>{out}</Frame>;
  return <Frame><h1 className="title mb-3">{t('Skriv inn koden din', 'Skriv inn koden din', 'Enter your code')}</h1>
    <p className="mb-6 text-muted">{t('Du har fått ein kode på 10 teikn av leiaren din. Du treng han berre denne eine gongen.', 'Du har fått en kode på 10 tegn av lederen din. Du trenger den bare denne ene gangen.', 'Your manager gave you a 10-character code. You only need it once.')}</p>
    <Form onSubmit={() => run(async () => { setBad(false); const r = await rpc<string>('accept_invitation', { p_code: code }); if (r === 'ok') await onDone(); else if (r === 'none') await onDone(); else setBad(true); })}>
      <Field label={t('Kode', 'Kode', 'Code')}><input className="field num text-center !text-2xl font-bold uppercase tracking-[.16em]" autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={14} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
      {bad && <Note kind="bad">{t('Koden stemmer ikkje. Sjekk at du har den nyaste.', 'Koden stemmer ikke. Sjekk at du har den nyeste.', 'That code is not right. Check that you have the latest one.')}</Note>}
      <button className="btn ink w-full" disabled={busy || code.replace(/[^a-z0-9]/gi, '').length < 10}>{t('Hald fram', 'Fortsett', 'Continue')}</button></Form>{out}</Frame>;
}

/** Tofaktor: set opp første gong, elles berre kode. Kontrollpanelet er stengt til dette er gjort, også i databasen. */
export function TwoFactor({ onDone }: { onDone: () => Promise<void> }) {
  const { t } = useI18n(); const [busy, run] = useAct(); const [code, setCode] = useState(''); const [f, setF] = useState<{ id: string; qr?: string; secret?: string } | null>(null); const [err, setErr] = useState(false);
  useEffect(() => { let on = true; (async () => {
    const { data, error } = await sb.auth.mfa.listFactors(); if (error) { setErr(true); return; }
    const ok = data.totp[0]; if (ok) { if (on) setF({ id: ok.id }); return; }
    for (const x of data.all) if (x.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: x.id });
    const r = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'KRAMBUA', friendlyName: 'KRAMBUA ' + Date.now() }); if (r.error) { setErr(true); return; }
    if (on) setF({ id: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret });
  })(); return () => { on = false; }; }, []);
  const go = () => run(async () => { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f!.id, code: code.trim() }); if (error) { setCode(''); throw error; } await onDone(); });
  return <div className="mx-auto max-w-md"><div className="card p-5">
    <ShieldCheck size={34} strokeWidth={1.7} className="mb-3" /><h1 className="mb-2 text-2xl font-bold tracking-tight">{f?.qr ? t('Set opp tofaktor', 'Sett opp tofaktor', 'Set up two-factor') : t('Stadfest at det er deg', 'Bekreft at det er deg', 'Confirm it is you')}</h1>
    {err && <Note kind="bad">{t('Fekk ikkje opna tofaktor. Last appen på nytt.', 'Fikk ikke åpnet tofaktor. Last appen på nytt.', 'Could not open two-factor. Reload the app.')}</Note>}
    {f?.qr ? <><p className="mb-4 text-muted">{t('Kontrollpanelet viser andre sine timar, så det krev ein ekstra kode. Skann ruta med ein kodeapp, til dømes Passord på iPhone eller Google Authenticator.', 'Kontrollpanelet viser andres timer, så det krever en ekstra kode. Skann ruten med en kodeapp, for eksempel Passord på iPhone eller Google Authenticator.', 'The control panel shows other people’s hours, so it needs an extra code. Scan this with a code app such as Passwords on iPhone or Google Authenticator.')}</p>
      <div className="mb-4 grid place-items-center rounded-2xl bg-white p-4"><img src={f.qr} alt={t('QR-kode for kodeappen', 'QR-kode for kodeappen', 'QR code for your code app')} width={190} height={190} /></div>
      <details className="small mb-4 text-muted"><summary className="min-h-11 py-3">{t('Kan du ikkje skanne? Skriv inn nøkkelen', 'Kan du ikke skanne? Skriv inn nøkkelen', 'Cannot scan? Enter the key')}</summary><code className="num block select-all break-all rounded-xl bg-fill p-3 text-ink">{f.secret}</code></details></>
      : <p className="mb-4 text-muted">{t('Opne kodeappen og skriv inn dei 6 sifra for KRAMBUA.', 'Åpne kodeappen og skriv inn de 6 sifrene for KRAMBUA.', 'Open your code app and enter the 6 digits for KRAMBUA.')}</p>}
    <Form onSubmit={go}><Field label={t('Kode', 'Kode', 'Code')}><input className="field num text-center !text-2xl font-bold tracking-[.3em]" name="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
      <button className="btn ink w-full" disabled={busy || !f || code.length !== 6}>{t('Stadfest', 'Bekreft', 'Confirm')}</button></Form>
  </div></div>;
}
