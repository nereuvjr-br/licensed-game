"""Cria public/pix/ (QR Code e dados do botão "Contribuir com Pix") a partir das variáveis PIX_* do .env.

Uso: pip install reportlab && python tools/pix.py
"""
import json
from pathlib import Path
from reportlab.graphics.barcode import qrencoder as q

ROOT = Path(__file__).resolve().parent.parent
env = dict(l.split('=', 1) for l in (ROOT / '.env').read_text(encoding='utf8').splitlines() if '=' in l and not l.startswith('#'))
env = {k.strip(): v.strip().strip('"') for k, v in env.items()}
if not env.get('PIX_KEY') or not env.get('PIX_NAME'):
    raise SystemExit('Preencha PIX_KEY e PIX_NAME no .env')
KEY = env['PIX_KEY']
NAME, CITY = env['PIX_NAME'].upper()[:25], env.get('PIX_CITY', 'BRASIL').upper()[:15]
if not (NAME + CITY).isascii():
    raise SystemExit('PIX_NAME e PIX_CITY precisam ser sem acento')

def f(i, v): return f'{i}{len(v):02d}{v}'
def crc(s):
    c = 0xFFFF
    for b in s.encode():
        c ^= b << 8
        for _ in range(8): c = ((c << 1) ^ 0x1021 if c & 0x8000 else c << 1) & 0xFFFF
    return f'{c:04X}'

body = (f('00', '01') + f('26', f('00', 'br.gov.bcb.pix') + f('01', KEY)) + f('52', '0000') + f('53', '986')
        + f('58', 'BR') + f('59', NAME) + f('60', CITY) + f('62', f('05', '***')) + '6304')
code = body + crc(body)

qr = q.QRCode(None, q.QRErrorCorrectLevel.M)
qr.addData(code)
qr.make()
n = qr.getModuleCount()
path = ''.join(f'M{x + 4} {y + 4}h1v1h-1z' for y in range(n) for x in range(n) if qr.isDark(y, x))
out = ROOT / 'public/pix'
out.mkdir(exist_ok=True)
(out / 'qr.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n + 8} {n + 8}" shape-rendering="crispEdges">'
               f'<path fill="#fff" d="M0 0h{n + 8}v{n + 8}H0z"/><path d="{path}"/></svg>', encoding='utf8', newline='\n')
(out / 'pix.json').write_text(json.dumps({
    'key': env.get('PIX_KEY_LABEL') or KEY, 'name': env['PIX_NAME'], 'bank': env.get('PIX_BANK', ''), 'code': code,
}, ensure_ascii=False), encoding='utf8')
print(code)
