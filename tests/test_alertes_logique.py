"""Alertes de logique dans l'éditeur : une condition qui vise une question placée après est signalée tout de suite
(sur l'élément et en tête), sans rien verrouiller ; l'alerte disparaît quand l'ordre est rétabli.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_alertes_logique.py"""
import os, re, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
q = lambda i, lib, **k: dict({'id': i, 'genre': 'question', 'colonne': lib, 'type': 'Text', 'libelle': lib, 'obligatoire': False, 'affichage': 'court'}, **k)
config = {'version': 1, 'titre': 'T', 'etapes': [{'id': 'e1', 'titre': 'Une', 'elements': [
    q('a', 'Premiere'),
    q('b', 'Seconde', condition={'mode': 'toutes', 'regles': [{'element': 'a', 'operateur': 'rempli'}]})]}]}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 1400, 'height': 1100}).new_page()
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    mock = {'tables': {'T': {'colonnes': {'Premiere': {'type': 'Text'}, 'Seconde': {'type': 'Text'},
                                         'Config_questionnaire': {'type': 'Text', 'description': json.dumps(config)}}, 'lignes': []}},
            'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')
    verifier('ordre correct : aucune alerte', pg.locator('.ed-alerte, .ed-bandeau-problemes').count() == 0)
    # Liste : descendre la première question sous celle qui en dépend
    pg.locator('li.ed-item[data-id="a"] [data-action="descendre-element"]').click(); pg.wait_for_timeout(300)
    verifier('Liste : alerte sur la question dépendante', pg.locator('li.ed-item[data-id="b"] .ed-alerte').count() == 1 and 'placée après' in pg.locator('li.ed-item[data-id="b"] .ed-alerte').inner_text())
    verifier('Liste : bandeau « point à corriger » en tête', pg.locator('.ed-bandeau-problemes').count() == 1 and '1 point' in pg.locator('.ed-bandeau-problemes').inner_text())
    verifier('rien n\'est verrouillé : la question reste modifiable', pg.locator('li.ed-item[data-id="b"] [data-action="choisir-element"]').is_enabled())
    # Construction
    pg.locator('label[for=ed-mode-construction]').click(); pg.wait_for_selector('.ed-bloc')
    verifier('Construction : alerte dans la fiche dépendante', pg.locator('.ed-bloc[data-id="b"] .ed-alerte').count() == 1)
    pg.locator('.ed-bloc[data-id="a"] [data-action="monter-element"]').click(); pg.wait_for_timeout(300)
    verifier('Construction : l\'alerte disparaît quand l\'ordre est rétabli', pg.locator('.ed-alerte, .ed-bandeau-problemes').count() == 0)
    # Question qui vise elle-même
    pg.evaluate('''() => { const M = window.QuestionnaireMoteur; window.__p = M.verifierConfig({etapes:[{id:'e',elements:[{id:'x',genre:'question',colonne:'X',type:'Text',libelle:'X',condition:{mode:'toutes',regles:[{element:'x',operateur:'rempli'}]}}]}]}); }''')
    verifier('une condition sur soi-même est signalée', 'elle-même' in ' '.join(pg.evaluate('window.__p')))
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'\n{ok} OK {ko} échec(s)'); raise SystemExit(1 if ko else 0)
