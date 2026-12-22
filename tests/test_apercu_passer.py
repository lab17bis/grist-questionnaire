"""Aperçu : le passage des champs obligatoires. Lancer : PORT=… python3 tests/test_apercu_passer.py"""
import os, re, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 1300, 'height': 1000}).new_page()
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}, 'Age': {'type': 'Text'}}, 'lignes': []}},
            'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')
    # rend la première question obligatoire et ajoute une 2e étape
    pg.locator('li.ed-item .ed-choisir').first.click(); pg.wait_for_timeout(200)
    pg.locator('#p-obligatoire').check(force=True); pg.wait_for_timeout(200)
    pg.locator('[data-action="ajouter-etape"]').click(); pg.wait_for_timeout(200)
    pg.locator('.fr-segmented__element label', has_text='Aperçu').first.click(); pg.wait_for_selector('#apercu .qd-element')
    verifier('aperçu : case « Passer les champs obligatoires » présente et cochée', pg.locator('#apercu-passer').is_checked())
    pg.locator('#apercu button[type=submit]').first.click(); pg.wait_for_timeout(300)
    verifier('aperçu : on passe à l\'étape suivante sans rien renseigner', pg.locator('#apercu .fr-message--error').count() == 0 and pg.locator('#apercu .fr-fieldset--error, #apercu .fr-input-group--error').count() == 0)
    pg.locator('label[for="apercu-passer"]').click(); pg.wait_for_timeout(500)
    verifier('aperçu : décochée, la validation est de nouveau testée', not pg.locator('#apercu-passer').is_checked())
    pg.locator('#apercu button[type=submit]').first.click(); pg.wait_for_timeout(300)
    verifier('aperçu : champ obligatoire vide bloque', pg.locator('#apercu .fr-message--error, #apercu .fr-alert--error').count() >= 1)
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    print(f'{ok} réussis, {ko} échoués')
    b.close()
raise SystemExit(1 if ko else 0)
