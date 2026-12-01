"""Import JSON : les colonnes absentes de la table sont créées à l'enregistrement, avec le nom voulu ;
une question sans colonne n'est jamais enregistrée en silence.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_import.py"""
import os, re, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
conf = {'version': 1, 'titre': 'Importé', 'etapes': [{'id': 'e1', 'titre': 'Étape', 'elements': [
    {'id': 'q1', 'genre': 'question', 'colonne': 'Nom', 'libelle': 'Nom', 'type': 'Text'},
    {'id': 'q2', 'genre': 'question', 'colonne': 'Obstacles_vus', 'libelle': 'Obstacles rencontrés', 'type': 'ChoiceList', 'choix': ['Temps', 'Outils'], 'autre': True, 'colonneAutre': 'Obstacles_vus_precision'},
    {'id': 'q3', 'genre': 'question', 'colonne': 'Note_globale', 'libelle': 'Note', 'type': 'Int'},
    {'id': 'm1', 'genre': 'matrice', 'libelle': 'Avis', 'colonnesChoix': ['Non', 'Oui'], 'lignes': [{'libelle': 'Accueil', 'colonne': 'Avis_accueil'}]}]}]}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1400, 'height': 1100})
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}}, 'lignes': []}}, 'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')
    cols = lambda: pg.evaluate('window.MOCK.tables.T.colonnes')
    pg.locator('.fr-segmented__element label', has_text='Export et import').first.click()
    pg.locator('#config-json').fill(json.dumps(conf))
    pg.locator('[data-action="importer"]').click()
    msg = pg.locator('#message').inner_text()
    verifier('import : avertit des colonnes qui seront créées', '4 colonne(s)' in msg and 'Obstacles_vus' in msg and 'Note_globale' in msg and 'Avis_accueil' in msg)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(900)
    c = cols()
    verifier('enregistrement : colonnes créées sous le nom du JSON', 'Obstacles_vus' in c and 'Note_globale' in c)
    verifier('enregistrement : types et choix repris', c['Obstacles_vus']['type'] == 'ChoiceList' and 'Temps' in c['Obstacles_vus']['widgetOptions'] and c['Note_globale']['type'] == 'Int')
    k = json.loads(c['Config_questionnaire']['description'])
    els = k['etapes'][0]['elements']
    q2 = [e for e in els if e['id'] == 'q2'][0]
    verifier('configuration : colonne reliée, plus de marqueur', q2['colonne'] == 'Obstacles_vus' and 'aCreer' not in q2 and 'colonneVoulue' not in q2)
    verifier('précision de « Autre » et ligne de tableau recréées', q2.get('colonneAutre') in c and c[q2['colonneAutre']]['type'] == 'Text' and els[3]['lignes'][0]['colonne'] in c)
    verifier('statut « Enregistré »', 'Enregistré' in pg.locator('#etat').inner_text() and 'Non' not in pg.locator('#etat').inner_text())
    # Garde-fou : une colonne supprimée après coup n'est pas enregistrée en silence
    pg.evaluate("delete window.MOCK.tables.T.colonnes.Note_globale")
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    verifier('garde-fou : question sans colonne signalée, pas « Enregistré »', 'absente' in pg.locator('#message').inner_text() and 'Non' in pg.locator('#etat').inner_text())
    verifier('aucune erreur JavaScript', not erreurs)
    if erreurs: print(erreurs)
    b.close()
print(f'\n{ok} réussis, {ko} échecs')
raise SystemExit(1 if ko else 0)
