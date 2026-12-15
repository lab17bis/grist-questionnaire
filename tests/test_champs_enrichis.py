"""Champs enrichis : texte formaté, nombre, dates, civilité, listes dépendantes (rendu + éditeur).
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_champs_enrichis.py"""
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

    # Rendu : on monte un questionnaire de test directement avec le moteur de rendu
    def monter(elements, champs, saisies):
        return pg.evaluate("""([elements, champs, saisies]) => {
          const R = window.QuestionnaireRendu, M = window.QuestionnaireMoteur;
          const div = document.createElement('div'); document.body.appendChild(div);
          R.monter(div, { config: { titre: 'T', etapes: [{ id: 'e1', titre: '', elements }] }, champs, apercu: true });
          const res = {};
          for (const [id, v] of Object.entries(saisies)) {
            const c = div.querySelector('#q-' + id); if (!c) { res[id] = 'absent'; continue; }
            if (c.tagName === 'SELECT') { c.value = v; c.dispatchEvent(new Event('change', { bubbles: true })); }
            else { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); }
          }
          div.querySelector('button[type=submit]').click();
          const erreurs = Array.from(div.querySelectorAll('.fr-message--error')).map(n => n.textContent.trim());
          const opts = {};
          div.querySelectorAll('select').forEach(s => { opts[s.id] = Array.from(s.options).map(o => o.textContent); });
          const attrs = {};
          div.querySelectorAll('input[type=date],input[type=datetime-local]').forEach(i => { attrs[i.id] = [i.min, i.max]; });
          const out = { erreurs, opts, attrs, texte: div.textContent };
          div.remove(); return out;
        }""", [elements, champs, saisies])

    q = lambda id, extra, type='Text': dict({'id': id, 'genre': 'question', 'colonne': 'C' + id, 'libelle': id, 'type': type}, **extra)
    champs = {'Cf1': {'type': 'Text'}, 'Cn1': {'type': 'Numeric'}, 'Cd1': {'type': 'Date'},
              'Cp': {'type': 'Choice', 'choix': ['Dessert', 'Fromage']}, 'Cc': {'type': 'Choice', 'choix': ['Tarte', 'Glace', 'Brie']}}

    r = monter([q('f1', {'affichage': 'format', 'formatMode': 'simple', 'formatChiffres': True, 'formatLettres': False, 'longueurMin': 3, 'formatIndication': '3 chiffres ou plus'})], champs, {'f1': '12a'})
    verifier('format simple : lettres refusées', any('uniquement des chiffres' in e for e in r['erreurs']), r['erreurs'])
    verifier('format : indication affichée', '3 chiffres ou plus' in r['texte'])
    r = monter([q('f1', {'affichage': 'format', 'formatMode': 'simple', 'formatChiffres': True, 'formatLettres': False, 'longueurMin': 3})], champs, {'f1': '12'})
    verifier('format simple : longueur minimale', any('au moins 3' in e for e in r['erreurs']), r['erreurs'])
    r = monter([q('f1', {'affichage': 'format', 'formatMode': 'regex', 'formatRegex': '[0-9]{5}', 'formatMessage': 'Cinq chiffres.'})], champs, {'f1': '1234'})
    verifier('regex : message personnalisé', r['erreurs'] == ['Cinq chiffres.'], r['erreurs'])
    r = monter([q('f1', {'affichage': 'format', 'formatMode': 'regex', 'formatRegex': '[0-9]{5}'})], champs, {'f1': '51100'})
    verifier('regex : saisie valide acceptée', r['erreurs'] == [], r['erreurs'])

    r = monter([q('n1', {'positif': True}, 'Numeric')], champs, {'n1': '-3'})
    verifier('nombre positif : négatif refusé', any('positif' in e for e in r['erreurs']), r['erreurs'])
    r = monter([q('n1', {'decimalesMax': 1}, 'Numeric')], champs, {'n1': '1,25'})
    verifier('nombre : décimales limitées', any('après la virgule' in e for e in r['erreurs']), r['erreurs'])
    r = monter([q('n1', {'decimalesMax': 1}, 'Numeric')], champs, {'n1': '1,2'})
    verifier('nombre : valeur correcte acceptée', r['erreurs'] == [], r['erreurs'])

    r = monter([q('d1', {'contrainteDate': 'naissance'}, 'Date')], champs, {'d1': '1850-05-05'})
    verifier('date de naissance : avant 1900 refusée', any('naissance' in e for e in r['erreurs']), r['erreurs'])
    verifier('date de naissance : bornes posées sur le champ', r['attrs'].get('q-d1', ['', ''])[0] == '1900-01-01' and r['attrs']['q-d1'][1] != '', r['attrs'])
    r = monter([q('d1', {'contrainteDate': 'futur'}, 'Date')], champs, {'d1': '2001-01-01'})
    verifier('date : passé refusé si « futur »', any('futur' in e for e in r['erreurs']), r['erreurs'])
    r = monter([q('d1', {'contrainteDate': 'bornes', 'dateMin': '2026-01-01', 'dateMax': '2026-12-31'}, 'Date')], champs, {'d1': '2027-01-01'})
    verifier('date : hors bornes refusée avec les dates dans le message', any('01/01/2026' in e and '31/12/2026' in e for e in r['erreurs']), r['erreurs'])

    # Jours de la semaine acceptés (2026-12-14 est un lundi, 2026-12-19 un samedi)
    r = monter([q('d1', {'joursAutorises': [1, 2, 3, 4, 5]}, 'Date')], champs, {'d1': '2026-12-19'})
    verifier('date : samedi refusé si lundi à vendredi', any('lundi' in e and 'vendredi' in e for e in r['erreurs']), r['erreurs'])
    r = monter([q('d1', {'joursAutorises': [1, 2, 3, 4, 5]}, 'Date')], champs, {'d1': '2026-12-14'})
    verifier('date : lundi accepté', r['erreurs'] == [], r['erreurs'])
    verifier('date : jours possibles indiqués', 'Jours possibles' in r['texte'])

    liee = {'question': 'p', 'valeurs': {'Dessert': ['Tarte', 'Glace'], 'Fromage': ['Brie']}}
    r = monter([q('p', {'affichage': 'liste'}, 'Choice'), q('c', {'affichage': 'liste', 'liee': liee}, 'Choice')], champs, {'p': 'Dessert'})
    verifier('liste liée : choix de « Dessert »', r['opts'].get('q-c', [])[1:] == ['Tarte', 'Glace'], r['opts'])
    r = monter([q('p', {'affichage': 'liste'}, 'Choice'), q('c', {'affichage': 'liste', 'liee': liee}, 'Choice')], champs, {'p': 'Fromage'})
    verifier('liste liée : choix de « Fromage »', r['opts'].get('q-c', [])[1:] == ['Brie'], r['opts'])
    r = monter([q('p', {'affichage': 'liste'}, 'Choice'), q('c', {'affichage': 'liste', 'liee': liee}, 'Choice')], champs, {})
    verifier('liste liée : vide tant que la première n\'est pas choisie', len(r['opts'].get('q-c', [])) == 1, r['opts'])

    # Éditeur : civilité, texte formaté, validité de la configuration
    etape = pg.evaluate('document.querySelector(".ed-liste").getAttribute("data-etape")')
    pg.select_option(f'#ajout-{etape}', 'new:Choice|civilite'); pg.wait_for_timeout(300)
    pg.select_option(f'#ajout-{etape}', 'new:Text|format'); pg.wait_for_timeout(300)
    pg.locator('li.ed-item', has_text='Civilité').count()
    verifier('éditeur : question Civilité préparée avec Madame / Monsieur', pg.locator('li.ed-item', has_text='Civilité').count() == 1)
    pg.locator('li.ed-item', has_text='Nouvelle question').locator('.ed-choisir').click(); pg.wait_for_timeout(300)
    verifier('éditeur : réglages du format (mode simple)', pg.locator('#p-formatMode').count() == 1 and pg.locator('#p-formatChiffres').is_checked())
    pg.select_option('#p-formatMode', 'regex'); pg.wait_for_timeout(300)
    pg.locator('#p-formatRegex').fill('[0-9]{5'); pg.locator('#p-formatRegex').blur(); pg.wait_for_timeout(300)
    verifier('éditeur : expression invalide signalée', 'invalide' in pg.locator('#proprietes').inner_text())
    pg.locator('#p-formatRegex').fill('[0-9]{5}'); pg.locator('#p-formatExemple').fill('51100'); pg.locator('#p-formatExemple').blur(); pg.wait_for_timeout(300)
    verifier('éditeur : exemple testé contre l\'expression', "respecte l'expression" in pg.locator('#proprietes').inner_text() and 'ne respecte pas' not in pg.locator('#proprietes').inner_text())
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    print(f'{ok} réussis, {ko} échoués')
    b.close()
raise SystemExit(1 if ko else 0)
