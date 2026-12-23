"""Tableau de choix : centré sur ordinateur, empilé sur téléphone. Mode démonstration. Serveur à lancer à la racine du dépôt : python3 -m http.server 8790"""
import os, sys
from playwright.sync_api import sync_playwright
BASE = f"http://localhost:{os.environ.get('PORT', '8790')}/"
CHROME = os.environ.get('CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
res = []
def ok(nom, cond, detail=''): res.append(bool(cond)); print(('OK    ' if cond else 'ÉCHEC ') + nom + ('' if cond else ' : ' + str(detail)))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    import json
    conf = {'titre': 'Essai', 'etapes': [{'id': 'e', 'titre': 'E', 'elements': [{'id': 'mat', 'genre': 'matrice', 'libelle': 'Tableau', 'colonnesChoix': ['Pas du tout d\'accord', 'Plutôt d\'accord', 'Tout à fait d\'accord'], 'lignes': [{'libelle': 'Accueil', 'colonne': 'A'}, {'libelle': 'Délais', 'colonne': 'B'}]}]}]}
    def page(l):
        pg = b.new_page(viewport={'width': l, 'height': 800}); pg.goto(BASE + 'tests/rendu.html')
        pg.evaluate("()=>{const k=document.createElement('link');k.rel='stylesheet';k.href='../vendor/dsfr/dsfr.min.css';document.head.prepend(k)}"); pg.wait_for_timeout(500)
        pg.evaluate('c => monterTest(c, {A: {type: "Choice"}, B: {type: "Choice"}})', conf); pg.wait_for_selector('.qd-matrice'); return pg
    pg = page(1100)
    e = pg.evaluate("()=>{const c=x=>{const r=x.getBoundingClientRect();return r.left+r.width/2};const t=[...document.querySelectorAll('.qd-matrice thead th')],i=[...document.querySelector('.qd-matrice tbody tr').querySelectorAll('label')];return Math.max(...t.map((x,k)=>Math.abs(c(x)-(i[k].getBoundingClientRect().left+8))))}")
    ok('pastilles centrées sous leur colonne', e < 2, e)
    pg = page(380)
    ok('téléphone : rien ne dépasse', pg.evaluate("document.querySelector('.qd-matrice-cadre').scrollWidth<=document.querySelector('.qd-matrice-cadre').clientWidth"))
    ok('téléphone : les choix sont écrits', pg.locator('.qd-matrice__choix').first.bounding_box()['width'] > 60)
    pg.locator('.qd-matrice__choix', has_text='Plutôt').nth(1).click()
    ok('toucher le texte coche la réponse', pg.locator('input[name="q-mat-1"]:checked').get_attribute('value') == "Plutôt d'accord")
    ok('nom lu : sujet et choix', pg.locator('.qd-matrice label').first.text_content() == "Accueil : Pas du tout d'accord")
    b.close()
print(res.count(True), 'réussis,', res.count(False), 'échoués'); sys.exit(0 if all(res) else 1)
