"""Går gjennom heile appen i ein ekte nettlesar mot den lokale bakdelen. Køyr start.sh først."""
import base64, hashlib, hmac, os, re, struct, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
APP = 'http://127.0.0.1:8801/krambua-app-tilsette/'; OUT = os.environ.get('OUT', '/tmp/bilete'); os.makedirs(OUT, exist_ok=True); DB = os.environ.get('DB', 'krambua_lokal')
sql = lambda q: subprocess.run(['psql', '-qAtX', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-c', q], check=True, capture_output=True, text=True).stdout.strip()
def totp(secret):
    k = base64.b32decode(secret + '=' * (-len(secret) % 8)); h = hmac.new(k, struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = h[-1] & 15
    return f'{(struct.unpack(">I", h[o:o + 4])[0] & 0x7fffffff) % 1000000:06d}'
errs = []
def page(b, **k):
    c = b.new_context(locale='nn-NO', timezone_id='Europe/Oslo', accept_downloads=True, **k); p = c.new_page(); p.set_default_timeout(9000); expect.set_options(timeout=9000)
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); p.on('pageerror', lambda e: errs.append('KRASJ ' + str(e))); return p
def shot(p, n): p.wait_for_timeout(550); p.screenshot(path=f'{OUT}/{n}.png')
def signup(p, mail):
    p.goto(APP); p.get_by_role('button', name='Fyrste gong').click(); p.get_by_label('E-post').fill(mail); p.get_by_label('Passord').fill('lokal-test-passord'); p.get_by_role('button', name='Lag innlogging').click()
btn = lambda p, n, **k: p.get_by_role('button', name=n, **k)
PH = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] + ([f"--use-file-for-fake-video-capture={os.environ['KAMERA']}"] if os.environ.get('KAMERA') else []))
    # eigar: utan invitasjon er alt stengt
    k = page(b, **PH); k.goto(APP); expect(k.get_by_role('heading', name='Hei! Logg inn')).to_be_visible(); shot(k, '01-innlogging')
    signup(k, 'eigar@test.invalid'); expect(k.get_by_text('Ingen invitasjon enno')).to_be_visible()
    sql("select private.setup_owner('eigar@test.invalid','Kari Testeigar','Testbutikken')"); subprocess.run(['psql', '-qX', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-f', 'supabase/seed_test.sql'], check=True)
    btn(k, 'Eg er invitert no').click(); expect(k.get_by_role('heading', name=re.compile('Kari'))).to_be_visible(); shot(k, '02-heim-eigar')
    # økta skal ikkje liggje lesbar i localStorage
    ls = k.evaluate('JSON.stringify(localStorage)'); assert 'token' not in ls and 'eyJ' not in ls, ls
    # tofaktor
    btn(k, 'Kontrollpanel').first.click(); expect(k.get_by_text('Set opp tofaktor')).to_be_visible(); shot(k, '03-tofaktor')
    k.get_by_text('Kan du ikkje skanne').click(); secret = k.locator('code').inner_text(); k.get_by_label('Kode', exact=True).fill('000000'); btn(k, 'Stadfest').click(); expect(k.get_by_text('Koden stemmer ikkje')).to_be_visible()
    k.get_by_label('Kode', exact=True).fill(totp(secret)); btn(k, 'Stadfest').click(); expect(k.get_by_role('heading', name='Oversikt')).to_be_visible(); expect(k.get_by_text('Folk i dag')).to_be_visible(); shot(k, '04-oversikt')
    # ny tilsett + invitasjon
    k.get_by_role('navigation').get_by_role('button', name='Tilsette').click(); shot(k, '05-tilsette'); btn(k, 'Ny', exact=True).click(); k.locator('input[name=name]').fill('Tor Nytilsett'); btn(k, 'Legg til').click(); k.locator('input[name=invite]').fill('Tor@test.invalid'); btn(k, 'Lag invitasjon').click()
    code = k.get_by_test_id('code').inner_text(); shot(k, '06-invitasjon'); btn(k, 'Lukk').click()
    m = sql("select id from memberships where display_name='Tor Nytilsett'"); o = sql('select id from organizations'); sql(f"insert into shifts (organization_id,member_id,starts_at,ends_at) values ('{o}','{m}',now()-interval '20 minutes',now()+interval '5 hours')")
    # tilsett
    s = page(b, **PH); signup(s, 'tor@test.invalid'); expect(s.get_by_text('Skriv inn koden din')).to_be_visible(); s.get_by_label('Kode').fill('FEILK-ODE22'); btn(s, 'Hald fram').click(); expect(s.get_by_text('Koden stemmer ikkje')).to_be_visible(); shot(s, '07-kode')
    s.get_by_label('Kode').fill(code); btn(s, 'Hald fram').click(); expect(btn(s, 'STEMPLE INN')).to_be_visible(); assert s.get_by_text('Kontrollpanel').count() == 0; shot(s, '08-heim-tilsett')
    btn(s, 'STEMPLE INN').click(); expect(s.get_by_role('timer')).to_be_visible(); assert btn(s, 'Start pause').count() == 0; s.locator('[role=checkbox]').first.click(); s.wait_for_timeout(1500); shot(s, '09-innstempla')
    # gjeremål per vakt
    btn(s, 'Gjeremål', exact=True).last.click(); expect(s.get_by_role('heading', name='Gjeremål')).to_be_visible(); btn(s, re.compile('Dagvakt')).click(); expect(s.get_by_text('Sjekk datoar')).to_be_visible(); btn(s, re.compile('Kveldsvakt')).click(); expect(s.get_by_text('Vask golv')).to_be_visible(); expect(s.locator('[role=checkbox][aria-checked=true]')).to_have_count(1); shot(s, '10-gjeremal')
    # tilsett prøver seg på kontrollpanelet via adressa
    s.goto(APP + '#admin-timelister'); s.reload(); expect(btn(s, 'Stemple ut')).to_be_visible(); assert s.get_by_text('Timelister').count() == 0
    btn(k, 'Oversikt').click(); expect(k.get_by_text('Tor Nytilsett')).to_be_visible(); k.wait_for_timeout(500); shot(k, '11-oversikt-live')
    # chat: til alle, svar, direkte melding, viktig
    btn(s, 'Chat').last.click(); btn(s, re.compile('Krambua chat')).click(); s.locator('textarea[name=melding]').fill('Hei alle! Me er tomme for is.'); btn(s, 'Send', exact=True).click(); expect(s.get_by_text('Hei alle! Me er tomme for is.')).to_be_visible(); s.wait_for_timeout(700); assert sql("select count(*) from chat_messages") == '1'
    btn(k, 'Tilsett', exact=True).first.click(); expect(k.locator('.tab .badge')).to_have_text('1', timeout=15000); btn(k, 'Chat').last.click(); shot(k, '12-chatliste'); btn(k, re.compile('Krambua chat')).click(); expect(k.get_by_text('Me er tomme for is')).to_be_visible(); k.locator('textarea[name=melding]').fill('Eg bestiller i dag. https://example.com/is'); btn(k, 'Send', exact=True).click()
    btn(k, 'Merk som viktig').click(); k.locator('textarea[name=melding]').fill('Butikken stenger kl. 15 på nyttårsaftan'); btn(k, 'Send', exact=True).click(); expect(s.get_by_text('stenger kl. 15')).to_be_visible(timeout=9000); expect(s.locator('a[href="https://example.com/is"]')).to_be_visible(); shot(s, '12-chat'); shot(k, '12-chat-eigar')
    btn(s, 'Tilbake').click(); btn(s, re.compile('Kari Testeigar')).click(); s.locator('textarea[name=melding]').fill('Berre til deg'); btn(s, 'Send', exact=True).click(); s.wait_for_timeout(700); s.get_by_role('button', name='Berre til deg').click(); btn(s, 'Slett').click(); expect(s.get_by_text('Sletta melding')).to_be_visible(); s.wait_for_timeout(500); assert sql("select count(*) from chat_messages where body='Berre til deg'") == '0'
    btn(s, 'Tilbake').click(); btn(s, 'Heim').last.click(); expect(s.get_by_text('stenger kl. 15')).to_be_visible(); expect(s.locator('.tab .badge')).to_have_count(0)
    # bestilling: ny vare, søk, dobbel, bestilt
    sql(f"insert into products (organization_id,ean,name) values ('{o}','5000112636833','Cola 0,5 l'),('{o}','5000112636834','Cola Zero 0,5 l')")
    btn(s, 'Bestill').last.click(); s.locator('input[name=vare]').fill('cola z'); btn(s, 'Cola Zero 0,5 l').click(); expect(s.get_by_text('Lagt til: Cola Zero')).to_be_visible(); s.locator('input[name=vare]').fill('5000112636834'); s.keyboard.press('Enter'); expect(s.get_by_text('står alt på lista')).to_be_visible()
    s.locator('input[name=vare]').fill('7039000000017'); s.keyboard.press('Enter'); expect(s.get_by_text('Ny strekkode')).to_be_visible(); s.locator('input[name=vare]').fill('Lakrisbåtar'); shot(s, '13-bestilling-ny'); btn(s, re.compile('Lagre og legg til')).click(); expect(s.get_by_role('checkbox', name=re.compile('Lakrisbåtar'))).to_be_visible(); s.wait_for_timeout(500); assert sql("select name from products where ean='7039000000017'") == 'Lakrisbåtar'
    s.get_by_role('checkbox', name=re.compile('Cola Zero')).click(); expect(s.get_by_text('Bestilt av Tor')).to_be_visible(); shot(s, '13-bestilling')
    # skannaren med falskt kamera som viser ein strekkode
    s.context.grant_permissions(['camera']); btn(s, 'Skann').click(); expect(s.get_by_text('inni ramma')).to_be_visible(); 
    if os.environ.get('KAMERA'): expect(s.get_by_text('Lagt til: Cola 0,5 l')).to_be_visible(timeout=15000)
    else: btn(s, 'Lukk').click()
    # vaktbyte: Tor gir onsdagsvakta si mot ei av vaktene til Kari
    kid = sql("select id from memberships where role='owner'"); sql(f"insert into shifts (organization_id,member_id,starts_at,ends_at) values ('{o}','{m}',date_trunc('day',now())+interval '20 days 9 hours',date_trunc('day',now())+interval '20 days 14 hours')"); mine = sql(f"select id from shifts where member_id='{m}' and starts_at>now()+interval '15 days'"); wk = sql("select ((date_trunc('week',now()+interval '20 days'))::date - date_trunc('week',now())::date)/7")
    btn(s, 'Vakter').last.click(); shot(s, '15-vakter')
    for _ in range(int(wk)): btn(s, 'Neste veke').click()
    btn(s, re.compile('Byt$')).click(); shot(s, '15-byt-1'); btn(s, 'Byt med ein person').click(); btn(s, re.compile('Kari Testeigar')).last.click(); s.locator('[role=radio]').nth(1).click(); shot(s, '15-byt-2'); btn(s, 'Send førespurnad').click(); expect(s.get_by_text('Ventar på svar frå Kari')).to_be_visible()
    theirs = sql(f"select return_shift_id from shift_swaps"); btn(k, 'Tilbake').click(); btn(k, 'Heim').last.click(); k.reload(); btn(k, re.compile('Nokon vil byte')).click(); shot(k, '15-spurd'); btn(k, 'Ja, eg kan').click(); expect(k.get_by_text('Ventar på leiaren')).to_be_visible(); assert sql(f"select member_id from shifts where id='{mine}'") == m
    btn(k, 'Kontrollpanel').first.click(); expect(k.get_by_text('Vaktbyte til godkjenning')).to_be_visible(); shot(k, '15-godkjenn'); btn(k, 'Godkjenn', exact=True).first.click(); expect(k.get_by_text('Vaktplanen er oppdatert')).to_be_visible(); assert sql(f"select member_id from shifts where id='{mine}'") == kid and sql(f"select member_id from shifts where id='{theirs}'") == m
    btn(s, 'Heim').last.click(); btn(s, 'Stemple ut').click(); expect(s.get_by_text('Dette står att')).to_be_visible(); s.get_by_role('dialog').get_by_role('button', name='Stemple ut').click(); expect(btn(s, 'STEMPLE INN')).to_be_visible(); expect(s.get_by_text('Takk for i dag')).to_be_visible(); s.wait_for_timeout(600)
    # manuell føring
    btn(s, re.compile('Timar denne månaden')).click(); btn(s, re.compile('Før timar')).click(); yd = sql("select ((now() at time zone 'Europe/Oslo')::date-1)::text"); s.locator('input[name=day]').fill(yd); s.locator('input[name=start]').fill('22:00'); s.locator('input[name=end]').fill('06:00')
    expect(s.get_by_text('sluttar dagen etter')).to_be_visible(); s.locator('input[name=start]').fill('10:00'); s.locator('input[name=end]').fill('14:30'); s.locator('input[name=why]').fill('Gløymde å stemple'); shot(s, '13-foer-timar'); btn(s, 'Lagre').click(); expect(s.get_by_text('Ført manuelt')).to_be_visible(); s.wait_for_timeout(3300); shot(s, '14-timar')
    btn(s, 'Heim').last.click(); btn(s, 'Profil').first.click(); shot(s, '16-profil')
    with s.expect_download() as d: btn(s, 'Last ned alt').click()
    assert 'Gløymde å stemple' in open(d.value.path(), encoding='utf8').read()
    # godkjenning, avvising og CSV
    k.get_by_role('navigation').get_by_role('button', name='Timelister').click(); k.locator('select').first.select_option(label='Tor Nytilsett'); expect(k.locator('[role=checkbox]')).to_have_count(2); shot(k, '17-timelister')
    btn(k, 'Eksporter timar').click(); tx = k.get_by_test_id('maanad').inner_text(); assert tx.startswith('Her kjem timane for') and 'Tor Nytilsett: 0 t' in tx, tx; shot(k, '17-eksport'); btn(k, 'Lukk').click(); expect(k.get_by_role('dialog')).to_have_count(0)
    k.locator('[role=checkbox]').nth(0).click(); shot(k, '18-valt'); btn(k, 'Avvis').click(); k.locator('input[name=why]').fill('Feil sluttid'); k.get_by_role('dialog').get_by_role('button', name='Avvis').click(); expect(k.locator('[role=checkbox]')).to_have_count(1)
    k.locator('[role=checkbox]').nth(0).click(); btn(k, 'Godkjenn', exact=True).click(); expect(k.get_by_text('Ingenting ventar')).to_be_visible()
    with k.expect_download() as d: btn(k, 'Alle føringar').click()
    csv = open(d.value.path(), encoding='utf-8-sig').read(); assert 'Tor Nytilsett;' in csv and 'Godkjent' in csv, csv
    btn(s, 'Heim').last.click(); s.reload(); expect(s.get_by_text('Må rettast')).to_be_visible()
    # vakt
    k.get_by_role('navigation').get_by_role('button', name='Vaktplan').click(); shot(k, '19-vaktplan-admin'); btn(k, re.compile('^Ny vakt')).last.click(); k.locator('select[name=who]').select_option(label='Tor Nytilsett'); k.locator('input[name=from]').fill('17:00'); k.locator('input[name=to]').fill('21:00'); btn(k, 'Lagre').click(); expect(k.get_by_text('Vakta er lagra')).to_be_visible(); expect(k.get_by_text('17:00–21:00')).to_be_visible()
    # innstillingar og GPS
    btn(k, 'Oppsett').click(); expect(k.get_by_text('Posisjonskontroll')).to_be_visible(); expect(btn(k, 'Slå på')).to_be_disabled(); shot(k, '20-oppsett'); k.locator('textarea[name=gps]').fill('Oppdikta testvurdering: drøfta med dei tilsette, vurderer på nytt om eit halvt år.'); k.locator('input[name=gpsd]').fill('2026-12-01'); btn(k, 'Slå på').click(); expect(k.get_by_text('Posisjonskontroll er på')).to_be_visible()
    # stempling med GPS: innanfor, og nekta
    s.context.grant_permissions(['geolocation']); s.context.set_geolocation({'latitude': 59.7301, 'longitude': 5.9401, 'accuracy': 12}); s.reload(); btn(s, 'STEMPLE INN').click(); expect(s.get_by_role('timer')).to_be_visible(); assert sql(f"select geo_in from time_entries where member_id='{m}' order by started_at desc limit 1") == 'inside'
    s.context.clear_permissions(); btn(s, 'Stemple ut').click(); s.get_by_role('dialog').get_by_role('button', name='Stemple ut').click(); expect(btn(s, 'STEMPLE INN')).to_be_visible(timeout=20000); assert sql(f"select geo_out from time_entries where member_id='{m}' order by started_at desc limit 1") == 'unavailable'
    # sikkerheitskopi, og import av fil frå den gamle appen (to gonger: ingenting blir dobbelt)
    k.goto(APP + '#admin-oppsett')
    with k.expect_download() as d: btn(k, re.compile('Last ned sikkerheitskopi')).click()
    d.value.save_as('/tmp/kopi.json')
    if os.environ.get('GAMMAL'):
        for want in ('56 oppgåver, 812 avkryssingar', '0 oppgåver, 0 avkryssingar'): k.locator('input[name=import]').set_input_files(os.environ['GAMMAL']); expect(k.get_by_text(want)).to_be_visible(timeout=60000)
    # deaktivering verkar med ein gong
    k.get_by_role('navigation').get_by_role('button', name='Tilsette').click(); btn(k, re.compile('Tor Nytilsett')).click(); btn(k, 'Deaktiver').click(); k.get_by_role('dialog', name='Deaktivere').get_by_role('button', name='Deaktiver').click(); expect(k.get_by_text('Deaktiverte')).to_be_visible(); s.reload(); expect(s.get_by_text('Ingen invitasjon enno')).to_be_visible()
    # språk
    btn(k, 'Tilsett', exact=True).first.click(); btn(k, 'Profil').first.click(); btn(k, 'English').click(); expect(k.get_by_role('button', name='Home').last).to_be_visible(); btn(k, 'Nynorsk').click()
    # PC og mørk modus med same konto (innlogging på nytt + tofaktor)
    for name, dark in (('pc', False), ('mork', True)):
        q = page(b, viewport={'width': 1360, 'height': 900} if name == 'pc' else PH['viewport'], color_scheme='dark' if dark else 'light', device_scale_factor=1.5); q.goto(APP); q.get_by_label('E-post').fill('eigar@test.invalid'); q.get_by_label('Passord').fill('lokal-test-passord'); btn(q, 'Logg inn').last.click(); expect(q.get_by_role('heading', name=re.compile('Kari'))).to_be_visible(); q.wait_for_timeout(500); shot(q, f'30-{name}-heim')
        q.goto(APP + '#admin'); expect(q.get_by_text('Stadfest at det er deg')).to_be_visible(); 
        for _ in range(3):
            q.get_by_label('Kode', exact=True).fill(totp(secret)); btn(q, 'Stadfest').last.click()
            try: expect(q.get_by_text('Folk i dag')).to_be_visible(timeout=3000); break
            except AssertionError: time.sleep(31 - time.time() % 30)
        shot(q, f'31-{name}-oversikt'); q.goto(APP + '#admin-timelister'); expect(q.get_by_role('heading', name='Per person')).to_be_visible(); shot(q, f'32-{name}-timelister'); q.goto(APP + '#admin-vakter'); q.wait_for_timeout(700); shot(q, f'33-{name}-vakter')
    # vassrett rulling skal ikkje finnast på smal telefon
    n = page(b, viewport={'width': 320, 'height': 640}); n.goto(APP); n.get_by_label('E-post').fill('eigar@test.invalid'); n.get_by_label('Passord').fill('lokal-test-passord'); btn(n, 'Logg inn').last.click()
    for r in ('', 'gjeremal', 'vakter', 'bestill', 'chat', 'chat-alle', 'timar', 'profil'): n.goto(APP + '#/' + r); n.wait_for_timeout(600); w = n.evaluate('document.documentElement.scrollWidth'); assert w <= 320, (r, w)
    n.goto(APP + '#'); shot(n, '40-smal'); b.close()
bad = [e for e in errs if not re.search(r'status of (400|422|403)', e)]; print('feil i konsollen:', bad or 'ingen'); print('OK' if not bad else 'FEIL'); sys.exit(bool(bad))
