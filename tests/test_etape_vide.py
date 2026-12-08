"""Une étape dont tous les éléments sont masqués est sautée. Serveur à la racine, puis : PORT=… python3 tests/test_etape_vide.py"""
import os
from playwright.sync_api import sync_playwright
ok=ko=0
def v(n,c):
    global ok,ko; print(('OK   ' if c else 'ÉCHEC ')+n); ok+=bool(c); ko+=(not c)
def q(i,**k):
    d={'id':f'q{i}','genre':'question','colonne':f'Q{i}','type':'Text','libelle':f'Question {i}'}; d.update(k); return d
C={'titre':'T','etapes':[
 {'id':'e1','titre':'A','elements':[q(1)]},
 {'id':'e2','titre':'B (vide si Q1 ≠ go)','elements':[q(2,condition={'mode':'toutes','regles':[{'element':'q1','operateur':'egal','valeur':'go'}]})]},
 {'id':'e3','titre':'C','elements':[q(3)]}]}
ch={f'Q{i}':{'type':'Text'} for i in (1,2,3)}
def titre(pg): return pg.locator('.fr-stepper__title').first.inner_text()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox']); pg=b.new_page()
    pg.goto(f'http://localhost:{os.environ.get("PORT",8790)}/tests/rendu.html')
    pg.evaluate('([c,h])=>monterTest(c,h)',[C,ch])
    v('Q1 vide : 2 étapes', 'sur 2' in titre(pg))
    pg.locator('#q-q1').fill('non'); pg.locator('button:visible',has_text='Suivant').click()
    v('étape vide sautée : on arrive à C', titre(pg).startswith('C'))
    v('C est la dernière : Envoyer', pg.locator('button:visible',has_text='Envoyer').count()==1)
    pg.locator('button:visible',has_text='Précédent').click()
    pg.locator('#q-q1').fill('go')
    v('Q1=go : 3 étapes', 'sur 3' in titre(pg))
    pg.locator('button:visible',has_text='Suivant').click()
    v('étape B affichée', titre(pg).startswith('B'))
    # étape sans aucun élément : conservée
    pg.evaluate('([c,h])=>monterTest(c,h)',[{'titre':'T','etapes':[{'id':'e1','titre':'A','elements':[q(1)]},{'id':'e2','titre':'Vide','elements':[]}]},ch])
    v('étape sans élément : inchangée', 'sur 2' in titre(pg))
    b.close()
print(ok,'OK',ko,'échec')
