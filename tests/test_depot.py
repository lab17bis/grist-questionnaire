"""Numéro de dépôt, date de réception (colonnes remplies par Grist) et accusé de réception imprimable.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_depot.py"""
import os, re, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
mockjs = open(os.path.join(RACINE, 'tests', 'grist-mock.js')).read()
PORT = os.environ.get('PORT', 8790)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    erreurs = []
    # ---- Éditeur : enregistrement des colonnes
    pg = b.new_context(viewport={'width': 1400, 'height': 1100}).new_page()
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.route('https://docs.getgrist.com/grist-plugin-api.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mockjs))
    pg.route(re.compile(r'^https://cdn\.jsdelivr\.net/'), lambda r: r.abort())
    mock = {'tables': {'T': {'colonnes': {'Nom': {'type': 'Text'}}, 'lignes': []}}, 'table': 'T', 'utilisateur': {'email': 'a@exemple.fr', 'nom': 'A'}}
    pg.add_init_script('window.MOCK = window.MOCK || ' + json.dumps(mock) + ';')
    pg.goto(f'http://localhost:{PORT}/editeur.html'); pg.wait_for_selector('li.ed-item')
    cols = lambda: pg.evaluate('window.MOCK.tables.T.colonnes')
    pg.locator('.cl-sous button', has_text='Textes').first.click()
    pg.locator('#p-c-depot-actif').check(force=True)
    pg.locator('#p-c-depot-prefixe').fill('AP"26')
    pg.locator('#p-c-ouverture-debut').fill('2026-01-15T08:00')
    pg.locator('#p-c-ouverture-fin').fill('2026-07-15T18:00')
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    c = cols()
    verifier('colonne Depot_numero : formule sur le numéro de ligne, préfixe nettoyé', c.get('Depot_numero', {}).get('isFormula') is True and c['Depot_numero']['formula'] == '"{}-{:05d}".format("AP26", $id)', c.get('Depot_numero'))
    verifier('colonne Recu_le : date remplie par Grist à la création (NOW())', c.get('Recu_le', {}).get('formula') == 'NOW()' and c['Recu_le']['isFormula'] is False and c['Recu_le']['type'].startswith('DateTime'), c.get('Recu_le'))
    f = c.get('Dans_periode', {}).get('formula', '')
    # 15 janvier 2026 08:00 (heure de Paris, UTC+1) = 07:00 UTC ; 15 juillet 2026 18:00 (UTC+2) = 16:00 UTC
    verifier('colonne Dans_periode : bornes en heure de Paris', '>= 1768460400' in f and '<= 1784131200' in f, f)
    verifier('les colonnes techniques ne deviennent pas des questions', not pg.evaluate('Array.from(document.querySelectorAll("li.ed-item")).some(l => /Recu_le|Depot_numero|Dans_periode/.test(l.textContent))'))
    pg.locator('#p-c-ouverture-fin').fill('2026-08-01T12:00'); pg.locator('#enregistrer').click(); pg.wait_for_timeout(600)
    verifier('changer la clôture met la formule à jour', '<= 1785578400' in cols()['Dans_periode']['formula'], cols()['Dans_periode']['formula'])
    verifier('pas de colonne en double après deux enregistrements', len([k for k in cols() if k.startswith('Depot_numero') or k.startswith('Recu_le') or k.startswith('Dans_periode')]) == 3, list(cols()))

    # ---- Page publique : accusé de réception
    pg2 = b.new_context(viewport={'width': 1000, 'height': 1200}).new_page()
    pg2.on('pageerror', lambda e: erreurs.append(str(e)))
    pg2.goto(f'http://localhost:{PORT}/tests/rendu.html')
    cfg = lambda depot: {'titre': 'Enquête', 'depot': depot, 'etapes': [{'id': 'e1', 'titre': 'E', 'elements': [
        {'id': 'a', 'genre': 'question', 'colonne': 'Nom', 'libelle': 'Votre nom', 'type': 'Text'},
        {'id': 'b', 'genre': 'question', 'colonne': 'Cas', 'libelle': 'Cases', 'type': 'ChoiceList', 'choix': ['X', 'Y']}]}]}
    champs = {'Nom': {'type': 'Text'}, 'Cas': {'type': 'ChoiceList', 'choix': ['X', 'Y']}}
    def monter(depot, rep):
        pg2.evaluate('''([c, ch, rep]) => { window.ENVOYES = []; QuestionnaireRendu.monter(document.getElementById("racine"), { config: c, champs: ch,
          envoyer: function (champs) { window.ENVOYES.push(champs); return Promise.resolve(rep); } }); }''', [cfg(depot), champs, rep])
    monter({'actif': True, 'prefixe': 'AP'}, {'records': [{'id': 42}]})
    pg2.get_by_label('Votre nom').fill('Camille'); pg2.get_by_label('X', exact=True).check(force=True)
    pg2.get_by_role('button', name='Envoyer').click(); pg2.wait_for_timeout(400)
    t = pg2.inner_text('#racine')
    verifier('accusé : numéro attribué par Grist (AP-00042)', 'AP-00042' in t, t[:300])
    verifier('accusé : date de réponse indiquée', 'Réponse envoyée le' in t)
    verifier('accusé : récapitulatif des réponses', 'Votre nom' in t and 'Camille' in t and 'X' in t)
    verifier('accusé : bouton imprimer / PDF', pg2.get_by_role('button', name='Imprimer ou enregistrer en PDF').count() == 1)
    pg2.emulate_media(media='print')
    visible = pg2.evaluate('''() => { const v = e => getComputedStyle(e).visibility !== "hidden"; return [v(document.querySelector(".qd-accuse")), v(document.querySelector(".qd-titre"))]; }''')
    verifier('impression : seul l\'accusé reste visible', visible == [True, False], visible)
    pg2.emulate_media(media='screen')
    # pas de récapitulatif si désactivé ; numéro indisponible si Grist ne renvoie rien ; rien si non activé
    monter({'actif': True, 'recapitulatif': False}, {'records': [{'id': 7}]})
    pg2.get_by_label('Votre nom').fill('Camille'); pg2.get_by_role('button', name='Envoyer').click(); pg2.wait_for_timeout(300)
    t = pg2.inner_text('#racine')
    verifier('sans récapitulatif : numéro seul (D-00007)', 'D-00007' in t and 'Récapitulatif' not in t, t[:200])
    monter({'actif': True}, None)
    pg2.get_by_label('Votre nom').fill('C'); pg2.get_by_role('button', name='Envoyer').click(); pg2.wait_for_timeout(300)
    verifier('Grist ne renvoie pas de numéro : accusé honnête', 'indisponible' in pg2.inner_text('#racine'))
    monter({}, {'records': [{'id': 1}]})
    pg2.get_by_label('Votre nom').fill('C'); pg2.get_by_role('button', name='Envoyer').click(); pg2.wait_for_timeout(300)
    verifier('désactivé : aucun accusé (existant inchangé)', 'Accusé de réception' not in pg2.inner_text('#racine'))
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'{ok} OK, {ko} échec(s)')
