import mimetypes, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path('/workspace/verse/retire-insurance-lab')
BASE='https://local.test/'
def serve(route):
    url=route.request.url; path=url[len(BASE):].split('?')[0].split('#')[0] or 'index.html'
    t=(ROOT/path).resolve()
    if not str(t).startswith(str(ROOT)) or not t.exists() or t.is_dir():
        route.fulfill(status=404, body='nf', content_type='text/plain'); return
    route.fulfill(status=200, body=t.read_bytes(), content_type=mimetypes.guess_type(str(t))[0] or 'application/octet-stream')
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(accept_downloads=True)
    c.route(BASE+'**', serve); pg=c.new_page()
    pg.on('console', lambda m: print('CONSOLE', m.type, m.text))
    pg.on('pageerror', lambda e: print('PAGEERROR', e))
    pg.goto(BASE); pg.click('#demo-1'); pg.wait_for_timeout(400)
    print('big:', pg.inner_text('#r1-big'))
    pg.on('download', lambda d: print('DOWNLOAD', d.suggested_filename))
    pg.click('#card-1'); pg.wait_for_timeout(2000)
    print('toast:', pg.inner_text('#toast'))
    print('canvas len:', pg.evaluate("document.getElementById('canvas-1').toDataURL('image/png').length"))
    print('current:', pg.evaluate("document.querySelector('#r1-big').textContent"))
    b.close()
