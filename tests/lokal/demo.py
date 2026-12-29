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
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=not os.environ.get('RAMME'), has_touch=True, timezone_id='Europe/Oslo'); p = c.new_page(); p.set_default_timeout(7000)
    p.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); p.on('pageerror', lambda e: errs.append('KRASJ ' + str(e)))
    # same slags innestengde ramme som førehandsvisinga
    p.goto('http://127.0.0.1:8811/' + ('ramme' if os.environ.get('RAMME') else 'index.html')); f = p.frame_locator('iframe') if os.environ.get('RAMME') else p; B = lambda n, **k: f.get_by_role('button', name=n, **k); shot = lambda n: (p.wait_for_timeout(500), p.screenshot(path=f'{out}/demo-{n}.png'))
    expect(B('STEMPLE INN')).to_be_visible(); shot('1'); B('STEMPLE INN').click(); expect(f.get_by_role('timer')).to_be_visible(); f.locator('[role=checkbox]').first.click(); p.wait_for_timeout(2300)
    H = lambda n: expect(f.get_by_role('heading', name=n).first).to_be_visible(); T = lambda n: f.locator('.tab', has_text=n).click()
    T('Gjeremål'); H('Gjeremål'); shot('2'); T('Vakter'); H('Vakter'); shot('3'); B('Ja, eg kan').click(); expect(f.get_by_text('Ventar på leiaren')).to_be_visible()
    B(re.compile('Byt$')).first.click(); B('Byt med ein person').click(); B(re.compile('Ida Eksempel')).last.click(); f.locator('[role=radio]').nth(1).click(); shot('4'); B('Send førespurnad').click(); expect(f.get_by_role('dialog')).to_have_count(0); p.wait_for_timeout(2300)
    T('Bestill'); H('Må bestillast'); f.locator('input[name=vare]').fill('cola'); B('Cola Zero 0,5 l').click(); expect(f.get_by_text('Lagt til')).to_be_visible(); p.wait_for_timeout(2300); f.locator('input[name=vare]').fill('kaff'); p.wait_for_timeout(400); shot('5'); f.locator('input[name=vare]').fill('')
    T('Chat'); H('Chat'); shot('6'); B(re.compile('Krambua chat')).click(); f.locator('textarea').fill('Hei alle! Hugs at me stenger tidleg på nyttårsaftan.'); B('Send', exact=True).click(); expect(f.get_by_text('Fekk det med meg')).to_be_visible(timeout=9000); shot('7'); B('Tilbake').click()
    T('Heim'); B('Kontrollpanel').click(); expect(f.get_by_text('Vaktbyte til godkjenning')).to_be_visible(); shot('8'); B('Godkjenn', exact=True).first.click(); expect(f.get_by_text('Vaktplanen er oppdatert')).to_be_visible()
    T('Timelister'); B('Eksporter timar').click(); expect(f.get_by_text('Her kjem timane for')).to_be_visible(); shot('9'); B('Lukk').click(); expect(f.get_by_role('dialog')).to_have_count(0)
    for n, h in (('Tilsette', 'Tilsette'), ('Vaktplan', 'Vaktplan'), ('Oppsett', 'Oppsett')): T(n); H(h)
    B('Tilsett', exact=True).first.click(); B('Profil').first.click(); B('Logg ut', exact=True).click(); expect(f.get_by_text('Hei! Logg inn')).to_be_visible(); b.close()
print('feil:', errs or 'ingen')
