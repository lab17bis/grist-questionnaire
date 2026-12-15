"""Mode Construction de l'onglet Questions (API Grist simulée, tests/grist-mock.js) : le questionnaire rendu au DSFR,
intitulé modifié sur place, case Obligatoire, insertion entre deux blocs, glisser-déposer, bascule gardée, Aperçu inchangé.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_construction.py"""
import os, re, json, sys
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 1400, 'height': 1100})
    pg = ctx.new_page()
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}, 'Service': {'type': 'Choice', 'widgetOptions': json.dumps({'choices': ['Accueil', 'Examens']})},
                                           'Avis': {'type': 'Text'}}, 'lignes': []}},
            'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')
    cfg = lambda: json.loads(pg.evaluate('window.MOCK.tables.T.colonnes.Config_questionnaire && window.MOCK.tables.T.colonnes.Config_questionnaire.description') or 'null')
    elements = lambda c: [e for et in c['etapes'] for e in (et.get('elements') or [])]
    nb_liste = pg.locator('li.ed-item').count()
    verifier('bascule Liste / Construction présente, Liste par défaut', pg.locator('#ed-mode-liste').is_checked() and pg.locator('#ed-mode-construction').count() == 1)

    # Construction : un bloc par élément, chacun rendu au DSFR
    pg.locator('label[for=ed-mode-construction]').click(); pg.wait_for_selector('.ed-bloc')
    verifier('construction : un bloc par élément', pg.locator('.ed-bloc').count() == nb_liste, (pg.locator('.ed-bloc').count(), nb_liste))
    verifier('construction : chaque bloc est rendu au DSFR', pg.locator('.ed-bloc__rendu .fr-input-group, .ed-bloc__rendu .fr-fieldset, .ed-bloc__rendu .fr-select-group').count() >= nb_liste)
    verifier('construction : les champs rendus ne prennent pas le focus', pg.locator('.ed-bloc__rendu input[tabindex="-1"], .ed-bloc__rendu select[tabindex="-1"], .ed-bloc__rendu textarea[tabindex="-1"]').count() >= 1
             and pg.locator('.ed-bloc__rendu input:not([tabindex="-1"])').count() == 0)
    verifier('construction : panneau des propriétés gardé', pg.locator('#proprietes').count() == 1)

    # Intitulé modifié sur place
    span = pg.locator('[data-libelle-inline]').first
    ident = span.get_attribute('data-libelle-inline')
    span.click(); pg.keyboard.press('Control+A'); pg.keyboard.type('Votre nom complet'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    verifier('intitulé sur place : le panneau suit', pg.locator('#p-libelle').input_value() == 'Votre nom complet', pg.locator('#p-libelle').input_value() if pg.locator('#p-libelle').count() else 'pas de champ')
    verifier('intitulé sur place : le rendu est redessiné avec le nouvel intitulé', 'Votre nom complet' in pg.locator(f'.ed-bloc[data-id="{ident}"]').inner_text())

    # Obligatoire
    pg.locator(f'label[for="ob-{ident}"]').click(); pg.wait_for_timeout(300)
    verifier('obligatoire : case cochée et bloc choisi', pg.locator(f'#ob-{ident}').is_checked() and 'est-choisi' in (pg.locator(f'.ed-bloc[data-id="{ident}"]').get_attribute('class') or ''))

    # Insertion entre deux blocs : en tête de la première étape
    pg.locator('.ed-inserer__bouton').first.click(); pg.wait_for_selector('.ed-inserer__menu select')
    pg.select_option('.ed-inserer__menu select', 'new:Text|lien'); pg.wait_for_timeout(300)
    premier = pg.locator('.ed-bloc').first
    verifier('insertion : nouvel élément placé en tête', pg.locator('.ed-bloc').count() == nb_liste + 1 and premier.get_attribute('data-id') != ident)
    nouveau = premier.get_attribute('data-id')
    pg.locator('.cl-barre [data-action]', has_text='Enregistrer').count()
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    c = cfg(); els = elements(c)
    verifier('enregistré : intitulé, obligatoire et position', any(e['id'] == ident and e.get('libelle') == 'Votre nom complet' and e.get('obligatoire') for e in els) and c['etapes'][0]['elements'][0]['id'] == nouveau, [(e['id'], e.get('libelle'), e.get('obligatoire')) for e in els])

    # Glisser-déposer : le dernier bloc de la première étape avant le premier
    blocs = pg.locator('.ed-construction').first.locator('.ed-bloc')
    dernier = blocs.nth(blocs.count() - 1); id_dernier = dernier.get_attribute('data-id')
    dernier.locator('.ed-poignee').drag_to(blocs.first, target_position={'x': 20, 'y': 5}); pg.wait_for_timeout(400)
    verifier('glisser-déposer : bloc déplacé en tête', pg.locator('.ed-construction').first.locator('.ed-bloc').first.get_attribute('data-id') == id_dernier)

    # Aperçu inchangé : aucun intitulé modifiable
    pg.locator('.cl-barre .cl-onglets label', has_text='Aperçu').click(); pg.wait_for_timeout(800)
    verifier('Aperçu : non modifiable', pg.locator('[data-libelle-inline]').count() == 0 and pg.locator('#apercu').count() == 1)
    # Retour aux questions : le mode Construction est gardé, même après rechargement
    pg.locator('.cl-barre .cl-onglets label', has_text='Réglages').click(); pg.wait_for_timeout(300)
    if pg.locator('.cl-sous label', has_text='Questions').count(): pg.locator('.cl-sous label', has_text='Questions').click(); pg.wait_for_timeout(300)
    verifier('retour : mode Construction gardé', pg.locator('.ed-bloc').count() >= 1)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_selector('#structure'); pg.wait_for_timeout(800)
    verifier('rechargement : mode Construction gardé', pg.locator('#ed-mode-construction').is_checked() and pg.locator('.ed-bloc').count() >= 1)
    pg.locator('label[for=ed-mode-liste]').click(); pg.wait_for_timeout(300)
    verifier('retour à la Liste', pg.locator('.ed-bloc').count() == 0 and pg.locator('li.ed-item').count() >= 1)
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'{ok} réussis, {ko} échoués'); sys.exit(1 if ko else 0)
