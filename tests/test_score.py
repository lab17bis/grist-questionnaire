"""Score : points par réponse, note comptée, questions masquées exclues, score envoyé dans sa colonne et montré après l'envoi.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_score.py"""
import os
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom); ok += bool(cond); ko += (not cond)
q = lambda id, **kw: dict({'id': id, 'genre': 'question'}, **kw)
config = {'titre': 'Quiz', 'score': {'actif': True, 'colonne': 'Score', 'afficher': True, 'message': 'Vous avez {score} points sur {max}.'},
          'etapes': [{'id': 'e1', 'titre': 'E', 'elements': [
    q('a', colonne='Accueil', libelle='Un accueil est prévu', type='Choice', choix=['Oui', 'En partie', 'Non'], points={'Oui': 2, 'En partie': 1, 'Non': 0}),
    q('b', colonne='Outils', libelle='Outils utilisés', type='ChoiceList', choix=['Agenda', 'Messagerie', 'Aucun'], points={'Agenda': 1, 'Messagerie': 1, 'Aucun': -1}),
    q('c', colonne='Charte', libelle='Une charte existe', type='Bool', affichage='ouinon', points={'Oui': 3, 'Non': 0},
      condition={'regles': [{'element': 'a', 'operateur': 'parmi', 'valeur': ['Oui']}]}),
    q('d', colonne='Note', libelle='Votre note', type='Int', affichage='echelle', min=1, max=5, compterNote=True)]}]}
champs = {'Accueil': {'type': 'Choice', 'choix': ['Oui', 'En partie', 'Non']}, 'Outils': {'type': 'ChoiceList', 'choix': ['Agenda', 'Messagerie', 'Aucun']},
          'Charte': {'type': 'Bool'}, 'Note': {'type': 'Int'}, 'Score': {'type': 'Numeric'}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    pg = b.new_page(); erreurs = []
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    base = f'http://localhost:{os.environ.get("PORT", 8790)}/tests/rendu.html'
    pg.goto(base); pg.evaluate('([c, ch]) => monterTest(c, ch)', [config, champs])
    pg.get_by_label('En partie').check(force=True); pg.get_by_label('Agenda').check(force=True); pg.get_by_label('Messagerie').check(force=True)
    pg.locator('input[type=radio][value="4"]').check(force=True)
    pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    env = pg.evaluate('window.ENVOYES')
    # 1 (en partie) + 2 (deux outils) + 4 (note) ; charte masquée (accueil ≠ Oui) : max = 2 + 2 + 5
    verifier('score envoyé dans sa colonne, question masquée exclue', env and env[-1].get('Score') == 7)
    t = pg.locator('.qd-score').inner_text() if pg.locator('.qd-score').count() else ''
    verifier('score montré après l\'envoi avec le maximum', 'Vous avez 7 points sur 9.' in t)
    pg.goto(base); pg.evaluate('([c, ch]) => monterTest(c, ch)', [config, champs])
    pg.get_by_label('Oui', exact=True).first.check(force=True); pg.wait_for_timeout(100)
    pg.locator('fieldset:has-text("Une charte existe") input[value=oui]').check(force=True)
    pg.get_by_label('Aucun').check(force=True)
    pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    env = pg.evaluate('window.ENVOYES')
    verifier('points négatifs et question affichée comptés (2 + 3 − 1)', env and env[-1].get('Score') == 4)
    sans = dict(config); sans['score'] = {'actif': False, 'colonne': 'Score'}
    pg.goto(base); pg.evaluate('([c, ch]) => monterTest(c, ch)', [sans, champs])
    pg.get_by_label('Non', exact=True).first.check(force=True)
    pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(300)
    env = pg.evaluate('window.ENVOYES')
    verifier('score désactivé : rien d\'envoyé ni d\'affiché', env and 'Score' not in env[-1] and pg.locator('.qd-score').count() == 0)
    verifier('aucune erreur JavaScript', not erreurs)
    if erreurs: print(erreurs)
    b.close()
print(f'{ok} OK, {ko} échec(s)')
raise SystemExit(1 if ko else 0)
