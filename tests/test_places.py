"""Places limitées par choix : éditeur, affichage, liste d'attente, choix fermé, confirmation après l'envoi.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_places.py
Les formules (Inscrits, Limite, Inscription) sont calculées par Grist : ce test vérifie ce que le widget écrit et affiche."""
import os, re, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
PORT = os.environ.get('PORT', 8790)
CHOIX = ['Mardi', 'Jeudi', 'Vendredi']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox']); erreurs = []
    pg = b.new_context(viewport={'width': 1400, 'height': 1100}).new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}, 'Creneau': {'type': 'Choice', 'widgetOptions': json.dumps({'choices': CHOIX})}}, 'lignes': []}}, 'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{PORT}/editeur.html'); pg.wait_for_selector('li.ed-item')
    T = lambda: pg.evaluate('window.MOCK.tables')
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(600)
    verifier('sans places limitées : ni table ni colonne ajoutée', 'Places' not in T() and 'Inscription' not in T()['T']['colonnes'], list(T()))
    pg.locator('li.ed-item', has_text='Creneau').click(); pg.locator('#p-placesActif').check(force=True); pg.wait_for_selector('#p-place-2')
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(600)
    verifier('activé sans nombre : signalé', "aucun choix n'a de nombre de places" in pg.locator('#message').inner_text(), pg.locator('#message').inner_text())
    pg.fill('#p-place-0', '2'); pg.fill('#p-place-1', '5'); pg.locator('#enregistrer').click(); pg.wait_for_timeout(900)
    t = T(); c = t['T']['colonnes']
    verifier('table Places : une ligne par choix limité', [(l['Table_reponses'], l['Colonne'], l['Choix'], l['Places']) for l in t['Places']['lignes']] == [('T', 'Creneau', 'Mardi', 2), ('T', 'Creneau', 'Jeudi', 5)], t.get('Places', {}).get('lignes'))
    verifier('colonne Inscription calculée par Grist', c['Inscription'].get('isFormula') is True and '("Creneau", $Creneau)' in c['Inscription']['formula'])
    verifier("état affiché : des nombres, ni nom ni intitulé", '$Choix' not in t['Places']['colonnes']['Etat']['formula'] and '"{} {} {}"' in t['Places']['colonnes']['Etat']['formula'])
    cfg = json.loads(c['Config_questionnaire']['description']); el = [e for e in cfg['etapes'][0]['elements'] if e['colonne'] == 'Creneau'][0]
    verifier('la configuration relie chaque choix à sa ligne', set(el['placesLignes']) == {'Mardi', 'Jeudi'}, el)
    verifier('les colonnes techniques ne deviennent pas des questions', not pg.evaluate('Array.from(document.querySelectorAll("li.ed-item")).some(l => /Inscription|Places_dispo/.test(l.textContent))'))
    pg.evaluate("window.MOCK.tables.Places.lignes[0].Places = 9"); pg.fill('#p-place-1', ''); pg.locator('#enregistrer').click(); pg.wait_for_timeout(900)
    verifier('nombre effacé : le choix redevient sans limite', [l['Choix'] for l in T()['Places']['lignes']] == ['Mardi'], T()['Places']['lignes'])

    pg = b.new_context(viewport={'width': 1000, 'height': 1200}).new_page(); pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.goto(f'http://localhost:{PORT}/tests/rendu.html')
    def monter(affichage='radio', complet='attente', apres=None, idr=9):
        pg.evaluate('''([c, avant, apres, idr]) => { window.ENVOYES = []; const L = r => PlacesLab.lire(c, r); QuestionnaireRendu.monter(document.getElementById("racine"), { config: c, champs: {Nom: {type: "Text"}, Creneau: {type: "Choice", choix: ["Mardi", "Jeudi", "Vendredi", "Samedi"]}},
          places: L(avant), lirePlaces: apres === "panne" ? () => Promise.reject(new Error("x")) : () => Promise.resolve(L(apres || avant)), envoyer: v => { window.ENVOYES.push(v); return Promise.resolve({records: [{id: idr}]}); } }); }''',
          [{'titre': 'Inscription', 'etapes': [{'id': 'e', 'titre': '', 'elements': [{'id': 'n', 'genre': 'question', 'colonne': 'Nom', 'libelle': 'Nom', 'type': 'Text'},
            {'id': 'c', 'genre': 'question', 'colonne': 'Creneau', 'libelle': 'Créneau', 'type': 'Choice', 'affichage': affichage, 'placesActif': True, 'quandComplet': complet, 'placesLignes': {'Mardi': 1, 'Jeudi': 2, 'Vendredi': 3}}]}]},
           [[1, '4 0 0'], [2, '1 0 0'], [3, '0 3 7'], [8, 'illisible']], apres, idr])
    monter(); b_ = pg.locator('.qd-places').all_inner_texts()
    verifier('pastilles : restantes, dernière place, liste d\'attente', [x.lower() for x in b_] == ['4 places restantes', 'plus que 1 place', "complet : liste d'attente (3 personnes)"], b_)
    verifier('un choix sans limite reste ordinaire', pg.locator('label', has_text='Samedi').locator('.qd-places').count() == 0)
    pg.locator('label', has_text='Mardi').click(); pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    verifier('place confirmée', 'Votre place est confirmée' in pg.inner_text('#racine') and pg.evaluate('ENVOYES[0].Creneau') == 'Mardi', pg.inner_text('#racine'))
    verifier('rien de plus envoyé que les réponses', pg.evaluate('Object.keys(ENVOYES[0])') == ['Nom', 'Creneau'] or pg.evaluate('Object.keys(ENVOYES[0])') == ['Creneau'], pg.evaluate('ENVOYES[0]'))
    monter(apres=[[1, '0 1 8']], idr=9); pg.locator('label', has_text='Mardi').click(); pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    verifier('rempli entre-temps : dit en liste d\'attente', "Vous êtes en liste d'attente" in pg.inner_text('#racine'))
    monter(apres=[[1, '0 1 9']], idr=9); pg.locator('label', has_text='Mardi').click(); pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    verifier('dernière place prise par cette réponse : confirmée', 'Votre place est confirmée' in pg.inner_text('#racine'))
    monter(apres='panne'); pg.locator('label', has_text='Mardi').click(); pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    verifier('état illisible après l\'envoi : aucune promesse', 'confirmée' not in pg.inner_text('#racine') and "L'organisateur vous dira" in pg.inner_text('#racine'), pg.inner_text('#racine'))
    monter(complet='ferme'); verifier('choix complet fermé', pg.locator('input[value=Vendredi]').is_disabled() and 'Complet' .lower() in pg.locator('label', has_text='Vendredi').inner_text().lower())
    monter(affichage='liste', complet='ferme'); o = pg.locator('option').all_inner_texts()
    verifier('liste déroulante : places écrites, valeur inchangée', 'Mardi (4 places restantes)' in o and 'Vendredi (complet)' in o and pg.locator('option[value=Mardi]').count() == 1 and pg.locator('option[value=Vendredi]').is_disabled(), o)
    pg.goto(f'http://localhost:{PORT}/formulaire.html?demo'); pg.wait_for_selector('form')
    verifier('démonstration sans erreur', pg.locator('.qd-places').count() == 2, pg.locator('.qd-places').count())
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'\n{ok} réussis, {ko} échecs')
raise SystemExit(1 if ko else 0)
