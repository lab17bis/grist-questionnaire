"""Vérifie que chaque script écrit dans une page est autorisé par l'empreinte de sa politique de sécurité (CSP).
Une page modifiée sans recalculer l'empreinte reste blanche (« Chargement du questionnaire… ») dans le navigateur."""
import base64, glob, hashlib, os, re, sys

racine = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
erreurs = 0
for f in sorted(glob.glob(os.path.join(racine, "*.html")) + glob.glob(os.path.join(racine, "v1", "*.html"))):
    s = open(f, encoding="utf-8").read()
    m = re.search(r"script-src[^;]*", s)
    if not m or "sha256" not in m.group(0):
        continue
    autorisees = set(re.findall(r"sha256-([A-Za-z0-9+/=]+)", m.group(0)))
    for script in re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", s, re.S):
        h = base64.b64encode(hashlib.sha256(script.encode("utf-8")).digest()).decode()
        if h not in autorisees:
            print("ÉCHEC", os.path.relpath(f, racine), "empreinte attendue : sha256-" + h)
            erreurs += 1
print("OK" if not erreurs else "%d script(s) bloqué(s)" % erreurs)
sys.exit(1 if erreurs else 0)
