import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'nn' | 'nb' | 'en';
export type T = (nn: string, nb: string, en: string) => string;
const KEY = 'krambua-lang';
const read = (): Lang => { try { const v = localStorage.getItem(KEY); if (v === 'nn' || v === 'nb' || v === 'en') return v; } catch { /* privat modus */ } return 'nn'; };

const Ctx = createContext<{ lang: Lang; t: T; setLang: (l: Lang) => void; loc: string }>(null!);
export const useI18n = () => useContext(Ctx);

export function I18n({ children }: { children: ReactNode }) {
  const [lang, set] = useState(read);
  const v = useMemo(() => ({
    lang, loc: lang === 'en' ? 'en-GB' : lang === 'nb' ? 'nb-NO' : 'nn-NO',
    t: ((nn, nb, en) => (lang === 'en' ? en : lang === 'nb' ? nb : nn)) as T,
    setLang: (l: Lang) => { set(l); document.documentElement.lang = l; try { localStorage.setItem(KEY, l); } catch { /* */ } },
  }), [lang]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/** Feilkodar frå databasen → tekst til folk */
export function errorText(e: unknown, t: T): string {
  const m = (e as { message?: string })?.message ?? String(e);
  const all: Record<string, string> = {
    BREAKS_OFF: t('Pause er ikkje i bruk.', 'Pause er ikke i bruk.', 'Breaks are not in use.'),
    BAD_SHIFT: t('Denne vakta kan ikkje bytast. Ho kan vere endra eller alt i gang.', 'Denne vakten kan ikke byttes. Den kan være endret eller allerede i gang.', 'This shift cannot be swapped. It may have changed or already started.'),
    SWAP_BUSY: t('Vakta er alt med i eit byte.', 'Vakten er allerede med i et bytte.', 'This shift is already part of a swap.'),
    SWAP_GONE: t('Bytet gjeld ikkje lenger.', 'Byttet gjelder ikke lenger.', 'This swap is no longer valid.'),
    SHIFT_CLASH_OTHER: t('Den andre har alt ei vakt på same tid.', 'Den andre har allerede en vakt på samme tid.', 'The other person already has a shift at that time.'),
    SHIFT_CLASH: t('Du har alt ei vakt på same tid.', 'Du har allerede en vakt på samme tid.', 'You already have a shift at that time.'),
    OWN_SWAP: t('Ein annan leiar må godkjenne ditt eige byte.', 'En annen leder må godkjenne ditt eget bytte.', 'Another manager must approve your own swap.'),
    NOT_YOURS_ORDER: t('Berre den som la inn vara, eller ein leiar, kan slette ho.', 'Bare den som la inn varen, eller en leder, kan slette den.', 'Only the person who added it, or a manager, can delete it.'),
    TOO_LONG_TEXT: t('Meldinga er for lang.', 'Meldingen er for lang.', 'The message is too long.'), BAD_EAN: t('Strekkoden er ikkje gyldig.', 'Strekkoden er ikke gyldig.', 'The barcode is not valid.'),
    ALREADY_IN: t('Du er alt stempla inn.', 'Du er allerede stemplet inn.', 'You are already clocked in.'),
    NOT_IN: t('Du er ikkje stempla inn.', 'Du er ikke stemplet inn.', 'You are not clocked in.'),
    ON_BREAK: t('Pausen er alt i gang.', 'Pausen er allerede i gang.', 'You are already on a break.'),
    NO_BREAK: t('Du har ingen pause i gang.', 'Du har ingen pause i gang.', 'You have no break running.'),
    OVERLAP: t('Tida overlappar ei anna føring.', 'Tiden overlapper en annen føring.', 'This overlaps another entry.'),
    NEED_REASON: t('Skriv ei kort grunngiving.', 'Skriv en kort begrunnelse.', 'Please give a short reason.'),
    BAD_TIME: t('Slutt må vere etter start.', 'Slutt må være etter start.', 'End must be after start.'),
    FUTURE: t('Du kan ikkje føre timar fram i tid.', 'Du kan ikke føre timer fram i tid.', 'You cannot enter hours in the future.'),
    TOO_LONG: t('Ei føring kan ikkje vere lengre enn 24 timar.', 'En føring kan ikke være lengre enn 24 timer.', 'An entry cannot exceed 24 hours.'),
    BAD_BREAK: t('Pausen er lengre enn arbeidstida.', 'Pausen er lengre enn arbeidstiden.', 'The break is longer than the shift.'),
    LOCKED: t('Timane er låste.', 'Timene er låst.', 'These hours are locked.'),
    APPROVED: t('Timane er godkjende. Be leiaren opne dei att.', 'Timene er godkjent. Be lederen åpne dem igjen.', 'These hours are approved. Ask your manager to reopen them.'),
    OWN_HOURS: t('Du kan ikkje godkjenne eigne timar.', 'Du kan ikke godkjenne egne timer.', 'You cannot approve your own hours.'),
    NEED_2FA: t('Stadfest med tofaktor først.', 'Bekreft med tofaktor først.', 'Confirm with two-factor first.'),
    NO_ACCESS: t('Du har ikkje tilgang til dette.', 'Du har ikke tilgang til dette.', 'You do not have access to this.'),
    RATE_LIMIT: t('For mange forsøk. Vent litt og prøv att.', 'For mange forsøk. Vent litt og prøv igjen.', 'Too many attempts. Wait a little and try again.'),
    LAST_OWNER: t('Verksemda må ha minst éin eigar.', 'Virksomheten må ha minst én eier.', 'There must be at least one owner.'),
    HAS_LOGIN: t('Personen har alt innlogging.', 'Personen har allerede innlogging.', 'This person already has a login.'),
    DISABLED: t('Personen er deaktivert.', 'Personen er deaktivert.', 'This person is deactivated.'),
    BAD_FILE: t('Dette er ikkje ei datafil frå den gamle appen.', 'Dette er ikke en datafil fra den gamle appen.', 'This is not a data file from the old app.'),
    BAD_EMAIL: t('E-postadressa er ikkje gyldig.', 'E-postadressen er ikke gyldig.', 'The email address is not valid.'),
    NEED_NAME: t('Skriv inn namnet.', 'Skriv inn navnet.', 'Enter the name.'),
    NOT_YOURS: t('Berre den som kryssa av, kan angre.', 'Bare den som krysset av, kan angre.', 'Only the person who ticked it can undo.'),
    gps_krev_vurdering: t('Skriv vurderinga (minst 40 teikn) og dato før GPS kan slåast på.', 'Skriv vurderingen (minst 40 tegn) og dato før GPS kan slås på.', 'Write the assessment (at least 40 characters) and a date before enabling GPS.'),
    'Invalid login credentials': t('Feil e-post eller passord.', 'Feil e-post eller passord.', 'Wrong email or password.'),
    'already registered': t('Det finst alt ein konto med denne e-posten. Logg inn i staden.', 'Det finnes allerede en konto med denne e-posten. Logg inn i stedet.', 'An account with this email already exists. Sign in instead.'),
    'Invalid TOTP': t('Koden stemmer ikkje. Prøv den neste som dukkar opp.', 'Koden stemmer ikke. Prøv den neste som dukker opp.', 'That code is not right. Try the next one.'),
    'Password should': t('Passordet må ha minst 10 teikn.', 'Passordet må ha minst 10 tegn.', 'The password needs at least 10 characters.'),
    'rate limit': t('For mange forsøk. Vent litt og prøv att.', 'For mange forsøk. Vent litt og prøv igjen.', 'Too many attempts. Wait a little and try again.'),
    fetch: t('Får ikkje kontakt. Sjekk nettet og prøv att.', 'Får ikke kontakt. Sjekk nettet og prøv igjen.', 'No connection. Check your network and try again.'),
  };
  for (const k in all) if (m.includes(k)) return all[k];
  return t('Det gjekk ikkje. Prøv att.', 'Det gikk ikke. Prøv igjen.', 'Something went wrong. Try again.');
}
