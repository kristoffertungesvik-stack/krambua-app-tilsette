# Tryggleik og personvern

Ingen system er heilt trygge. Dette er kva som er gjort, og kva som står att av risiko.

## Slik er tilgangen bygd

- **Stengt som standard.** Alle tabellar har Row Level Security. Utan innlogging er ingenting ope. Ein innlogga person utan invitasjon ser ingenting.
- **Databasen avgjer, ikkje appen.** Tilsette kan ikkje skrive til timelister direkte. All stempling og retting går gjennom funksjonar som sjekkar reglane på serveren og brukar serveren si klokke.
- **Roller.** Tilsett ser vaktplanen og eigne timar. Leiar ser alle timar, lagar vakter og godkjenner. Eigar styrer òg roller, innstillingar, logg og kopi.
- **Tofaktor er obligatorisk** for alt i kontrollpanelet. Utan ho er leiar og eigar vanlege tilsette, også mot databasen.
- **Invitasjon.** Med Google held det at adressa er invitert, fordi Google har stadfesta ho. Med passord trengst òg ein eingongskode. Koden gjeld i 14 dagar og døyr etter åtte feil.
- **Eigne timar.** Leiar kan ikkje godkjenne sine eigne. Eigar kan, og då blir føringa merkt «sjølvgodkjent».
- **Logg.** Endringar blir lagra med tid, person, gammal og ny verdi og grunn. Loggen kan ikkje endrast frå appen.
- **På telefonen.** Innlogginga ligg kryptert i IndexedDB. Timar og namn blir ikkje lagra i localStorage eller i app-bufferen. Appen loggar ut etter 12 timar utan bruk for leiarar og 14 dagar for tilsette.

## Risiko som står att

| Risiko | Kva de kan gjere |
|---|---|
| Nokon låner ein ulåst telefon | Skjermlås. «Logg ut alle andre einingar» under Profil. Leiar kan slette innlogginga til ein tilsett |
| Leiar som ikkje har sett opp tofaktor enno, får passordet stole | Set opp tofaktor same dag som rolla blir gitt |
| Gratisversjonen av Supabase har ikkje tidsgrense på økter på serveren og sjekkar ikkje mot lekne passord | Bruk Google der det går. Pro-versjonen har begge delar |
| Utlogging ved inaktivitet skjer i appen, ikkje på serveren | Same som over |
| Den som har tilgang til Supabase-kontoen, ser alt | Tofaktor på Supabase, GitHub og Google |

## Personvern

| Opplysning | Kvifor | Kven ser det |
|---|---|---|
| Namn, rolle | Vaktplan og oppgåver | Alle tilsette |
| E-post | Innlogging | Personen sjølv og leiarar (invitasjonar) |
| Vakter | Planlegging | Alle tilsette |
| Stempling, pausar, timar | Løn og lovpålagd oversikt over arbeidstid | Personen sjølv og leiarar |
| Utførte oppgåver | Oppfølging av drifta | Alle tilsette |
| Meldingar i Krambua chat | Samarbeid | Alle tilsette |
| Meldingar mellom to | Samarbeid | Berre dei to i appen, heller ikkje eigaren. Den som har tilgang til Supabase-kontoen, kan teknisk sett lese databasen |
| Vaktbyte | Planlegging | Dei det gjeld og leiarar; vakter lagde ut til alle ser alle |
| Resultat av posisjonskontroll | Berre om det er slått på | Personen sjølv og leiarar |

- **Innsyn og eksport:** Profil → «Last ned alt som er lagra om meg».
- **Retting:** Timar → «Rett timane», eller gjennom leiar.
- **Sletting:** Deaktiver personen, og vel «Slett personopplysningane» når de ikkje lenger må ta vare på dei. Timetala står att utan namn.
- **Chat:** Sletta meldingar blir borte frå databasen, ikkje berre gøymde. Bestem kor lenge gamle meldingar skal liggje, og sei det til dei tilsette. Arbeidsgjevar har ikkje fri rett til å lese private meldingar mellom tilsette; sjå forskrift om arbeidsgjevar sitt innsyn i e-post.
- **Lagringstid:** Verksemda må sjølv fastsetje ho. Timelister kan vere del av rekneskapsmaterialet, så avklar med rekneskapsføraren før noko blir sletta.
- **Leverandørar:** Supabase (database og innlogging, Stockholm; selskapet er amerikansk, så skriv under databehandlaravtalen deira), GitHub (berre koden og den tomme appen), Google (berre innlogging, for dei som vel det).

## Posisjonskontroll

Av som standard. Databasen nektar å slå han på utan ei skriftleg vurdering og ein dato for drøfting. Når han er på, spør telefonen om posisjon berre når nokon trykkjer på stempleknappen. Koordinatane blir samanlikna med butikken og kasta; berre *innanfor*, *utanfor*, *usikker* eller *ikkje målt* blir lagra. Alle kan stemple utan posisjon.

Dette er eit kontrolltiltak etter arbeidsmiljølova kapittel 9: det krev sakleg grunn, drøfting med dei tilsette, informasjon og jamleg ny vurdering. Posisjon frå telefon kan vere feil eller forfalska og er ikkje eit bevis.

## Kva som er testa

`tests/db/tilgang.test.ts` prøver mellom anna: tilgang utan innlogging, å hente eller endre andre sine timar, å gi seg sjølv leiarrolle, å godkjenne eigne timar, å kome inn frå ei anna verksemd, å gjette koden, å stemple to gonger samstundes, og å ta over ein konto ved å registrere adressa på førehand. Ein uavhengig gjennomgang er ikkje gjort.
