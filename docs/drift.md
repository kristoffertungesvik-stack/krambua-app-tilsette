# Drift, kopi og kostnader

## Kostnader

| Teneste | I dag | Når kan det koste |
|---|---|---|
| Supabase | 0 kr | Gratis har 500 MB database, to aktive prosjekt og ingen automatisk kopi. Prosjektet blir sett på pause om det er lite i bruk i ei veke. Pro kostar 25 dollar i månaden og er ikkje naudsynt for å starte |
| GitHub | Abonnementet du har | – |
| Google-innlogging | 0 kr | – |

Etter overgangen kan det gamle Supabase-prosjektet leggjast ned.

## Sikkerheitskopi

Gratisversjonen tek ingen kopi. Kvar veke, og alltid før endringar i databasen:

- **Enklast:** Kontrollpanel → Oppsett → «Last ned sikkerheitskopi». Fila inneheld personopplysningar, og alt utanom private meldingar mellom andre. Legg ho på ein kryptert disk, ikkje i GitHub eller i ei delt mappe.
- **Heilt fullstendig**, med innloggingar: `supabase db dump` med Supabase CLI.

## Gjenoppretting

1. Lag eit nytt Supabase-prosjekt og køyr migreringane.
2. `node scripts/gjenopprett.mjs krambua-sikkerheitskopi-DATO.json > gjenopprett.sql`
3. Køyr `gjenopprett.sql` i det nye prosjektet. Er fila for stor for SQL Editor, bruk `psql`.
4. Logg inn i appen, køyr `supabase/oppsett_eigar.sql` med nøyaktig same namn som før, og inviter dei andre på nytt.

Prøv dette éin gong i halvåret. Ein kopi som ikkje er prøvd, er ikkje ein kopi.

## Mista tofaktor

- **Leiar:** eigaren vel personen under Tilsette → «Gløymt passord eller ny telefon».
- **Eigar:** Supabase → Authentication → Users → vel brukaren → fjern faktoren. Ha difor alltid tofaktor på sjølve Supabase-kontoen.
