"""Menu d'insertion unique et conditions sur les cases d'un tableau de choix (API Grist simulée).
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_tableau_logique.py"""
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
    pg = b.new_context(viewport={'width': 1400, 'height': 1100}).new_page()
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}, 'Libre': {'type': 'Text'}}, 'lignes': []}},
            'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')
    cfg = lambda: json.loads(pg.evaluate('window.MOCK.tables.T.colonnes.Config_questionnaire.description') or 'null')
    etape = pg.evaluate('document.querySelector(".ed-liste").getAttribute("data-etape")')

    # Menu unique (mode Liste)
    sel = pg.locator(f'#ajout-{etape}')
    valeurs = sel.locator('option').evaluate_all('o => o.map(x => x.value)')
    verifier('menu Liste : un seul menu pour questions, texte, tableau, média',
             all(v in valeurs for v in ['genre:texte', 'genre:matrice', 'genre:media', 'new:Text|lien']) and pg.locator('[data-action="ajouter-texte"], [data-action="ajouter-matrice"], [data-action="ajouter-media"]').count() == 0, valeurs)
    verifier('menu Liste : libellé « Insérer un nouveau champ »', 'Insérer un nouveau champ' in sel.locator('option').first.inner_text())

    # Menu « + » en Construction
    pg.locator('label[for=ed-mode-construction]').click(); pg.wait_for_selector('.ed-bloc')
    pg.locator('.ed-inserer__bouton').first.click(); pg.wait_for_selector('.ed-inserer__menu select')
    verifier('menu « + » : aucun bouton séparé', pg.locator('.ed-inserer__menu button').count() == 0 and pg.locator('.ed-inserer__menu select option[value="genre:matrice"]').count() == 1)
    pg.select_option('.ed-inserer__menu select', 'genre:matrice'); pg.wait_for_timeout(300)
    verifier('menu « + » : un tableau est inséré', pg.locator('.ed-bloc[data-genre="matrice"], .ed-bloc:has(.qd-matrice)').count() == 1)
    pg.locator('.ed-bloc:has(.qd-matrice)').first.click(); pg.wait_for_timeout(200)
    pg.locator('#p-lignesTexte, [data-prop="lignesTexte"]').first.fill('Accueil\nRapidité'); pg.wait_for_timeout(200)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    c = cfg(); m = [e for et in c['etapes'] for e in et['elements'] if e['genre'] == 'matrice'][0]
    verifier('tableau : chaque ligne a un identifiant stable', all(l.get('id') for l in m['lignes']) and len(m['lignes']) == 2, m['lignes'])

    # Règle sur une case : le tableau doit être AVANT la question dépendante
    mid = m['id']; ligne = m['lignes'][1]['id']
    cible = pg.evaluate('''([mid, ligne]) => {
      const M = window.QuestionnaireMoteur;
      const cfg = { etapes: [{ id: 'e1', elements: [
        { id: mid, genre: 'matrice', libelle: 'Avis', lignes: [{ id: 'a', libelle: 'Accueil' }, { id: ligne, libelle: 'Rapidité' }], colonnesChoix: ['Non', 'Oui'] },
        { id: 'q2', genre: 'question', type: 'Text', libelle: 'Pourquoi ?', colonne: 'Libre',
          condition: { mode: 'toutes', regles: [{ element: mid + '#' + ligne, operateur: 'parmi', valeur: ['Non'] }] } } ] }] };
      const cell = M.trouverElement(cfg, mid + '#' + ligne);
      const v1 = M.calculerVisibilite(cfg, { [mid + '#' + ligne]: 'Non' });
      const v2 = M.calculerVisibilite(cfg, { [mid + '#' + ligne]: 'Oui' });
      const v3 = M.calculerVisibilite(cfg, {});
      return { cell: cell && cell.libelle, choix: cell && cell.choix, v1: v1.elements.q2, v2: v2.elements.q2, v3: v3.elements.q2, pb: M.verifierConfig(cfg) };
    }''', [mid, ligne])
    verifier('moteur : la case Non de la ligne affiche la question', cible['v1'] is True, cible)
    verifier('moteur : la case Oui ou rien la masque', cible['v2'] is False and cible['v3'] is False, cible)
    verifier('moteur : libellé « Tableau · Ligne », choix = colonnes du tableau', cible['cell'] == 'Avis · Rapidité' and cible['choix'] == ['Non', 'Oui'], cible)
    verifier('moteur : règle sur une case jugée cohérente', cible['pb'] == [], cible['pb'])

    # Éditeur : une question placée après le tableau propose les lignes comme cibles
    pg.locator('.ed-inserer__bouton').last.click(); pg.wait_for_selector('.ed-inserer__menu select')
    pg.select_option('.ed-inserer__menu select', 'new:Text|lien'); pg.wait_for_timeout(300)
    nouveau = pg.locator('.ed-bloc').last
    nouveau.locator('label[for^="lg"]').first.click(); pg.wait_for_timeout(300)
    options = pg.locator('.ed-bloc').last.locator('select[data-rprop="element"]').first.locator('option').evaluate_all('o => o.map(x => x.textContent)')
    verifier('éditeur : les lignes du tableau sont proposées comme question visée', any('Rapidité' in o for o in options), options)
    sel_el = pg.locator('.ed-bloc').last.locator('select[data-rprop="element"]').first
    val = [v for v in sel_el.locator('option').evaluate_all('o => o.map(x => x.value)') if v.endswith('#' + ligne)]
    sel_el.select_option(val[0]); pg.wait_for_timeout(300)
    verifier('éditeur : valeurs proposées = colonnes du tableau',
             pg.locator('.ed-bloc').last.locator('details.ed-menu, select[data-rprop="valeur"]').count() >= 1 and "Pas d'accord" in pg.locator('.ed-bloc').last.text_content() and "D'accord" in pg.locator('.ed-bloc').last.text_content())
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    c = cfg(); regles = [r for et in c['etapes'] for e in et['elements'] if e.get('condition') for r in e['condition']['regles']]
    verifier('enregistré : la règle vise tableau#ligne', any(r['element'] == mid + '#' + ligne for r in regles), regles)

    # Supprimer le tableau retire les règles qui le visent
    pg.locator('.ed-bloc:has(.qd-matrice) [data-action="supprimer-element"]').first.click(); pg.wait_for_timeout(300)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    c = cfg(); restantes = [r for et in c['etapes'] for e in et['elements'] if e.get('condition') for r in e['condition']['regles'] if '#' in str(r['element'])]
    verifier('suppression du tableau : ses règles disparaissent', restantes == [], restantes)

    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    print(f'{ok} réussis, {ko} échoués')
    b.close()
raise SystemExit(1 if ko else 0)
