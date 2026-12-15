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
    verifier('construction : pleine page, plus de volet de droite', pg.locator('#proprietes').count() == 0)

    # Intitulé modifié sur place
    span = pg.locator('[data-libelle-inline]').first
    ident = span.get_attribute('data-libelle-inline')
    span.click(); pg.keyboard.press('Control+A'); pg.keyboard.type('Votre nom complet'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    verifier('intitulé sur place : pas de champ redondant dans les réglages', pg.locator('#p-libelle').count() == 0 and pg.locator('#p-_etape').count() == 0)
    verifier('intitulé sur place : le rendu est redessiné avec le nouvel intitulé', 'Votre nom complet' in pg.locator(f'.ed-bloc[data-id="{ident}"]').inner_text())

    # Obligatoire
    pg.locator(f'label[for="ob-{ident}"]').click(); pg.wait_for_timeout(300)
    verifier('obligatoire : case cochée et bloc choisi', pg.locator(f'#ob-{ident}').is_checked() and 'est-choisi' in (pg.locator(f'.ed-bloc[data-id="{ident}"]').get_attribute('class') or ''))


    # Case « Obligatoire » : sur la même ligne que le type et les boutons, à droite
    centres = pg.evaluate("""() => { const o = document.querySelector('.ed-bloc .ed-bloc__outils'); const c = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
      return { type: c(o.querySelector('.ed-bloc__type')), obl: c(o.querySelector('.ed-bloc__obligatoire')), bouton: c(o.querySelector('.ed-poignee')),
               xObl: o.querySelector('.ed-bloc__obligatoire').getBoundingClientRect().left, xType: o.querySelector('.ed-bloc__type').getBoundingClientRect().left }; }""")
    verifier('obligatoire : alignée sur la ligne du type et des boutons', abs(centres['obl'] - centres['type']) <= 2 and abs(centres['obl'] - centres['bouton']) <= 2, centres)
    verifier('obligatoire : à droite du type', centres['xObl'] > centres['xType'] + 100, centres)

    # Propositions modifiables sur place (Service : Accueil, Examens)
    ids = pg.evaluate("[...document.querySelectorAll('.ed-bloc')].map(b => b.dataset.id)")
    id_nom, id_service, id_avis = ids[0], ids[1], ids[2]
    service = lambda: pg.locator(f'.ed-bloc[data-id="{id_service}"]')
    verifier('propositions : une zone modifiable par proposition', service().locator('[data-choix-inline]').count() == 2, service().locator('[data-choix-inline]').count())
    verifier('propositions : pas de zone modifiable sur une question texte', pg.locator(f'.ed-bloc[data-id="{id_nom}"] [data-choix-inline]').count() == 0)
    service().locator('[data-choix-inline][data-index="0"]').click(); pg.keyboard.press('Control+A'); pg.keyboard.type('Accueil et orientation'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    verifier('propositions : renommée sur place', 'Accueil et orientation' in service().inner_text() and service().locator('[data-choix-inline]').count() == 2)
    verifier('propositions : pas de liste redondante dans les réglages', pg.locator('#p-choix').count() == 0)
    service().locator('.ed-choix__ajouter').click(); pg.wait_for_timeout(300)
    verifier('propositions : une nouvelle est ajoutée et prête à être saisie', service().locator('[data-choix-inline]').count() == 3
             and pg.evaluate("document.activeElement && document.activeElement.hasAttribute('data-choix-inline')"))
    pg.keyboard.type('Orientation'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    verifier('propositions : nouvelle proposition nommée', 'Orientation' in service().inner_text())
    service().locator('[data-choix-inline][data-index="1"]').hover()
    service().locator('.ed-choix__retirer').nth(1).click(); pg.wait_for_timeout(300)
    verifier('propositions : retirée', service().locator('[data-choix-inline]').count() == 2 and 'Examens' not in service().inner_text())
    # doublon refusé
    service().locator('[data-choix-inline][data-index="1"]').click(); pg.keyboard.press('Control+A'); pg.keyboard.type('Accueil et orientation'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    verifier('propositions : un doublon est refusé', service().locator('[data-choix-inline]').all_inner_texts() == ['Accueil et orientation', 'Orientation'], service().locator('[data-choix-inline]').all_inner_texts())

    # Logique conditionnelle sous la question (la première question n'en a pas : rien ne la précède)
    verifier('logique : absente sous la première question', pg.locator(f'.ed-bloc[data-id="{id_nom}"] [data-logique]').count() == 0)
    avis = lambda: pg.locator(f'.ed-bloc[data-id="{id_avis}"]')
    verifier('logique : présente sous les questions suivantes, désactivée', avis().locator('[data-logique]').count() == 1 and avis().locator('.ed-logique__ligne').count() == 0)
    avis().locator('label[for^="lg"]').first.click(); pg.wait_for_timeout(300)
    verifier('logique : activée, première règle « Afficher si »', avis().locator('.ed-logique__ligne').count() == 1 and 'Afficher si' in avis().locator('.ed-logique__ligne').inner_text())
    verifier('logique : le bloc devient la sélection, ses réglages suivent', 'est-choisi' in (avis().get_attribute('class') or '') and 'Colonne Grist' in avis().locator('[data-reglages]').inner_text())
    avis().locator('select[data-rprop="element"]').select_option(id_service); pg.wait_for_timeout(300)
    verifier('logique : valeurs en menu déroulant fermé au départ', avis().locator('details.ed-menu').count() == 1 and avis().locator('details.ed-menu[open]').count() == 0)
    avis().locator('details.ed-menu summary').click(); pg.wait_for_timeout(200)
    avis().locator('.ed-menu__liste label', has_text='Accueil et orientation').click(); pg.wait_for_timeout(300)
    verifier('logique : valeur cochée parmi les propositions', avis().locator('.ed-menu__liste input:checked').count() == 1)
    verifier('logique : le menu reste ouvert après la coche et résume la sélection', avis().locator('details.ed-menu[open]').count() == 1 and 'Accueil et orientation' in avis().locator('.ed-menu__resume').inner_text())
    pg.mouse.click(2, 2); pg.wait_for_timeout(200)
    verifier('logique : un clic ailleurs referme le menu', avis().locator('details.ed-menu[open]').count() == 0)
    # Options avancées : repliées tant qu'aucune n'est réglée
    avis().locator('.ed-bloc__rendu').click(); pg.wait_for_timeout(200)
    verifier('réglages : options avancées repliées par défaut', avis().locator('details.ed-avance').count() == 1 and avis().locator('details.ed-avance[open]').count() == 0)
    avis().locator('details.ed-avance summary').click(); pg.wait_for_timeout(200)
    avis().locator('#p-longueurMax').fill('80'); pg.wait_for_timeout(300)
    verifier('réglages : une option avancée se règle une fois le volet ouvert', pg.evaluate("(window.MOCK && 1) || 1") and avis().locator('#p-longueurMax').input_value() == '80')
    avis().locator('[data-action="regle-ajouter"]').click(); pg.wait_for_timeout(300)
    verifier('logique : deuxième règle avec Et / Ou', avis().locator('.ed-logique__ligne').count() == 2 and avis().locator('.ed-logique__ligne').nth(1).locator('select[data-action="condition-mode"]').count() == 1)
    avis().locator('select[data-action="condition-mode"]').select_option('une'); pg.wait_for_timeout(300)
    verifier('logique : mode Ou gardé', avis().locator('select[data-action="condition-mode"]').input_value() == 'une')
    avis().locator('[data-action="regle-supprimer"]').nth(1).click(); pg.wait_for_timeout(300)
    verifier('logique : règle supprimée', avis().locator('.ed-logique__ligne').count() == 1)
    verifier('logique : badge Conditionnelle', avis().locator('.fr-badge', has_text='Conditionnelle').count() == 1)
    verifier('logique : identifiants uniques', pg.evaluate("(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return ids.length === new Set(ids).size; })()"))
    # renommer la proposition visée : la règle suit
    service().locator('[data-choix-inline][data-index="0"]').click(); pg.keyboard.press('Control+A'); pg.keyboard.type('Accueil'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    c = cfg(); el_avis = [e for e in elements(c) if e['id'] == id_avis][0]; el_service = [e for e in elements(c) if e['id'] == id_service][0]
    regle = (el_avis.get('condition') or {}).get('regles', [{}])[0]
    verifier('enregistré : la règle suit la proposition renommée', regle.get('element') == id_service and regle.get('valeur') == ['Accueil'], regle)
    verifier('enregistré : choix de la question', el_service.get('choix') == ['Accueil', 'Orientation'], el_service.get('choix'))
    ch = json.loads(pg.evaluate("window.MOCK.tables.T.colonnes.Service.widgetOptions")).get('choices')
    verifier('enregistré : liste de choix de la colonne Grist mise à jour', ch == ['Accueil', 'Orientation'], ch)
    # étape : logique sous le titre de l'étape (rien ne la précède : absente pour la première étape)
    verifier('logique : absente sous la première étape', pg.locator('.ed-construction').first.locator('> [data-logique]').count() == 0)

    pg.locator('[data-action="ajouter-etape"]').click(); pg.wait_for_timeout(300)
    etape2 = pg.locator('.ed-construction').nth(1)
    verifier('logique : présente sous le titre de la deuxième étape', etape2.locator('[data-logique-type="etape"]').count() == 1)
    etape2.locator('label[for^="lg"]').first.click(); pg.wait_for_timeout(300)
    verifier('logique d\'étape : activée avec une règle', etape2.locator('.ed-logique__ligne').count() == 1 and etape2.locator('.fr-badge', has_text='Conditionnelle').count() == 1)
    pg.locator('#enregistrer').click(); pg.wait_for_timeout(700)
    verifier('enregistré : condition de la deuxième étape', bool((cfg()['etapes'][1].get('condition') or {}).get('regles')), cfg()['etapes'][1].get('condition'))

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
    # Fiches hautes : le glisser réel dépend du défilement, on rejoue les trois événements du navigateur sur le bloc source et la cible.
    pg.evaluate("""([src, dst]) => {
      const dt = new DataTransfer();
      const s = document.querySelector('.ed-bloc[data-id="' + src + '"]'), d = document.querySelector('.ed-bloc[data-id="' + dst + '"]');
      const r = d.getBoundingClientRect();
      const ev = (n, cible, y) => cible.dispatchEvent(new DragEvent(n, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: y }));
      ev('dragstart', s, 0); ev('dragover', d, r.top + 5); ev('drop', d, r.top + 5); ev('dragend', s, 0);
    }""", [id_dernier, blocs.first.get_attribute('data-id')]); pg.wait_for_timeout(400)
    verifier('glisser-déposer : bloc déplacé en tête', pg.locator('.ed-construction').first.locator('.ed-bloc').first.get_attribute('data-id') == id_dernier)

    # Déplacer après… : le premier bloc passe après le deuxième
    ids_av = pg.evaluate("[...document.querySelectorAll('.ed-bloc')].map(b => b.dataset.id)")
    pg.locator(f'.ed-bloc[data-id="{ids_av[0]}"] select[data-action="deplacer-apres"]').select_option(ids_av[1]); pg.wait_for_timeout(300)
    ids_ap = pg.evaluate("[...document.querySelectorAll('.ed-bloc')].map(b => b.dataset.id)")
    verifier('déplacer après : le bloc passe derrière le suivant', ids_ap[:2] == [ids_av[1], ids_av[0]], ids_ap)
    verifier('construction : pied de fiche (numéro, flèches, déplacer, supprimer)', pg.locator('.ed-bloc').first.locator('.ed-bloc__numero, [data-action="monter-element"], [data-action="descendre-element"], select[data-action="deplacer-apres"], [data-action="supprimer-element"]').count() == 5)

    # Logique : la cellule « valeur » a la même forme (libellé + contrôle de même hauteur) pour tous les types de question
    pg.locator('.ed-bloc').nth(2).locator('.ed-bloc__rendu').click(); pg.wait_for_timeout(200)
    blocs_n = pg.locator('.ed-bloc')
    formes = []
    for k in range(blocs_n.count()):
        bl = blocs_n.nth(k)
        if bl.locator('[data-action="logique-activer"]').count() == 0: continue
        if not bl.locator('.ed-logique__ligne').count():
            bl.locator('label[for^="lg"]').first.click(); pg.wait_for_timeout(200)
        for cv in bl.locator('.ed-logique__ligne').all():
            formes.append((cv.locator('.ed-champ').count(), cv.locator('.ed-champ__lib').count()))
    verifier('logique : mêmes cellules (3 champs étiquetés) pour chaque règle, quel que soit le type', formes and all(f == (3, 3) for f in formes), formes)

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
