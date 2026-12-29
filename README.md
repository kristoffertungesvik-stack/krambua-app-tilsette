# KRAMBUA

Personalapp for Krambua Bensin & Storkiosk: stempling, timelister, vaktplan, vaktbyte, gjeremål, varebestilling, chat og kontrollpanel. React, TypeScript, Vite og Tailwind, med Supabase (PostgreSQL) i EU.

Kjeldekoden inneheld ingen namn, timar eller nøklar. Alt slikt ligg i databasen, bak innlogging.

## Status

| Fase | Innhald | Status |
|---|---|---|
| 1 | Innlogging, roller, tofaktor, tilsette, stempling, valfri GPS, timelister, godkjenning, CSV | Ferdig, testa lokalt |
| 2 | Vaktbyte og ledige vakter med godkjenning | Ferdig, testa lokalt |
| 2 | Ferie og fråvær, varsling på telefonen | Ikkje starta |
| 3 | Krambua chat, gjeremål per vakt, varebestilling med strekkode | Ferdig, testa lokalt |
| 3 | Flytting av vask, internkontroll, temperatur, avvik, beredskap og bilete | Ikkje starta. Dataa blir henta inn alt i fase 1 og ligg trygt i `legacy_records` |
| 4 | Løn, budsjett, rapportar | Ikkje starta |

Dagens appar held fram som før til den nye er godkjend.

## Oppsett

1. **Supabase.** Lag eit nytt gratis prosjekt, region *North EU (Stockholm)*. Bruk ikkje prosjektet som er i drift.
2. **Database.** Køyr filene i `supabase/migrations/` i nummerrekkjefølgje i *SQL Editor*.
3. **Innlogging** (*Authentication*):
   - *URL Configuration*: Site URL og Redirect URL = adressa til appen, med `/` til slutt.
   - *Email*: på. «Confirm email» av (gratisversjonen sender ikkje e-post til andre enn deg; invitasjonskoden gjer jobben i staden). Minste passordlengd 10.
   - *Multi-Factor*: TOTP på.
   - *Google*: lag ein OAuth-klient (Web application) på console.cloud.google.com. Authorized redirect URI er adressa Supabase viser. Lim Client ID og Client Secret rett inn i Supabase, aldri i koden. Google-knappen dukkar opp i appen når dette er på.
4. **Miljø.** Kopier `.env.example` til `.env.local` og fyll inn Project URL og *publishable*-nøkkelen. Bygget stoppar om du limer inn ein hemmeleg nøkkel.
5. **Eigar.** Opne appen, vel «Fyrste gong», lag innlogging. Køyr så `supabase/oppsett_eigar.sql` med di eiga adresse. Ingen verksemd eller tilsette blir laga automatisk.
6. **Gamle data.** Kontrollpanel → Oppsett → Data → «Hent frå den gamle appen».
7. **Folk.** Kontrollpanel → Tilsette → vel person → «Lag invitasjon».

## Utvikling

```bash
npm install
npm run dev            # lokal utvikling
npm test               # tidsrekning, CSV, status i kontrollpanelet
npm run test:db        # tilgangsreglar mot ekte PostgreSQL (treng PGHOST, PGPORT, PGUSER)
npm run build
```

`tests/lokal/start.sh` startar heile bakdelen lokalt med den ekte innloggingstenesta til Supabase, og `tests/lokal/gjennomgang.py` klikkar gjennom appen i Chrome. `supabase/seed_test.sql` er oppdikta testdata og skal aldri i produksjon.

## Publisering

Vil du byte ut appen i drift: set *Settings → Pages → Source* til *GitHub Actions*, legg `VITE_SUPABASE_URL` og `VITE_SUPABASE_KEY` under *Settings → Secrets and variables → Actions → Variables*, og flett `utvikling` til `main`.

Meir: [Tryggleik og personvern](docs/tryggleik-og-personvern.md) · [Drift, kopi og kostnader](docs/drift.md)
