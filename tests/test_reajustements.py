"""Questionnaire : démonstration et relecture avant envoi.
Lancer un serveur à la racine (python3 -m http.server 8846), puis : python3 tests/test_reajustements.py"""
import os, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom); ok += bool(cond); ko += (not cond)
PORT = os.environ.get('PORT', 8846); BASE = f'http://localhost:{PORT}/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    erreurs = []
    def page(suite='index.html?demo', l=1200, prep=None):
        pg = b.new_page(viewport={'width': l, 'height': 900}, locale='fr-FR'); pg.on('pageerror', lambda e: erreurs.append(str(e)))
        pg.route('https://**', lambda r: r.fulfill(status=200, body='', content_type='application/javascript'))
        if prep: prep(pg)
        pg.goto(BASE + suite); pg.wait_for_timeout(1800); return pg
    actif = lambda pg, k='id': pg.evaluate('k => document.activeElement[k]', k)
    pg = page('formulaire.html?demo')
    verifier('démonstration : formulaire fictif', pg.locator('.qd-etape:not([hidden])').count() == 1 and 'émonstration' in pg.locator('body').inner_text())
    for k in range(4):
        for e in pg.locator('.qd-etape:not([hidden]) input:not([type=radio]):not([type=checkbox]), .qd-etape:not([hidden]) textarea').all():
            if e.is_visible(): e.fill('a@exemple.fr' if e.get_attribute('type') == 'email' else 'Texte')
        for e in pg.locator('.qd-etape:not([hidden]) select').all(): e.select_option(index=1)
        for e in pg.locator('.qd-etape:not([hidden]) .qd-element:not([hidden]) input[type=radio] >> nth=0').all(): e.check(force=True)
        for e in pg.locator('.qd-etape:not([hidden]) .qd-element:not([hidden]) input[type=checkbox]').all(): e.check(force=True)
        if pg.locator('.qd-relire:not([hidden])').count(): break
        pg.click('.qd-actions [type=submit]'); pg.wait_for_timeout(300)
    verifier('relecture avant envoi', pg.locator('.qd-relire:not([hidden])').count() == 1 and 'Texte' in pg.locator('.qd-relire').inner_text())
    pg.locator('.qd-relire button').first.click(); pg.wait_for_timeout(200)
    verifier('modifier : retour à l\'étape', pg.locator('.qd-relire:not([hidden])').count() == 0)
    verifier('aucune erreur JavaScript', not erreurs)
    if erreurs: print(erreurs[:3])
    b.close()
print(f'{ok} OK, {ko} échec(s)'); raise SystemExit(1 if ko else 0)
