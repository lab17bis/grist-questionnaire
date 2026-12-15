"""Questionnaire de démonstration « Séjour à Édimbourg » (exemples/sejour-edimbourg.json) : configuration valide,
parcours complet, bloc répétable, étape conditionnelle, envoi dans les bonnes colonnes.
Serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_demo_sejour.py"""
import os, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def v(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
base = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
cfg = json.load(open(os.path.join(base, 'exemples', 'sejour-edimbourg.json')))
champs = {}
colonnes = []
for e in cfg['etapes']:
    for x in e['elements']:
        if x['genre'] == 'question':
            champs[x['colonne']] = {'type': x['type'], 'choix': x.get('choix', []), 'refValues': []}; colonnes.append(x['colonne'])
            if x.get('colonneAutre'): champs[x['colonneAutre']] = {'type': 'Text', 'choix': [], 'refValues': []}
        elif x['genre'] == 'matrice':
            for l in x['lignes']: champs[l['colonne']] = {'type': 'Choice', 'choix': x['colonnesChoix'], 'refValues': []}; colonnes.append(l['colonne'])
v('colonnes de questions toutes différentes', len(colonnes) == len(set(colonnes)))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1000, 'height': 1400})
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/tests/rendu.html')
    pb = pg.evaluate('(c) => QuestionnaireMoteur.verifierConfig(c, {})', cfg)
    v('configuration sans problème', pb == [], pb)
    pg.evaluate('([c, h]) => monterTest(c, h)', [cfg, champs])
    def etape(): return pg.locator('.fr-stepper__state').inner_text() if pg.locator('.fr-stepper__state').count() else '?'
    def suivant(): pg.locator('button[type=submit]').click(); pg.wait_for_timeout(200)
    v('étape 1 sur 5 (l\'étape d\'aménagement est masquée)', 'Étape 1 sur 5' in etape(), etape())
    v('blocs de texte : explication et information', pg.locator('.fr-callout').count() >= 1 and pg.locator('.fr-alert').count() >= 1)
    suivant()
    v('étape 2', 'Étape 2 sur 5' in etape(), etape())
    suivant()
    v('champs obligatoires refusés', pg.locator('.fr-message--error').count() >= 3 and 'Étape 2' in etape())
    pg.fill('#q-q_nom', 'Martin'); pg.fill('#q-q_prenom', 'Camille'); pg.fill('#q-q_naiss', '2010-05-04'); pg.fill('#q-q_mel', 'camille@exemple.fr')
    pg.select_option('#q-q_niveau', 'Seconde')
    pg.fill('#q-q_dossier', 'ABC'); suivant()
    v('numéro de dossier au mauvais format refusé', 'Étape 2' in etape() and 'SEJ-2027' in pg.locator('#racine').inner_text())
    pg.fill('#q-q_dossier', 'SEJ-2027'); suivant()
    v('étape 3 : bloc répétable', 'Étape 3 sur 5' in etape() and pg.locator('.qd-repetable__item').count() == 1, etape())
    pg.locator('.qd-repetable__ajout').click(); pg.wait_for_timeout(150)
    v('un deuxième responsable ajouté', pg.locator('.qd-repetable__item').count() == 2)
    pg.fill('#q-g_resp-1-c_nom', 'Martin'); pg.fill('#q-g_resp-1-c_prenom', 'Alex'); pg.select_option('#q-g_resp-1-c_lien', 'Mère')
    pg.fill('#q-g_resp-2-c_nom', 'Martin'); pg.fill('#q-g_resp-2-c_prenom', 'Sam'); pg.select_option('#q-g_resp-2-c_lien', 'Père')
    suivant()
    v('étape 4 : le séjour', 'Étape 4 sur 5' in etape(), etape())
    pg.locator('input[name="q-q_formule"]').first.check(force=True)
    pg.select_option('#q-q_heb', 'Résidence étudiante'); pg.wait_for_timeout(100)
    opts = pg.evaluate("Array.from(document.querySelectorAll('#q-q_chambre option')).map(o => o.textContent)")
    v('liste liée : options de la résidence', opts[1:] == ['Studio', 'Chambre double'], opts)
    pg.select_option('#q-q_chambre', 'Studio')
    pg.locator('input[name="q-q_act"]').first.check(force=True)
    v('régime : précision masquée au départ', not pg.locator('[data-element="q_regime_p"]').is_visible())
    pg.locator('input[name="q-q_regime"][value="oui"]').check(force=True); pg.wait_for_timeout(100)
    v('régime : précision affichée si Oui', pg.locator('[data-element="q_regime_p"]').is_visible())
    pg.fill('#q-q_regime_p', 'Sans gluten')
    pg.fill('#q-q_depart', '2027-04-24'); suivant()
    v('départ un samedi accepté, étape 5 sur 5 (aménagement sauté)', 'Étape 5 sur 5' in etape(), etape())
    pg.locator('input[name="q-q_accord"], #q-q_accord').first.check(force=True)
    suivant(); pg.wait_for_timeout(300)
    env = pg.evaluate('window.ENVOYES[0]') or {}
    v('envoi : identité', env.get('Nom') == 'Martin' and env.get('Date_naissance') is not None, env)
    v('envoi : colonnes du bloc répétable', env.get('Responsable_1_Nom') == 'Martin' and env.get('Responsable_2_Prenom') == 'Sam' and 'Responsable_3_Nom' not in env, env)
    v('envoi : liste liée et précision conditionnelle', env.get('Hebergement_option') == 'Studio' and env.get('Regime_precision') == 'Sans gluten', env)
    v('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'\n{ok} OK {ko} échec(s)'); raise SystemExit(1 if ko else 0)
