import sys, threading, functools, http.server
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
SITE = __import__('os').path.join(__import__('os').path.dirname(__file__), '..')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8773), functools.partial(Q, directory=SITE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
t = lambda pg, s, n=500: pg.inner_text(s)[:n].replace('\n', ' | ')
D = {0: ([[2, 2]], [3]), 3: ([[2, 3], [2, 4], [3, 4], [5, 6]], [7]),
     7: ([[2, 3], [2, 5], [3, 5], [6, 7], [8, 4], [8, 9], [4, 9], [10, 11], [5, 9]], [12, 13]),
     8: ([[2, 3], [2, 6], [3, 6], [7, 8], [3, 4], [3, 10], [4, 10], [11, 12], [4, 5], [4, 14], [5, 14], [15, 16], [14, 16]], [9, 13, 17, 18])}
def build(pg, lv):
    gates, outs = D[lv]
    pg.click(f'#levels li[data-i="{lv}"]'); pg.wait_for_timeout(300); pg.click('#reset'); pg.wait_for_timeout(200)
    for k, (a, b) in enumerate(gates):
        pg.click('#add'); pg.wait_for_timeout(60)
        pg.select_option(f'#gates select[data-k="{k}"][data-p="0"]', str(a)); pg.select_option(f'#gates select[data-k="{k}"][data-p="1"]', str(b))
    for i, s in enumerate(outs): pg.select_option(f'#outs select[data-o="{i}"]', str(s))
    pg.click('#check'); pg.wait_for_selector('#verdict .pass, #verdict .fail', timeout=60000); pg.wait_for_timeout(300)
    print('LEVEL', lv, t(pg, '#verdict', 400)); print('   ', t(pg, '#count', 200))
with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge'); ctx = b.new_context(viewport={'width': 1440, 'height': 1000}); pg = ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('http://127.0.0.1:8773/'); pg.wait_for_timeout(1200)
    print('START', t(pg, '#title'), '|', t(pg, '#refline', 300))
    for lv in (0, 3, 7, 8): build(pg, lv)
    pg.click('#levels li[data-i="7"]'); pg.wait_for_timeout(300); pg.click('#check'); pg.wait_for_selector('#verdict .pass', timeout=60000)
    pg.click('#table tbody tr[data-x="5"]'); pg.wait_for_timeout(300)
    pg.screenshot(path='shot_full.png', full_page=False)
    print('NAV', t(pg, '#levels', 400), '|', t(pg, '#progress'))
    pg.click('#export'); pg.wait_for_timeout(2500); print('EXPORT', pg.input_value('#exporthex')[:160].replace('\n', ' | '), '|', t(pg, '#exportcost', 300))
    pg.evaluate("navigator.clipboard && 0"); link = pg.evaluate("(() => { const w={}; const s=JSON.parse(localStorage.getItem('first-tapeout.v1')); for (const k in s) if (s[k].passed) w[k]={g:s[k].gates,o:s[k].outs}; return location.origin+location.pathname+'?work='+btoa(JSON.stringify(w)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); })()")
    pg2 = b.new_page(); pg2.goto(link); pg2.wait_for_timeout(9000); print('REVIEW', t(pg2, '#review', 700))
    print('ERRORS', errs[:6]); b.close()
srv.shutdown()
