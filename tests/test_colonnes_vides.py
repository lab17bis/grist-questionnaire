"""Colonnes « vides » (isFormula sans formule, ce que Grist crée à l'ajout d'une colonne) : l'éditeur les traite comme des
colonnes de données (proposées comme questions, reprises dans le formulaire) ; une vraie formule reste écartée.
Serveur à la racine, puis : PORT=… python3 tests/test_colonnes_vides.py"""
import os, re
from playwright.sync_api import sync_playwright
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'editeur.js'), encoding='utf-8').read()
ok = ko = 0
def v(n, c):
    global ok, ko; print(('OK   ' if c else 'ÉCHEC ') + n); ok += bool(c); ko += (not c)
m = re.search(r'function estFormule\(c\) \{[^\n]*\}', src)
v('fonction estFormule présente', bool(m))
v('plus aucun test brut « !c.isFormula »', not re.search(r'(?<!!)!c\.isFormula', src))
v('nouvelles colonnes créées en colonnes de données', src.count('isFormula: false') >= 4)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox']); pg = b.new_page()
    r = pg.evaluate('(code) => { const f = new Function(code + "; return estFormule;")(); return [f({isFormula:true,formula:""}), f({isFormula:true,formula:"  "}), f({isFormula:true,formula:"$A+1"}), f({isFormula:false,formula:""}), f({isFormula:false,formula:"$A"})]; }', m.group(0))
    v('colonne vide : pas une formule', r[0] is False and r[1] is False)
    v('vraie formule : écartée', r[2] is True)
    v('colonne de données : pas une formule', r[3] is False and r[4] is False)
    b.close()
print(ok, 'OK', ko, 'échec(s)'); raise SystemExit(ko)
