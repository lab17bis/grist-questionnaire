"""Indice « étapes masquées » à la dernière étape visible. Serveur à la racine, puis : PORT=… python3 tests/test_indice_etapes.py"""
import os
from playwright.sync_api import sync_playwright
ok=ko=0
def v(n,c):
    global ok,ko; print(('OK   ' if c else 'ÉCHEC ')+n); ok+=bool(c); ko+=(not c)
def cfg(indice=None):
    c={'titre':'T','etapes':[
      {'id':'e1','titre':'A','elements':[{'id':'q1','genre':'question','colonne':'Q1','type':'Text','libelle':'Q1'}]},
      {'id':'e2','titre':'B','elements':[{'id':'q2','genre':'question','colonne':'Q2','type':'Text','libelle':'Q2'}]},
      {'id':'e3','titre':'C','condition':{'mode':'toutes','regles':[{'element':'q1','operateur':'egal','valeur':'go'}]},'elements':[{'id':'q3','genre':'question','colonne':'Q3','type':'Text','libelle':'Q3'}]}]}
    if indice is not None: c['envoi']={'indiceEtapes':indice}
    return c
ch={'Q1':{'type':'Text'},'Q2':{'type':'Text'},'Q3':{'type':'Text'}}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox']); pg=b.new_page()
    pg.goto(f'http://localhost:{os.environ.get("PORT",8790)}/tests/rendu.html')
    pg.add_style_tag(content='.fr-hint-text{display:block}')  # comme le DSFR, qui annule l'attribut hidden
    for indice,att in [(None,True),(False,False)]:
        pg.evaluate('([c,h])=>monterTest(c,h)',[cfg(indice),ch])
        vis=lambda: pg.locator('.qd-indice-etapes').is_visible()
        v(f'étape 1 : pas d\'indice (indice={indice})', not vis())
        pg.get_by_role('button',name='Suivant').click()
        v(f'étape 2 masquée après : indice {"visible" if att else "absent"} (indice={indice})', vis()==att)
        pg.get_by_role('button',name='Précédent').click()
        pg.get_by_label('Q1').fill('go'); pg.get_by_role('button',name='Suivant').click(); pg.get_by_role('button',name='Suivant').click()
        v('3 étapes visibles : dernière, plus d\'indice', not vis())
    # config sans étape masquée : jamais d'indice
    c=cfg(); c['etapes'][2].pop('condition')
    pg.evaluate('([c,h])=>monterTest(c,h)',[c,ch]); pg.get_by_role('button',name='Suivant').click()
    v('aucune étape masquée : pas d\'indice', not pg.locator('.qd-indice-etapes').is_visible())
    b.close()
print(ok,'OK',ko,'échec'); raise SystemExit(ko)
