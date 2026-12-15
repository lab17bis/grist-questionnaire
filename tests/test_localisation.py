"""Adresse et établissement : suggestions, colonnes liées remplies, réglages et création des colonnes.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_localisation.py"""
import os, re, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
BAN = {'features': [{'properties': {'label': '17 Boulevard de la Paix 51100 Reims', 'name': '17 Boulevard de la Paix', 'postcode': '51100', 'city': 'Reims', 'citycode': '51454', 'context': '51, Marne, Grand Est'}, 'geometry': {'coordinates': [4.03, 49.25]}}]}
ANN = {'results': [{'identifiant_de_l_etablissement': '0511901P', 'nom_etablissement': 'Lycée Colbert', 'nom_commune': 'Reims', 'type_etablissement': 'Lycée', 'adresse_1': '56 rue du Docteur Schweitzer', 'code_postal': '51096', 'libelle_departement': 'Marne', 'libelle_region': 'Grand Est', 'libelle_academie': 'Reims', 'statut_public_prive': 'Public', 'mail': 'ce@exemple.fr', 'telephone': '03'}]}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_context(viewport={'width': 1300, 'height': 1000}).new_page()
    erreurs = []; appels = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    def ban(r): appels.append(r.request.url); r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(BAN))
    def ann(r): appels.append(r.request.url); r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(ANN))
    pg.route(re.compile(r'^https://api-adresse\.data\.gouv\.fr/'), ban)
    pg.route(re.compile(r'^https://data\.education\.gouv\.fr/'), ann)
    GEO = [{'nom': 'Reims', 'code': '51454', 'codesPostaux': ['51100'], 'departement': {'nom': 'Marne'}, 'region': {'nom': 'Grand Est'}, 'epci': {'nom': 'CU du Grand Reims'}}]
    def geo(r): appels.append(r.request.url); r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(GEO if '/communes' in r.request.url else [{'nom': 'CU du Grand Reims', 'code': '200067213'}]))
    pg.route(re.compile(r'^https://geo\.api\.gouv\.fr/'), geo)
    mock = {'tables': {'T': {'colonnes': {'Code': {'type': 'Text'}}, 'lignes': []}}, 'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')

    pg.evaluate("""() => {
      const R = window.QuestionnaireRendu;
      const div = document.createElement('div'); div.id = 'essai'; document.body.appendChild(div);
      window.ENVOYE = null;
      R.monter(div, { config: { titre: 'T', etapes: [{ id: 'e1', titre: '', elements: [
        { id: 'a', genre: 'question', colonne: 'Adr', libelle: 'Adresse', type: 'Text', affichage: 'adresse', remplit: { commune: 'Commune', departement: 'Dep', latitude: 'Lat', voie: null } },
        { id: 'e', genre: 'question', colonne: 'Etab', libelle: 'Établissement', type: 'Text', affichage: 'etablissement', remplit: { uai: 'UAI', commune: 'Ville' } }] }] },
        champs: {}, envoyer: async (c) => { window.ENVOYE = c; } });
    }""")
    pg.locator('#essai #q-a').fill('17 boulevard paix'); pg.wait_for_timeout(700)
    verifier('adresse : suggestion affichée', pg.locator('#essai #q-a-lieux li').count() == 1 and 'Reims' in pg.locator('#essai #q-a-lieux li').inner_text())
    verifier('adresse : combobox accessible', pg.locator('#essai #q-a').get_attribute('aria-expanded') == 'true')
    pg.locator('#essai #q-a-lieux li').dispatch_event('mousedown'); pg.wait_for_timeout(200)
    verifier('adresse : texte choisi dans le champ', pg.locator('#essai #q-a').input_value() == '17 Boulevard de la Paix 51100 Reims')
    pg.locator('#essai #q-e').fill('colbert'); pg.wait_for_timeout(700)
    pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    verifier('établissement : choix au clavier', pg.locator('#essai #q-e').input_value() == 'Lycée Colbert (Reims)', pg.locator('#essai #q-e').input_value())
    verifier('annuaire interrogé sur le jeu de données', any('fr-en-annuaire-education' in u for u in appels), appels)
    verifier('annuaire : un critère de recherche par mot', any('search%28%22' in u or 'search("' in u for u in appels), appels)
    pg.locator('#essai button[type=submit]').click(); pg.wait_for_timeout(500)
    env = pg.evaluate('window.ENVOYE') or {}
    verifier('envoi : colonnes liées remplies (adresse)', env.get('Commune') == 'Reims' and env.get('Dep') == 'Marne' and env.get('Lat') == 49.25, env)
    verifier('envoi : colonne non créée ignorée', 'voie' not in env and None not in env, env)
    verifier('envoi : colonnes liées remplies (établissement)', env.get('UAI') == '0511901P' and env.get('Ville') == 'Reims', env)
    verifier('envoi : réponse libre conservée', env.get('Adr') == '17 Boulevard de la Paix 51100 Reims' and env.get('Etab') == 'Lycée Colbert (Reims)', env)

    # Commune, EPCI, pays
    pg.evaluate("document.getElementById('essai').remove()")
    pg.evaluate("""() => {
      const div = document.createElement('div'); div.id = 'essai'; document.body.appendChild(div); window.ENVOYE = null;
      window.QuestionnaireRendu.monter(div, { config: { titre: 'T', etapes: [{ id: 'e1', titre: '', elements: [
        { id: 'c', genre: 'question', colonne: 'Ville', libelle: 'Commune', type: 'Text', affichage: 'commune', remplit: { departement: 'Dep', epci: 'Interco' } },
        { id: 'i', genre: 'question', colonne: 'Epci', libelle: 'EPCI', type: 'Text', affichage: 'epci', remplit: { codeepci: 'Siren' } },
        { id: 'y', genre: 'question', colonne: 'Pays', libelle: 'Pays', type: 'Text', affichage: 'pays', remplit: { codepays: 'Iso' } }] }] },
        champs: {}, envoyer: async (c) => { window.ENVOYE = c; } });
    }""")
    pg.locator('#essai #q-c').fill('reims'); pg.wait_for_timeout(700); pg.locator('#essai #q-c-lieux li').dispatch_event('mousedown')
    pg.locator('#essai #q-i').fill('reims'); pg.wait_for_timeout(700); pg.locator('#essai #q-i-lieux li').dispatch_event('mousedown')
    pg.locator('#essai #q-y').fill('alle'); pg.wait_for_timeout(300)
    verifier('pays : suggestions locales, Allemagne proposée', 'Allemagne' in pg.locator('#essai #q-y-lieux').inner_text())
    pg.locator('#essai #q-y-lieux li', has_text='Allemagne').first.dispatch_event('mousedown')
    pg.locator('#essai button[type=submit]').click(); pg.wait_for_timeout(500)
    env = pg.evaluate('window.ENVOYE') or {}
    verifier('commune : département et EPCI remplis', env.get('Dep') == 'Marne' and env.get('Interco') == 'CU du Grand Reims', env)
    verifier('EPCI : code SIREN rempli', env.get('Siren') == '200067213', env)
    verifier('pays : code ISO rempli', env.get('Iso') == 'DE' and env.get('Pays') == 'Allemagne', env)

    # saisie libre après un choix : les colonnes liées ne sont plus envoyées
    pg.evaluate("document.getElementById('essai').remove()")
    pg.evaluate("""() => {
      const div = document.createElement('div'); div.id = 'essai'; document.body.appendChild(div); window.ENVOYE = null;
      window.QuestionnaireRendu.monter(div, { config: { titre: 'T', etapes: [{ id: 'e1', titre: '', elements: [
        { id: 'a', genre: 'question', colonne: 'Adr', libelle: 'Adresse', type: 'Text', affichage: 'adresse', remplit: { commune: 'Commune' } }] }] },
        champs: {}, envoyer: async (c) => { window.ENVOYE = c; } });
    }""")
    pg.locator('#essai #q-a').fill('17 boulevard paix'); pg.wait_for_timeout(700)
    pg.locator('#essai #q-a-lieux li').dispatch_event('mousedown'); pg.wait_for_timeout(200)
    pg.locator('#essai #q-a').fill('Chez moi'); pg.wait_for_timeout(100)
    pg.locator('#essai button[type=submit]').click(); pg.wait_for_timeout(500)
    env = pg.evaluate('window.ENVOYE') or {}
    verifier('saisie modifiée : plus de colonne liée', env == {'Adr': 'Chez moi'}, env)

    # Éditeur
    pg.evaluate("document.getElementById('essai').remove()")
    etape = pg.evaluate('document.querySelector(".ed-liste").getAttribute("data-etape")')
    pg.select_option(f'#ajout-{etape}', 'new:Text|adresse'); pg.wait_for_timeout(400)
    pg.locator('li.ed-item', has_text='Nouvelle question').locator('.ed-choisir').click(); pg.wait_for_timeout(300)
    verifier('éditeur : liste des colonnes remplies', pg.locator('#p-remplit-commune').count() == 1 and pg.locator('#p-remplit-departement').count() == 1)
    pg.locator('#p-remplit-commune').check(); pg.wait_for_timeout(200)
    pg.locator('#p-remplit-region').check(); pg.wait_for_timeout(200)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(900)
    cols = pg.evaluate('Object.keys(window.MOCK.tables.T.colonnes)')
    verifier('enregistrement : colonnes Commune et Région créées', any('Commune' in c for c in cols) and any('Region' in c or 'Région' in c for c in cols), cols)
    verifier('aucune erreur de page', not erreurs, erreurs)
    b.close()
print(f'\n{ok} réussis, {ko} échoués'); raise SystemExit(1 if ko else 0)
