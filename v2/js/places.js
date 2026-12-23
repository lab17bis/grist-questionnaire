/*
 * Places limitées par choix (inscription à un créneau, un atelier…), dans l'ordre d'arrivée.
 *
 * Grist compte et classe, le navigateur affiche :
 *  - table « Places » : une ligne par choix (table des réponses, colonne, choix, nombre de places) ; Inscrits, Limite et Etat sont calculés ;
 *  - table des réponses : « Inscription » (Confirmée ou En attente) est calculée pour chaque réponse, « Places_dispo » relie le formulaire à la table Places.
 *
 * Le formulaire publié donne aux visiteurs le libellé des lignes liées, sans ouvrir le document : ce libellé (colonne Etat) ne contient
 * que trois nombres (places restantes, personnes en attente, dernier numéro de réponse confirmé). Ni nom, ni intitulé.
 */
(function (global) {
  "use strict";
  var M = global.QuestionnaireMoteur;
  var TABLE = "Places", COL_LIEN = "Places_dispo", COL_STATUT = "Inscription";
  var STATUTS = ["Confirmée", "En attente"];

  var COLONNES = [
    { id: "Table_reponses", type: "Text", label: "Table des réponses" },
    { id: "Colonne", type: "Text", label: "Colonne" },
    { id: "Choix", type: "Text", label: "Choix" },
    { id: "Places", type: "Int", label: "Nombre de places" },
    { id: "Inscrits", type: "Int", label: "Inscrits", isFormula: true, formula: "t = globals().get($Table_reponses)\nreturn len(t.lookupRecords(**{$Colonne: $Choix})) if t and $Choix else 0" },
    { id: "Limite", type: "Int", label: "Dernière réponse confirmée (n°)", isFormula: true, formula: "t = globals().get($Table_reponses)\nif not t or $Places is None or not $Choix:\n  return 0\nids = sorted(r.id for r in t.lookupRecords(**{$Colonne: $Choix}))\nreturn ids[$Places - 1] if 0 < $Places <= len(ids) else 0" },
    { id: "Etat", type: "Text", label: "État affiché (nombres seulement)", isFormula: true, formula: "if $Places is None:\n  return \"\"\nreturn \"{} {} {}\".format(max(0, $Places - $Inscrits), max(0, $Inscrits - $Places), $Limite)" }
  ];

  // Questions dont les choix ont un nombre de places : un seul choix possible, liste qui ne dépend pas d'une autre question.
  function limitees(config) {
    return M.elementsOrdonnes(config || {}).map(function (o) { return o.element; }).filter(function (el) {
      return el.genre === "question" && el.placesActif && !el.liee && M.famille((el.aCreer && el.aCreer.type) || el.type) === "choix";
    });
  }
  function nombre(v) { return v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Math.max(0, Math.round(Number(v))); }
  function analyser(texte) {
    var m = /^(\d+) (\d+) (\d+)$/.exec(String(texte || "").trim());
    return m ? { restantes: +m[1], attente: +m[2], limite: +m[3] } : null;
  }

  // { id de question: { choix: { restantes, attente, limite } } } à partir des lignes liées [[numéro, "4 0 0"], …].
  function lire(config, lignes) {
    var par = {}, res = {};
    (lignes || []).forEach(function (l) { par[l[0]] = analyser(l[1]); });
    limitees(config).forEach(function (el) {
      var r = res[el.id] = {};
      Object.keys(el.placesLignes || {}).forEach(function (c) { var p = par[el.placesLignes[c]]; if (p) { r[c] = p; } });
    });
    return res;
  }
  // Aperçu de l'éditeur : les nombres saisis ; les inscriptions déjà reçues sont ajoutées quand elles sont connues.
  function simuler(config, connus) {
    var res = {};
    limitees(config).forEach(function (el) {
      var r = res[el.id] = {};
      Object.keys(el.places || {}).forEach(function (c) {
        var n = nombre(el.places[c]), i = connus && connus[el.colonne] && connus[el.colonne][c] ? connus[el.colonne][c].inscrits : 0;
        if (n !== null) { r[c] = { restantes: Math.max(0, n - i), attente: Math.max(0, i - n), limite: 0 }; }
      });
    });
    return res;
  }

  function ferme(el, p) { return !!p && !p.restantes && el.quandComplet === "ferme"; }
  function etiquette(el, p) {
    if (!p) { return null; }
    if (!p.restantes) {
      if (ferme(el, p)) { return { type: "", texte: "Complet" }; }
      return { type: "info", texte: "Complet : liste d'attente" + (p.attente ? " (" + p.attente + (p.attente > 1 ? " personnes)" : " personne)") : "") };
    }
    if (p.restantes === 1) { return { type: "warning", texte: "Plus que 1 place" }; }
    return { type: "success", texte: p.restantes + " places restantes" };
  }
  function phrase(el) {
    return "Les places sont attribuées dans l'ordre d'arrivée. " + (el.quandComplet === "ferme" ?
      "Si le choix s'est rempli pendant votre saisie, votre réponse est mise en attente et la page de confirmation vous le dit." :
      "Si le choix est complet, votre réponse passe en liste d'attente et la page de confirmation vous le dit.");
  }

  // Après l'envoi : la réponse n° id a-t-elle une place ? true, false, ou null si on ne peut pas le savoir.
  function confirmee(p, id) {
    if (!p) { return null; }
    if (!p.attente) { return true; }
    return id === null || id === undefined ? null : id <= p.limite;
  }

  /* ---------- Côté éditeur ---------- */

  function enLignes(t) { return (t.id || []).map(function (id, i) { var l = { id: id }; Object.keys(t).forEach(function (k) { if (k !== "id") { l[k] = t[k][i]; } }); return l; }); }
  function meta(docApi) {
    return Promise.all([docApi.fetchTable("_grist_Tables"), docApi.fetchTable("_grist_Tables_column")]).then(function (r) {
      var t = enLignes(r[0]).filter(function (x) { return x.tableId === TABLE; })[0], c = enLignes(r[1]), cols = {};
      if (t) { c.forEach(function (x) { if (x.parentId === t.id) { cols[x.colId] = x; } }); }
      return { table: t || null, cols: cols };
    });
  }
  function aNous(m) { return !!m.table && !!m.cols.Table_reponses && !!m.cols.Etat; }

  // Lignes de la table Places pour cette table de réponses : { colonne: { choix: { id, places, inscrits } } }. Vide si la table n'existe pas.
  function charger(docApi, tableId) {
    return meta(docApi).then(function (m) {
      if (!aNous(m)) { return {}; }
      return docApi.fetchTable(TABLE).then(function (t) {
        var res = {};
        enLignes(t).forEach(function (l) {
          if (l.Table_reponses !== tableId) { return; }
          (res[l.Colonne] = res[l.Colonne] || {})[l.Choix] = { id: l.id, places: nombre(l.Places), inscrits: nombre(l.Inscrits) || 0 };
        });
        return res;
      });
    });
  }
  // La table Places fait foi : un nombre changé dans Grist se retrouve dans l'éditeur.
  function reprendre(config, connus) {
    limitees(config).forEach(function (el) {
      var c = connus[el.colonne]; if (!c) { return; }
      el.places = el.places || {};
      Object.keys(c).forEach(function (x) { if (c[x].places !== null) { el.places[x] = c[x].places; } });
    });
  }

  function formuleStatut(tableId, cols) {
    return "attente = False\nconcerne = False\nfor colonne, choix in (" + cols.map(function (c) { return "(\"" + c + "\", $" + c + "),"; }).join(" ") + "):\n" +
      "  p = " + TABLE + ".lookupOne(Table_reponses=\"" + tableId + "\", Colonne=colonne, Choix=choix) if choix else None\n" +
      "  if p and p.Places is not None:\n    concerne = True\n    if p.Inscrits > p.Places and $id > p.Limite:\n      attente = True\n" +
      "return (\"En attente\" if attente else \"Confirmée\") if concerne else \"\"";
  }

  // Crée ou met à jour la table Places, ses lignes, et les deux colonnes de la table des réponses. Écrit el.placesLignes (choix : numéro de ligne).
  async function installer(docApi, tableId, config, colonnesReponses) {
    var els = limitees(config).filter(function (el) { return el.colonne; });
    var m = await meta(docApi);
    if (!els.length && !aNous(m)) { return false; }
    if (m.table && !aNous(m)) { throw new Error("ce document a déjà une table « " + TABLE + " » faite autrement. Renommez-la dans Grist, puis enregistrez de nouveau."); }
    if (!m.table) {
      await docApi.applyUserActions([["AddTable", TABLE, COLONNES.map(function (c) { return Object.assign({ isFormula: false, formula: "" }, c); })]]);
      m = await meta(docApi);
    }
    var connus = await charger(docApi, tableId), actes = [], ajouts = 0, garde = {};
    els.forEach(function (el) {
      var choix = (el.choix || []).filter(function (c) { return !(el.autre && c === (el.libelleAutre || M.LIBELLE_AUTRE)); });
      garde[el.colonne] = {};
      choix.forEach(function (c) {
        var n = nombre((el.places || {})[c]), l = (connus[el.colonne] || {})[c];
        if (n === null) { return; }
        garde[el.colonne][c] = true;
        if (!l) { ajouts++; actes.push(["AddRecord", TABLE, null, { Table_reponses: tableId, Colonne: el.colonne, Choix: c, Places: n }]); }
        else if (l.places !== n) { actes.push(["UpdateRecord", TABLE, l.id, { Places: n }]); }
      });
    });
    Object.keys(connus).forEach(function (col) {
      Object.keys(connus[col]).forEach(function (c) { if (!(garde[col] && garde[col][c])) { actes.push(["RemoveRecord", TABLE, connus[col][c].id]); } });
    });
    if (actes.length) { await docApi.applyUserActions(actes); }
    if (ajouts) { connus = await charger(docApi, tableId); }
    els.forEach(function (el) {
      el.placesLignes = {};
      Object.keys(garde[el.colonne]).forEach(function (c) { var l = (connus[el.colonne] || {})[c]; if (l) { el.placesLignes[c] = l.id; } });
    });
    if (!els.length) { return false; }
    var a = function (id) { return colonnesReponses.filter(function (c) { return c.colId === id; })[0]; };
    var f = formuleStatut(tableId, els.map(function (el) { return el.colonne; })), st = a(COL_STATUT);
    var styles = { choices: STATUTS, choiceOptions: { "Confirmée": { fillColor: "#B8FEC9", textColor: "#18753C" }, "En attente": { fillColor: "#FFE9E6", textColor: "#B34000" } } };
    if (!st) { await docApi.applyUserActions([["AddColumn", tableId, COL_STATUT, { type: "Choice", label: "Inscription", isFormula: true, formula: f, widgetOptions: JSON.stringify(styles) }]]); }
    else if (st.isFormula && st.formula !== f) { await docApi.applyUserActions([["ModifyColumn", tableId, COL_STATUT, { formula: f }]]); }
    else if (!st.isFormula) { throw new Error("la table des réponses a déjà une colonne « " + COL_STATUT + " » remplie à la main. Renommez-la dans Grist, puis enregistrez de nouveau."); }
    if (!a(COL_LIEN)) {
      var r = await docApi.applyUserActions([["AddColumn", tableId, COL_LIEN, { type: "Ref:" + TABLE, label: "Places (technique, ne pas remplir)", isFormula: false }]]);
      var ref = r.retValues[0].colRef;
      await docApi.applyUserActions([["ModifyColumn", tableId, COL_LIEN, { visibleCol: m.cols.Etat.id }], ["SetDisplayFormula", tableId, null, ref, "$" + COL_LIEN + ".Etat"]]);
    }
    return true;
  }

  global.PlacesLab = { TABLE: TABLE, COL_LIEN: COL_LIEN, COL_STATUT: COL_STATUT, limitees: limitees, nombre: nombre, lire: lire, simuler: simuler, ferme: ferme, etiquette: etiquette, phrase: phrase,
    confirmee: confirmee, charger: charger, reprendre: reprendre, installer: installer };
})(typeof window !== "undefined" ? window : globalThis);
