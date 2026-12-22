"""Reprise de saisie : la saisie survit au rechargement (sessionStorage), pilote les conditions, disparaît après l'envoi.
Lancer un serveur à la racine (python3 -m http.server PORT), puis : PORT=… python3 tests/test_brouillon.py"""
import os, json
from playwright.sync_api import sync_playwright
ok = ko = 0
def verifier(nom, cond, detail=''):
    global ok, ko
    print(('OK   ' if cond else 'ÉCHEC ') + nom + ('' if cond or not detail else ' — ' + str(detail))); ok += bool(cond); ko += (not cond)
PORT = os.environ.get('PORT', 8790)
def config(envoi=None):
    return {'titre': 'Enquête', 'majLe': 'v1', 'envoi': envoi or {}, 'etapes': [
        {'id': 'e1', 'titre': 'Vous', 'elements': [
            {'id': 'a', 'genre': 'question', 'colonne': 'Nom', 'libelle': 'Votre nom', 'type': 'Text'},
            {'id': 'b', 'genre': 'question', 'colonne': 'Aide', 'libelle': 'Avez-vous besoin d\'aide', 'type': 'Choice', 'choix': ['oui', 'non']},
            {'id': 'c', 'genre': 'question', 'colonne': 'Quoi', 'libelle': 'Laquelle', 'type': 'Text',
             'conditions': {'mode': 'et', 'regles': [{'question': 'b', 'operateur': 'egal', 'valeur': 'oui'}]}}]},
        {'id': 'e2', 'titre': 'Suite', 'elements': [
            {'id': 'd', 'genre': 'question', 'colonne': 'Cas', 'libelle': 'Cases', 'type': 'ChoiceList', 'choix': ['X', 'Y']}]}]}
champs = {'Nom': {'type': 'Text'}, 'Aide': {'type': 'Choice', 'choix': ['oui', 'non']}, 'Quoi': {'type': 'Text'}, 'Cas': {'type': 'ChoiceList', 'choix': ['X', 'Y']}}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
    erreurs = []
    pg = b.new_context(viewport={'width': 1000, 'height': 1200}).new_page()
    pg.on('pageerror', lambda e: erreurs.append(str(e)))
    pg.goto(f'http://localhost:{PORT}/tests/rendu.html')
    def monter(cfg):
        pg.evaluate('''([c, ch]) => { window.ENVOYES = []; QuestionnaireRendu.monter(document.getElementById("racine"), { config: c, champs: ch,
          envoyer: function (champs) { window.ENVOYES.push(champs); return Promise.resolve(); } }); }''', [cfg, champs])
    monter(config())
    pg.get_by_label('Votre nom').fill('Camille')
    pg.get_by_label('oui', exact=True).check(force=True)
    verifier('condition satisfaite : la question dépendante apparaît', pg.get_by_label('Laquelle').is_visible())
    pg.get_by_label('Laquelle').fill('Un formulaire')
    pg.wait_for_timeout(500)
    pg.get_by_role('button', name='Suivant').click(); pg.wait_for_timeout(200)
    pg.get_by_label('Y', exact=True).check(force=True); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_selector('#racine', state='attached')
    monter(config()); pg.wait_for_timeout(300)
    verifier('rechargement : message de reprise affiché', 'saisie précédente a été retrouvée' in pg.inner_text('#racine'))
    verifier('rechargement : on revient à l\'étape où l\'on était', pg.get_by_label('Cases').count() > 0 or pg.get_by_label('Y', exact=True).is_visible())
    verifier('rechargement : choix multiple restauré', pg.get_by_label('Y', exact=True).is_checked() and not pg.get_by_label('X', exact=True).is_checked())
    pg.get_by_role('button', name='Précédent').click(); pg.wait_for_timeout(200)
    verifier('rechargement : texte restauré', pg.get_by_label('Votre nom').input_value() == 'Camille')
    verifier('rechargement : choix restauré et condition rejouée (question dépendante visible)', pg.get_by_label('oui', exact=True).is_checked() and pg.get_by_label('Laquelle').is_visible() and pg.get_by_label('Laquelle').input_value() == 'Un formulaire')
    # envoi : la saisie n'est plus gardée
    pg.get_by_role('button', name='Suivant').click(); pg.wait_for_timeout(200)
    pg.get_by_role('button', name='Envoyer').click(); pg.wait_for_timeout(400)
    verifier('envoi : réponses envoyées', len(pg.evaluate('window.ENVOYES')) == 1)
    pg.reload(); pg.wait_for_selector('#racine', state='attached'); monter(config()); pg.wait_for_timeout(300)
    verifier('après l\'envoi : rien n\'est restauré', 'retrouvée' not in pg.inner_text('#racine') and pg.get_by_label('Votre nom').input_value() == '')
    # « Effacer et recommencer »
    pg.get_by_label('Votre nom').fill('Zoé'); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_selector('#racine', state='attached'); monter(config()); pg.wait_for_timeout(300)
    verifier('seconde saisie retrouvée', pg.get_by_label('Votre nom').input_value() == 'Zoé')
    pg.get_by_role('button', name='Effacer et recommencer').click(); pg.wait_for_timeout(300)
    verifier('effacer : formulaire vide et message retiré', pg.get_by_label('Votre nom').input_value() == '' and 'retrouvée' not in pg.inner_text('#racine'))
    pg.reload(); pg.wait_for_selector('#racine', state='attached'); monter(config()); pg.wait_for_timeout(300)
    verifier('effacer : rien à la visite suivante', 'retrouvée' not in pg.inner_text('#racine'))
    # désactivable
    pg.get_by_label('Votre nom').fill('Léa'); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_selector('#racine', state='attached'); monter(config({'brouillon': False})); pg.wait_for_timeout(300)
    verifier('désactivé : rien n\'est restauré', pg.get_by_label('Votre nom').input_value() == '')
    # le code d'un autre questionnaire (version différente) ne reprend pas cette saisie
    c2 = config(); c2['majLe'] = 'v2'
    monter(c2); pg.wait_for_timeout(200)
    verifier('autre version du questionnaire : pas de reprise', pg.get_by_label('Votre nom').input_value() == '')
    verifier('aucune erreur JavaScript', not erreurs, erreurs)
    b.close()
print(f'{ok} OK, {ko} échec(s)')
