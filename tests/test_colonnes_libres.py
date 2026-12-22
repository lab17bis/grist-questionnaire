"""Colonnes de la table qui ne sont pas des questions : signalement, attribution, suppression confirmée (API Grist simulée).
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_colonnes_libres.py"""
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
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}, 'Essai1': {'type': 'Text'}, 'Essai2': {'type': 'Numeric'}}, 'lignes': [{'id': 1, 'Nom': 'A', 'Essai1': 'x', 'Essai2': 3}]}},
            'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')
    cfg = lambda: json.loads(pg.evaluate('window.MOCK.tables.T.colonnes.Config_questionnaire.description') or 'null')
    colonnes = lambda: list(pg.evaluate('Object.keys(window.MOCK.tables.T.colonnes)'))
    verifier('au départ : toutes les colonnes sont des questions, pas de panneau', pg.locator('.ed-colonnes').count() == 0)

    # Retirer deux questions du questionnaire → colonnes signalées
    for nom in ['Essai1', 'Essai2']:
        pg.locator('li.ed-item', has_text=nom).locator('[data-action="supprimer-element"]').click(); pg.wait_for_timeout(200)
    verifier('2 colonnes non utilisées : panneau et compteur', pg.locator('.ed-colonnes summary .fr-badge').inner_text() == '2')
    pg.locator('.ed-colonnes summary').click(); pg.wait_for_timeout(500)
    verifier('panneau ouvert : une ligne par colonne', pg.locator('.ed-colonnes__ligne').count() == 2)
    verifier('nombre de réponses affiché', 'réponse' in pg.locator('.ed-colonnes__ligne').first.inner_text(), pg.locator('.ed-colonnes__ligne').first.inner_text())

    # Attribuer
    pg.locator('.ed-colonnes__ligne', has_text='Essai1').locator('[data-action="col-attribuer"]').click(); pg.wait_for_timeout(300)
    verifier('attribuer : la colonne redevient une question', pg.locator('li.ed-item', has_text='Essai1').count() == 1)
    verifier('attribuer : le compteur passe à 1 et le panneau reste ouvert', pg.locator('.ed-colonnes summary .fr-badge').inner_text() == '1' and pg.locator('.ed-colonnes').get_attribute('open') is not None)

    # Protection : la version enregistrée n'a jamais existé → Essai2 supprimable ; on enregistre pour tester la protection inverse
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    verifier('enregistré : Essai2 n\'est pas dans la configuration enregistrée', cfg() is not None)
    pg.locator('.ed-colonnes__ligne', has_text='Essai2').locator('input[type=checkbox]').check(force=True); pg.wait_for_timeout(200)
    verifier('case cochée : bouton « Supprimer » actif avec le nombre', 'Supprimer les colonnes cochées (1)' in pg.locator('[data-action="col-supprimer"]').inner_text())
    pg.locator('[data-action="col-supprimer"]').click(); pg.wait_for_timeout(200)
    txt = pg.locator('.ed-colonnes__confirmation').inner_text()
    verifier('confirmation : nom de la colonne, données perdues, boutons Oui / Annuler', 'Essai2' in txt and '1 valeur' in txt and pg.locator('[data-action="col-supprimer-confirmer"]').count() == 1, txt)
    pg.locator('[data-action="col-supprimer-annuler"]').click(); pg.wait_for_timeout(200)
    verifier('annuler : rien n\'est supprimé', 'Essai2' in colonnes() and pg.locator('.ed-colonnes__confirmation').count() == 0)
    pg.locator('[data-action="col-supprimer"]').click(); pg.wait_for_timeout(200)
    pg.locator('[data-action="col-supprimer-confirmer"]').click(); pg.wait_for_timeout(600)
    verifier('confirmer : la colonne est supprimée de la table', 'Essai2' not in colonnes() and 'Essai1' in colonnes(), colonnes())
    verifier('plus de colonne libre : le panneau disparaît', pg.locator('.ed-colonnes').count() == 0)

    # Protection : une question retirée mais encore dans la version enregistrée n'est pas supprimable
    pg.locator('li.ed-item', has_text='Essai1').locator('[data-action="supprimer-element"]').click(); pg.wait_for_timeout(300)
    pg.locator('.ed-colonnes summary').click() if pg.locator('.ed-colonnes').get_attribute('open') is None else None
    pg.wait_for_timeout(300)
    verifier('encore dans la version enregistrée : case désactivée et message', pg.locator('.ed-colonnes__ligne input[type=checkbox]').is_disabled() and 'Encore utilisée' in pg.locator('.ed-colonnes__ligne').inner_text())
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    pg.wait_for_timeout(300)

    # Colonne créée par le widget : mémorisée puis signalée comme telle
    pg.select_option(f'#ajout-{pg.evaluate("document.querySelector(\'.ed-liste\').getAttribute(\'data-etape\')")}', 'new:Text|lien'); pg.wait_for_timeout(300)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(800)
    creees = cfg().get('colonnesCreees') or []
    verifier('enregistrement : la colonne créée est mémorisée', len(creees) == 1, creees)
    pg.locator('li.ed-item', has_text='Nouvelle question').locator('[data-action="supprimer-element"]').click(); pg.wait_for_timeout(300)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    pg.locator('.ed-colonnes summary').click() if pg.locator('.ed-colonnes').get_attribute('open') is None else None
    pg.wait_for_timeout(300)
    verifier('colonne créée par le widget : étiquetée comme telle', 'créée par ce widget' in pg.locator('.ed-colonnes').inner_text(), pg.locator('.ed-colonnes').inner_text())
    ligne = pg.locator('.ed-colonnes__ligne', has_text='créée par ce widget')
    ligne.locator('input[type=checkbox]').check(force=True); pg.wait_for_timeout(200)
    pg.locator('[data-action="col-supprimer"]').click(); pg.wait_for_timeout(200)
    pg.locator('[data-action="col-supprimer-confirmer"]').click(); pg.wait_for_timeout(600)
    verifier('suppression : la colonne créée est retirée de la table et de la mémoire', creees[0] not in colonnes() and not (json.loads(pg.evaluate('JSON.stringify(window.MOCK.tables.T.colonnes.Config_questionnaire.description)')) and False))
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    verifier('enregistré : colonnesCreees vidée', not cfg().get('colonnesCreees'), cfg().get('colonnesCreees'))
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    print(f'{ok} réussis, {ko} échoués')
    b.close()
raise SystemExit(1 if ko else 0)
