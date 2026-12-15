"""Bloc répétable : rendu (ajout, retrait, min/max, validation, envoi) et éditeur (réglages, colonnes à l'enregistrement).
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_repetable.py"""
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
    mock = {'tables': {'T': {'colonnes': {'Code': {'type': 'Text'}}, 'lignes': []}}, 'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/editeur.html')
    pg.wait_for_selector('li.ed-item')

    # --- Rendu ---
    groupe = {'id': 'g', 'genre': 'repetable', 'libelle': 'Responsable légal', 'prefixe': 'Responsable', 'libelleItem': 'Responsable', 'min': 1, 'max': 3,
              'champs': [{'id': 'n', 'libelle': 'Nom', 'type': 'Text', 'affichage': 'court', 'obligatoire': True},
                         {'id': 'p', 'libelle': 'Prénom', 'type': 'Text', 'affichage': 'court', 'obligatoire': False}],
              'colonnes': {'n': ['R1_Nom', 'R2_Nom', 'R3_Nom'], 'p': ['R1_Prenom', 'R2_Prenom', 'R3_Prenom']}}
    r = pg.evaluate("""(groupe) => {
      const R = window.QuestionnaireRendu;
      const div = document.createElement('div'); document.body.appendChild(div);
      let envoye = null;
      R.monter(div, { config: { titre: 'T', etapes: [{ id: 'e1', titre: '', elements: [groupe] }] }, champs: {},
        envoyer: async (champs) => { envoye = champs; } });
      const out = {};
      const n = () => div.querySelectorAll('.qd-repetable__item').length;
      const ajout = div.querySelector('.qd-repetable__ajout'), retrait = div.querySelector('.qd-repetable__retrait');
      out.initial = n(); out.retraitCache = retrait.hidden;
      ajout.click(); out.apres1 = n(); out.retraitVisible = !retrait.hidden;
      ajout.click(); out.apres2 = n(); out.ajoutCache = ajout.hidden;
      ajout.click(); out.apresMax = n();
      retrait.click(); out.apresRetrait = n(); out.ajoutRevenu = !ajout.hidden;
      // validation : nom obligatoire dans chaque répétition
      div.querySelector('button[type=submit]').click();
      out.erreurs = div.querySelectorAll('.fr-message--error').length;
      out.titres = Array.from(div.querySelectorAll('.qd-repetable__item legend')).map(l => l.textContent);
      // saisie
      const champsNom = div.querySelectorAll('.qd-repetable__item input[type=text]');
      out.nbChamps = champsNom.length;
      champsNom.forEach((c, i) => { c.value = 'V' + i; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); });
      div.querySelector('button[type=submit]').click();
      out.erreursApres = div.querySelectorAll('.fr-message--error').length;
      return new Promise(res => setTimeout(() => { out.envoye = envoye; div.remove(); res(out); }, 300));
    }""", groupe)
    verifier('rendu : une répétition au départ (minimum)', r['initial'] == 1, r)
    verifier('rendu : « Retirer » caché au minimum', r['retraitCache'] is True)
    verifier('rendu : ajout jusqu\'au maximum', r['apres1'] == 2 and r['apres2'] == 3 and r['apresMax'] == 3, r)
    verifier('rendu : bouton d\'ajout caché au maximum', r['ajoutCache'] is True)
    verifier('rendu : retrait de la dernière', r['apresRetrait'] == 2 and r['ajoutRevenu'] is True, r)
    verifier('rendu : titres numérotés', r['titres'] == ['Responsable 1', 'Responsable 2'], r['titres'])
    verifier('rendu : nom obligatoire dans chaque répétition', r['erreurs'] == 2, r['erreurs'])
    verifier('rendu : plus d\'erreur une fois rempli', r['erreursApres'] == 0, r['erreursApres'])
    env = r['envoye'] or {}
    verifier('envoi : une colonne par champ et par répétition', env.get('R1_Nom') == 'V0' and env.get('R1_Prenom') == 'V1' and env.get('R2_Nom') == 'V2' and env.get('R2_Prenom') == 'V3', env)
    verifier('envoi : pas de colonne pour la 3e répétition retirée', 'R3_Nom' not in env, env)

    # --- Éditeur ---
    etape = pg.evaluate('document.querySelector(".ed-liste").getAttribute("data-etape")')
    pg.select_option(f'#ajout-{etape}', 'genre:repetable'); pg.wait_for_timeout(400)
    verifier('éditeur : bloc répétable ajouté', pg.locator('li.ed-item', has_text='Responsable légal').count() == 1)
    verifier('éditeur : deux champs par défaut', pg.locator('[data-rep-champ]').count() == 2)
    pg.locator('[data-action="rep-ajouter-champ"]').click(); pg.wait_for_timeout(300)
    verifier('éditeur : ajout d\'un champ', pg.locator('[data-rep-champ]').count() == 3)
    pg.locator('[data-action="rep-supprimer-champ"]').last.click(); pg.wait_for_timeout(300)
    verifier('éditeur : retrait d\'un champ', pg.locator('[data-rep-champ]').count() == 2)
    pg.locator('#p-max').fill('25'); pg.locator('#p-max').blur(); pg.wait_for_timeout(300)
    verifier('éditeur : maximum plafonné à 10', pg.evaluate('window.QuestionnaireMoteur.MAX_REPETITIONS') == 10)
    pg.locator('#p-max').fill('2'); pg.locator('#p-max').blur(); pg.wait_for_timeout(300)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(900)
    cols = pg.evaluate('Object.keys(window.MOCK.tables.T.colonnes)')
    verifier('enregistrement : 2 champs × 2 répétitions = 4 colonnes créées', len([c for c in cols if c.startswith('Responsable')]) == 4, cols)
    verifier('enregistrement : nom de colonne « Responsable 1 - Nom »', any(c.startswith('Responsable_1_Nom') for c in cols), cols)
    verifier('aucune erreur de page', not erreurs, erreurs)
    b.close()
print(f'\n{ok} réussis, {ko} échoués'); raise SystemExit(1 if ko else 0)
