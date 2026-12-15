"""Questionnaire de démonstration complet (exemples/questionnaire-demo-complet.json) : chaque type de bloc et de question
s'affiche, se remplit, se valide et part dans la bonne colonne ; conditions d'étapes et d'éléments.
Serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_demo_complet.py"""
import os, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def v(nom, cond):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom); ok += bool(cond); ko += (not cond)

base = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
cfg = json.load(open(os.path.join(base, 'exemples', 'questionnaire-demo-complet.json')))
champs = {}
THEMES = [[1, 'Accueil'], [2, 'Formation'], [3, 'Numérique']]
def els():
    for e in cfg['etapes']:
        for x in e['elements']: yield x
for x in els():
    if x['genre'] == 'question':
        champs[x['colonne']] = {'type': x['type'], 'choix': x.get('choix', []), 'refValues': THEMES if x['type'].startswith('Ref') else []}
        if x.get('colonneAutre'): champs[x['colonneAutre']] = {'type': 'Text', 'choix': [], 'refValues': []}
    elif x['genre'] == 'matrice':
        for l in x['lignes']: champs[l['colonne']] = {'type': 'Choice', 'choix': x['colonnesChoix'], 'refValues': []}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1000, 'height': 1400})
    erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.goto(f'http://localhost:{os.environ.get("PORT", 8790)}/tests/rendu.html')
    pg.evaluate('([c, h]) => monterTest(c, h)', [cfg, champs])
    def etape(): return (pg.locator('.fr-stepper__state').inner_text() if pg.locator('.fr-stepper__state').count() else '?')
    def suivant(): pg.locator('button[type=submit]').click(); pg.wait_for_timeout(150)
    def libelle(): return pg.locator('button[type=submit]').inner_text()

    # --- Étape 1 : blocs et médias
    v('étape 1 sur 8 (l\'étape conditionnelle est masquée)', 'Étape 1 sur 8' in etape())
    v('bloc paragraphe (gras)', pg.locator('.qd-element strong').count() >= 1)
    v('bloc encadré', pg.locator('.fr-callout').count() == 1)
    v('bloc information', pg.locator('.fr-alert--info:visible').count() == 1)
    v('intertitre', pg.locator('h3.qd-intertitre').count() == 1)
    v('image avec légende et texte alternatif', pg.locator('figure img[alt^="Trois barres"]').count() == 1 and pg.locator('figcaption').count() == 1)
    v('lecteur audio + transcription', pg.locator('audio').count() == 1 and pg.locator('details.qd-transcription').count() == 2)
    v('lecteur vidéo', pg.locator('video').count() == 1)
    v('PDF intégré + lien de téléchargement', pg.locator('iframe.qd-pdf').count() == 1 and pg.locator('a[href$="document-demo.pdf"]').count() == 1)
    v('aucun champ de saisie à l\'étape 1', pg.locator('input:visible, select:visible, textarea:visible').count() <= 1)  # champ piège exclu
    suivant()

    # --- Étape 2 : texte
    v('étape 2', 'Étape 2 sur 8' in etape())
    suivant()
    v('texte court obligatoire : refus si vide', pg.locator('.fr-message--error').count() >= 1 and 'Étape 2' in etape())
    pg.fill('#q-q_court', 'x' * 60)
    v('longueur maximale posée (maxlength=40)', pg.get_attribute('#q-q_court', 'maxlength') == '40')
    pg.fill('#q-q_court', 'Alex'); pg.fill('#q-q_long', 'ligne 1\nligne 2')
    v('texte long : 5 lignes', pg.get_attribute('#q-q_long', 'rows') == '5')
    pg.fill('#q-q_mail', 'pas-un-courriel'); suivant()
    v('courriel invalide refusé', 'Étape 2' in etape())
    pg.fill('#q-q_mail', 'a@b.fr'); pg.fill('#q-q_tel', '0102030405'); pg.fill('#q-q_lien', 'exemple'); suivant()
    v('adresse web sans http(s):// refusée', 'Étape 2' in etape())
    pg.fill('#q-q_lien', 'https://x.fr'); pg.fill('#q-q_heure', '14:30'); suivant()
    v('étape 3', 'Étape 3 sur 8' in etape())

    # --- Étape 3 : nombres et dates
    v('nombre : valeur par défaut 10', pg.input_value('#q-q_nombre') == '10')
    pg.fill('#q-q_nombre', '150'); suivant()
    v('nombre au-dessus du maximum refusé', 'Étape 3' in etape())
    pg.fill('#q-q_nombre', '42')
    v('échelle : 5 boutons avec libellés', pg.locator('input[name="q-q_echelle"]').count() == 5 and 'Pas du tout' in pg.inner_text('#racine') and 'Tout à fait' in pg.inner_text('#racine') and 'Moyen' in pg.inner_text('#racine'))
    pg.locator('input[name="q-q_echelle"]').nth(3).check(force=True)
    pg.fill('#q-q_date', '2026-12-08'); pg.fill('#q-q_datetime', '2026-12-08T10:15'); suivant()
    v('étape 4', 'Étape 4 sur 8' in etape())

    # --- Étape 4 : choix
    v('radio : défaut Deuxième', pg.locator('input[name="q-q_radio"][value="Deuxième"]').is_checked())
    v('liste déroulante', pg.locator('select#q-q_liste').count() == 1)
    pg.select_option('#q-q_liste', 'Vert')
    v('« Autre » : champ précision masqué', not pg.locator('#q-q_autre-precision').is_visible())
    pg.locator('input[name="q-q_autre"][value="Autre"]').check(force=True)
    v('« Autre » : champ précision visible', pg.locator('#q-q_autre-precision').is_visible())
    pg.fill('#q-q_autre-precision', 'Marche')
    # « Autre » seul : l'ordre aléatoire est testé plus bas
    pg.locator('input[name="q-q_cases"][value="Lecture"]').check(force=True)
    pg.locator('input[name="q-q_cases"][value="Sport"]').check(force=True)
    pg.locator('input[name="q-q_cases"][value="Musique"]').check(force=True); suivant()
    v('cases : 3 choix refusés (maximum 2)', 'Étape 4' in etape() and pg.locator('.fr-message--error').count() >= 1)
    pg.locator('input[name="q-q_cases"][value="Aucun"]').check(force=True)
    v('choix exclusif : « Aucun » décoche les autres', pg.locator('input[name="q-q_cases"]:checked').count() == 1)
    pg.locator('input[name="q-q_cases"][value="Musique"]').check(force=True)
    v('choix exclusif : cocher un autre décoche « Aucun »', not pg.locator('input[name="q-q_cases"][value="Aucun"]').is_checked())
    pg.locator('input[name="q-q_cases"][value="Lecture"]').check(force=True)
    pg.locator('button[title^="Descendre « Coût"]').click()          # classement : Délai, Coût, Qualité
    pg.locator('input[name="q-q_ouinon"][value="non"]').check(force=True)
    v('case à cocher cochée par défaut', pg.locator('#q-q_case').is_checked())
    pg.locator('label[for="q-q_inter"]').click()
    suivant()
    v('étape 5', 'Étape 5 sur 8' in etape())

    # --- Étape 5 : tableau et listes liées
    pg.locator('input[name="q-mat-0"][value="D’accord"]').check(force=True)
    pg.locator('input[name="q-mat-1"][value="Pas d’accord"]').check(force=True)
    pg.select_option('#q-q_ref', label='Formation')
    pg.locator('input[name="q-q_refr"][value="3"]').check(force=True)
    pg.locator('input[name="q-q_refl"][value="1"]').check(force=True); pg.locator('input[name="q-q_refl"][value="3"]').check(force=True)
    pg.locator('button[title^="Monter « Numérique"]').click() if pg.locator('button[title^="Monter « Numérique"]').count() else None
    suivant()
    v('étape 6 : contrôles de saisie et lieux', 'Étape 6 sur 8' in etape())
    v('étape 6 : bloc répétable présent (un responsable au départ)', pg.locator('.qd-repetable__item').count() == 1)
    pg.fill('#q-g_resp-1-c_nom', 'Dupont')
    suivant()
    v('étape 7', 'Étape 7 sur 8' in etape())

    # --- Étape 6 : conditions
    v('message « nombre élevé » masqué au départ', not pg.locator('[data-element="b5"]').is_visible())
    v('question « une des deux conditions » masquée au départ', not pg.locator('[data-element="q_combi"]').is_visible())
    pg.fill('#q-q_sup', '60')
    v('nombre > 50 : message visible', pg.locator('[data-element="b5"]').is_visible())
    v('nombre > 50 : question combinée (mode OU) visible', pg.locator('[data-element="q_combi"]').is_visible())
    pg.fill('#q-q_sup', '20')
    v('nombre ≤ 50 : message de nouveau masqué', not pg.locator('[data-element="b5"]').is_visible())
    pg.locator('input[name="q-q_cond"][value="non"]').check(force=True)
    v('Non : l\'étape conditionnelle reste masquée (« Étape 7 sur 8 »)', 'Étape 7 sur 8' in etape() and libelle() == 'Suivant')
    pg.locator('input[name="q-q_cond"][value="oui"]').check(force=True)
    v('Oui : l\'étape conditionnelle apparaît (« Étape 7 sur 9 »)', 'Étape 7 sur 9' in etape())
    v('Oui : question combinée visible (mode OU)', pg.locator('[data-element="q_combi"]').is_visible())
    suivant()
    v('étape conditionnelle affichée', 'Étape 8 sur 9' in etape())
    suivant()
    v('question obligatoire de l\'étape conditionnelle refusée si vide', 'Étape 8' in etape())
    pg.fill('#q-q_avis', 'Un avis détaillé'); suivant()

    # --- Étape 8 : dernière
    v('dernière étape : bouton Envoyer', libelle() == 'Envoyer')
    pg.fill('#q-q_pre', 'Mon organisme')
    pg.locator('button[type=submit]').click(); pg.wait_for_timeout(200)
    v('case obligatoire non cochée : envoi refusé', pg.evaluate('window.ENVOYES.length') == 0)
    pg.locator('#q-q_accord').check(force=True)
    pg.locator('button[type=submit]').click(); pg.wait_for_timeout(300)
    env = pg.evaluate('window.ENVOYES')
    v('un envoi', len(env) == 1)
    r = env[0] if env else {}
    attendu = {
        'Texte_court': 'Alex', 'Texte_long': 'ligne 1\nligne 2', 'Courriel': 'a@b.fr', 'Telephone': '0102030405', 'Lien': 'https://x.fr', 'Heure': '14:30',
        'Nombre': 42, 'Note': 4, 'Choix_radio': 'Deuxième', 'Choix_liste': 'Vert', 'Choix_avec_autre': 'Autre', 'Choix_avec_autre_precision': 'Marche',
        'Choix_multiples': ['L', 'Lecture', 'Musique'], 'Classement': ['L', 'Délai', 'Coût', 'Qualité'], 'Oui_non': False, 'Case': True, 'Interrupteur': True,
        'Tableau_accueil': 'D’accord', 'Tableau_documentation': 'Pas d’accord', 'Theme': 2, 'Theme_radio': 3, 'Themes_cases': ['L', 1, 3],
        'Avis_detaille': True, 'Avis': 'Un avis détaillé', 'Accord': True}
    for k, val in attendu.items():
        v(f'colonne {k} = {val!r}', r.get(k) == val or (k == 'Note' and str(r.get(k)) == '4') or (k == 'Nombre' and float(r.get(k, -1)) == 42))
    v('colonne Date (jour choisi)', 'Date' in r and r['Date'] is not None)
    v('colonne Date_et_heure remplie', 'Date_et_heure' in r and r['Date_et_heure'] is not None)
    v('colonne Themes_classes (classement de références) remplie', isinstance(r.get('Themes_classes'), list) and r['Themes_classes'][0] == 'L')
    v('colonne préremplie Organisme', r.get('Organisme') == 'Mon organisme')
    v('aucune erreur JavaScript', not erreurs)

    # --- Ordre aléatoire : sur 12 affichages, plus d'un ordre
    petit = {'titre': 'T', 'etapes': [{'id': 'e1', 'titre': '', 'elements': [
        {'id': 'a', 'genre': 'question', 'colonne': 'A', 'type': 'Choice', 'libelle': 'A', 'affichage': 'radio', 'aleatoire': True, 'choix': ['1', '2', '3', '4', '5', '6']}]}]}
    ordres = set()
    for _ in range(12):
        pg.evaluate('([c, h]) => monterTest(c, h)', [petit, {'A': {'type': 'Choice', 'choix': ['1', '2', '3', '4', '5', '6']}}])
        ordres.add(tuple(pg.locator('input[name="q-a"]').evaluate_all('l => l.map(i => i.value)')))
    v('ordre aléatoire : plusieurs ordres observés', len(ordres) > 1)
    b.close()
print(ok, 'OK', ko, 'échec(s)'); raise SystemExit(ko)
