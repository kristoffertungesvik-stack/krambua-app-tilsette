"""Klikkar gjennom demoen: python3 tests/lokal/demo.py (etter npm run build:demo)"""
import functools, http.server, os, re, threading
from playwright.sync_api import sync_playwright, expect
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(s): s.send_header('Access-Control-Allow-Origin', '*'); super().end_headers()
    def do_GET(s):
        if s.path != '/ramme': return super().do_GET()
        s.send_response(200); s.send_header('Content-Type', 'text/html'); s.end_headers(); s.wfile.write(b'<meta name=viewport content="width=device-width"><style>body{margin:0}iframe{display:block;border:0;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts allow-forms" src="/index.html"></iframe>')
    def log_message(s, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8811), functools.partial(H, directory='dist-demo')); threading.Thread(target=srv.serve_forever, daemon=True).start()
errs = []; out = os.environ.get('OUT', '/tmp/bilete')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-proxy-server'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, timezone_id='Europe/Oslo'); p = c.new_page(); p.set_default_timeout(7000)
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); p.on('pageerror', lambda e: errs.append('KRASJ ' + str(e)))
    # same slags innestengde ramme som førehandsvisinga
    p.goto('http://127.0.0.1:8811/ramme'); f = p.frame_locator('iframe'); B = lambda n, **k: f.get_by_role('button', name=n, **k); shot = lambda n: (p.wait_for_timeout(500), p.screenshot(path=f'{out}/demo-{n}.png'))
    expect(B('STEMPLE INN')).to_be_visible(); shot('1'); B('STEMPLE INN').click(); expect(f.get_by_role('timer')).to_be_visible(); f.locator('[role=checkbox]').first.click(); B('Start pause').click(); B('Avslutt pause').click(); shot('2'); B('Stemple ut').click(); f.get_by_role('dialog').get_by_role('button', name='Stemple ut').click(); expect(B('STEMPLE INN')).to_be_visible()
    for n in ('Vaktplan', 'Stemple', 'Timar', 'Profil', 'Heim'): B(n, exact=True).last.click(); p.wait_for_timeout(250)
    B('Kontrollpanel').click(); expect(f.get_by_text('Folk i dag')).to_be_visible(); expect(f.get_by_text('Ida Eksempel').first).to_be_visible(); shot('3')
    B('Timelister', exact=True).last.click(); f.locator('[role=checkbox]').first.click(); B('Godkjenn', exact=True).click(); expect(f.get_by_text('Godkjent').first).to_be_visible(); shot('4')
    B('Tilsette', exact=True).last.click(); expect(f.get_by_role('heading', name='Tilsette')).to_be_visible(); B(re.compile('Ola Dømesen')).click(); f.locator('input[name=invite]').fill('ola@test.invalid'); B('Lag invitasjon').click(); expect(f.get_by_test_id('code')).to_be_visible(); B('Lukk').click(); expect(f.get_by_role('dialog')).to_have_count(0)
    B('Vaktplan', exact=True).last.click(); expect(f.get_by_role('heading', name='Vaktplan')).to_be_visible(); B(re.compile('^Ny vakt')).first.click(); f.locator('input[name=from]').fill('10:00'); f.locator('input[name=to]').fill('12:00'); B('Lagre').click(); expect(f.get_by_text('10:00–12:00')).to_be_visible()
    B('Oppsett', exact=True).last.click(); expect(f.get_by_text('Logg', exact=True)).to_be_visible(); B('Tilsett', exact=True).first.click(); B('Profil', exact=True).last.click(); B('Logg ut', exact=True).click(); expect(f.get_by_text('Hei! Logg inn')).to_be_visible(); b.close()
print('feil:', errs or 'ingen')
