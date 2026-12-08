"""Avertissement quand la configuration du questionnaire est illisible. Serveur à la racine, puis : PORT=… python3 tests/test_config_illisible.py"""
import os, json
from playwright.sync_api import sync_playwright
ok=ko=0
def v(n,c):
    global ok,ko; print(('OK   ' if c else 'ÉCHEC ')+n); ok+=bool(c); ko+=(not c)
def form(desc):
    return {'formTitle':'F','formTableId':'T','formFieldsById':{
      '1':{'colId':'Q','type':'Text','options':{},'formLabel':'Question','description':'','formRequired':False},
      '2':{'colId':'Config_questionnaire','type':'Text','options':{},'description':desc}}}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox'])
    for nom,desc,att in [('JSON cassé','{"etapes":[{"id":',True),('JSON sans étapes','{"titre":"x"}',True),('description vide','',False),
                         ('config valide',json.dumps({'titre':'ok','etapes':[{'id':'e1','titre':'','elements':[{'id':'q','genre':'question','colonne':'Q','type':'Text','libelle':'Q'}]}]}),False)]:
        pg=b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.route('**/o/x/api/s/KEY/forms/1',lambda r,rq=None,d=desc: r.fulfill(status=200,content_type='application/json',body=json.dumps(form(d))))
        pg.goto(f'http://localhost:{os.environ.get("PORT",8790)}/formulaire.html?grist=http://localhost:{os.environ.get("PORT",8790)}/o/x/forms/KEY/1')
        pg.wait_for_timeout(800)
        a=pg.locator('.fr-alert--warning').count()>0
        v(f'{nom} : avertissement {"affiché" if att else "absent"}', a==att)
        v(f'{nom} : formulaire quand même affiché', pg.locator('form').count()>0 and not errs)
        pg.close()
print(ok,'OK',ko,'échec'); raise SystemExit(ko)
