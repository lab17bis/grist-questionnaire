/*
 * Éditeur de questionnaire DSFR : widget personnalisé Grist (accès complet au document).
 *
 * La configuration (étapes, questions, textes, logique conditionnelle) est enregistrée
 * en JSON dans la description de la colonne technique « Config_questionnaire » de la table.
 * La page publique la lit à travers le lien de partage du formulaire Grist publié.
 */
(function () {
  "use strict";

  var M = window.QuestionnaireMoteur;
  var R = window.QuestionnaireRendu;
  var esc = R.echapper;

  var E = {
    ouverts: {},
    tableId: null,
    tableRef: null,
    colonnes: [],          // colonnes de la table (hors colonnes techniques)
    colConfig: null,       // colonne Config_questionnaire si elle existe
    config: null,
    selection: null,       // { type: "etape" | "element", id }
    modifie: false,
    vue: "questions",
    choixModifies: {},     // colId -> nouvelle liste de choix
    refValues: {}          // colId -> [[id, libellé]]
  };

  // Barre commune de l'éditeur (commun/barre.js) : Réglages, En-tête et pied, Aperçu, Publication.
  var BL = window.BarreLab, PAGE_USAGE = false;
  var BARRE = BL ? BL.creer(document.body, {
    nom: "Widget questionnaire", idEtat: "etat", idEnregistrer: "enregistrer", actif: E.vue,
    onglets: [{ id: "reglages", libelle: "Réglages", sous: [{ id: "questions", libelle: "Questions" }, { id: "textes", libelle: "Textes" }, { id: "json", libelle: "Export et import" }] },
      { id: "page", libelle: "En-tête et pied" }, { id: "apercu", libelle: "Aperçu" }, { id: "publication", libelle: "Publication" }].concat(window.VisitesLab ? [{ id: "statistiques", libelle: "Statistiques" }] : []),
    surChoix: function (i) { E.vue = i; afficher(); }
  }) : null;
  function blocMode() { /* pas de page d'usage ici : la page des personnes est le formulaire public */ }

  var TYPES_NOUVELLE_QUESTION = [
    ["Text|court", "Texte court"],
    ["Text|long", "Texte long"],
    ["Text|courriel", "Adresse électronique"],
    ["Text|telephone", "Numéro de téléphone"],
    ["Text|lien", "Adresse web (lien)"],
    ["Text|format", "Texte formaté (code, référence, regex)"],
    ["Text|adresse", "Adresse postale (recherche, remplit commune, département…)"],
    ["Text|etablissement", "Établissement scolaire (annuaire, remplit commune, UAI…)"],
    ["Text|commune", "Commune (recherche, remplit département, région, EPCI…)"],
    ["Text|epci", "EPCI (intercommunalité)"],
    ["Text|pays", "Pays"],
    ["Text|heure", "Heure"],
    ["Numeric|nombre", "Nombre"],
    ["Int|nombre", "Nombre entier"],
    ["Int|echelle", "Note sur une échelle"],
    ["Date|date", "Date"],
    ["DateTime|datetime", "Date et heure"],
    ["Choice|radio", "Choix unique"],
    ["Choice|civilite", "Civilité (Madame / Monsieur)"],
    ["ChoiceList|cases", "Choix multiples"],
    ["ChoiceList|classement", "Classement par ordre"],
    ["Bool|ouinon", "Oui / Non"],
    ["Bool|case", "Case à cocher (accord)"]
  ];

  // Grist refuse les fichiers déposés par une personne anonyme : ces colonnes ne sont pas proposées.
  function estFichier(c) { return M.famille(c.type) === "fichier"; }

  var NOMS_FAMILLES = {
    texte: "Texte", nombre: "Nombre", date: "Date", choix: "Choix unique",
    choix_multiple: "Choix multiples", booleen: "Oui / Non", ref: "Référence",
    ref_multiple: "Références", fichier: "Fichiers"
  };

  var NOMS_MEDIAS = { image: "Image", audio: "Audio", video: "Vidéo", pdf: "Document PDF" };

  var TYPES_MEDIA = [
    ["image", "Image"],
    ["audio", "Son (lecteur audio)"],
    ["video", "Vidéo (lecteur vidéo)"],
    ["pdf", "Document PDF"]
  ];

  var STYLES_TEXTE = [
    ["paragraphe", "Paragraphe"],
    ["intertitre", "Titre de section"],
    ["encadre", "Explication (encadré à liseré bleu)"],
    ["information", "Information (alerte bleue)"]
  ];

  /* ---------- Utilitaires ---------- */

  function $(sel, racine) { return (racine || document).querySelector(sel); }

  // Colonne calculée par une vraie formule. Une colonne vide (isFormula sans formule) est une colonne de données
  // qui attend sa première valeur : c'est ce que Grist crée quand on ajoute une colonne sans formule.
  function estFormule(c) { return !!c.isFormula && String(c.formula || "").trim() !== ""; }

  function colonnesEnLignes(t) {
    var lignes = [];
    var cles = Object.keys(t);
    (t.id || []).forEach(function (_, i) {
      var l = {};
      cles.forEach(function (k) { l[k] = t[k][i]; });
      lignes.push(l);
    });
    return lignes;
  }

  function json(s, defaut) {
    try { return s ? JSON.parse(s) : defaut; } catch (e) { return defaut; }
  }

  function message(type, texte) {
    var zone = $("#message");
    if (!texte) { zone.innerHTML = ""; return; }
    zone.innerHTML = "<div class=\"fr-alert fr-alert--" + type + " fr-alert--sm\"><p>" + esc(texte) + "</p></div>";
    if (type === "success") {
      setTimeout(function () { if (zone.textContent.indexOf(texte) >= 0) { zone.innerHTML = ""; } }, 4000);
    }
  }

  function marquerModifie(v) {
    E.modifie = v !== false;
    var etat = $("#etat");
    if (E.modifie) {
      etat.className = "fr-badge fr-badge--sm fr-badge--warning";
      etat.textContent = "Non enregistré";
    } else {
      etat.className = "fr-badge fr-badge--sm fr-badge--success";
      etat.textContent = "Enregistré";
    }
  }

  function colonne(colId) {
    return E.colonnes.find(function (c) { return c.colId === colId; }) || null;
  }

  function typeElement(el) {
    var c = el.colonne && colonne(el.colonne);
    return c ? c.type : (el.type || "Text");
  }

  function choixElement(el) {
    if (el.colonne && E.choixModifies[el.colonne]) { return E.choixModifies[el.colonne]; }
    var c = el.colonne && colonne(el.colonne);
    if (c) { return json(c.widgetOptions, {}).choices || []; }
    return el.choix || [];
  }

  function libelleElement(el) {
    if (el.genre === "texte") {
      var t = el.titre || el.texte || "";
      return t.length > 60 ? t.slice(0, 60) + "…" : (t || "Bloc de texte vide");
    }
    if (el.genre === "media") {
      var m = el.titre || el.adresse || "";
      return "Média : " + (m.length > 50 ? m.slice(0, 50) + "…" : (m || "adresse à renseigner"));
    }
    if (el.genre === "matrice") { return el.libelle || "Tableau sans titre"; }
    if (el.genre === "repetable") { return el.libelle || "Bloc répétable sans titre"; }
    return el.libelle || el.colonne || "Question sans libellé";
  }

  function toutesQuestions() {
    return M.elementsOrdonnes(E.config).filter(function (o) { return o.element.genre === "question"; });
  }

  // Questions placées avant l'élément (ou avant l'étape) : seules cibles possibles d'une règle.
  function questionsAvant(selection) {
    var liste = [];
    var etapes = E.config.etapes;
    for (var i = 0; i < etapes.length; i++) {
      if (selection.type === "etape" && etapes[i].id === selection.id) { return liste; }
      var els = etapes[i].elements || [];
      for (var j = 0; j < els.length; j++) {
        if (selection.type === "element" && els[j].id === selection.id) { return liste; }
        if (els[j].genre === "question") { liste.push(els[j]); }
        // Chaque ligne d'un tableau de choix peut déclencher une condition (case cochée).
        if (els[j].genre === "matrice") { M.cellulesMatrice(els[j]).forEach(function (c) { liste.push(c); }); }
      }
    }
    return liste;
  }

  function trouverEtape(id) { return E.config.etapes.find(function (e) { return e.id === id; }); }

  function etapeDeLElement(id) {
    return E.config.etapes.find(function (e) {
      return (e.elements || []).some(function (el) { return el.id === id; });
    });
  }

  function objetChoisi() {
    if (!E.selection) { return null; }
    if (E.selection.type === "etape") { return trouverEtape(E.selection.id); }
    return M.trouverElement(E.config, E.selection.id);
  }

  function colonnesUtiliseesDe(config) {
    var u = {};
    M.elementsOrdonnes(config).forEach(function (o) {
      var el = o.element;
      if (el.genre === "question") {
        if (el.colonne) { u[el.colonne] = true; }
        if (el.colonneAutre) { u[el.colonneAutre] = true; }
        Object.keys(el.remplit || {}).forEach(function (k) { if (el.remplit[k]) { u[el.remplit[k]] = true; } });
      }
      if (el.genre === "matrice") {
        (el.lignes || []).forEach(function (l) { if (l.colonne) { u[l.colonne] = true; } });
      }
      if (el.genre === "repetable") {
        Object.keys(el.colonnes || {}).forEach(function (k) { (el.colonnes[k] || []).forEach(function (c) { if (c) { u[c] = true; } }); });
      }
    });
    if (config.score && config.score.colonne) { u[config.score.colonne] = true; }
    if (window.PlacesLab.limitees(config).length) { u[window.PlacesLab.COL_LIEN] = true; }
    return u;
  }
  function colonnesUtilisees() { return colonnesUtiliseesDe(E.config); }

  // Après un import : les questions dont la colonne n'existe pas dans la table sont marquées « à créer »
  // (comme une question ajoutée à la main) ; les colonnes de précision et de lignes de tableau absentes
  // sont recréées à l'enregistrement. Renvoie les noms des colonnes qui seront créées.
  function marquerColonnesManquantes(config) {
    var noms = [];
    M.elementsOrdonnes(config).forEach(function (o) {
      var el = o.element;
      if (el.genre === "question") {
        if (el.colonne && !colonne(el.colonne)) {
          el.colonneVoulue = el.colonne;
          noms.push(el.colonne);
          el.colonne = null;
          el.aCreer = { type: el.type || "Text" };
        }
        if (el.colonneAutre && !colonne(el.colonneAutre)) { noms.push(el.colonneAutre); delete el.colonneAutre; }
        Object.keys(el.remplit || {}).forEach(function (k) {
          if (el.remplit[k] && !colonne(el.remplit[k])) { noms.push(el.remplit[k]); el.remplit[k] = null; }
        });
      } else if (el.genre === "matrice") {
        (el.lignes || []).forEach(function (l) {
          if (l.colonne && !colonne(l.colonne)) { noms.push(l.colonne); delete l.colonne; }
        });
      } else if (el.genre === "repetable") {
        Object.keys(el.colonnes || {}).forEach(function (k) {
          el.colonnes[k] = (el.colonnes[k] || []).map(function (c) {
            if (c && !colonne(c)) { noms.push(c); return null; }
            return c;
          });
        });
      }
    });
    return noms;
  }

  // Questions qui pointent vers une colonne absente de la table (et qui ne seront pas créées).
  function questionsSansColonne() {
    return toutesQuestions().map(function (o) { return o.element; }).filter(function (el) {
      return !el.aCreer && el.colonne && !colonne(el.colonne);
    }).map(function (el) { return el.libelle || el.colonne; });
  }

  // Colonnes ajoutées par le questionnaire lui-même (précision « Autre », lignes de tableau).
  function colonnesCompagnes() {
    var u = {};
    M.elementsOrdonnes(E.config).forEach(function (o) {
      var el = o.element;
      if (el.genre === "question" && el.colonneAutre) { u[el.colonneAutre] = true; }
      if (el.placesActif) { u[window.PlacesLab.COL_LIEN] = true; }
      if (el.genre === "question") { Object.keys(el.remplit || {}).forEach(function (k) { if (el.remplit[k]) { u[el.remplit[k]] = true; } }); }
      if (el.genre === "matrice") { (el.lignes || []).forEach(function (l) { if (l.colonne) { u[l.colonne] = true; } }); }
      if (el.genre === "repetable") {
        Object.keys(el.colonnes || {}).forEach(function (k) { (el.colonnes[k] || []).forEach(function (c) { if (c) { u[c] = true; } }); });
      }
    });
    return u;
  }

  function choixAffiches(el) {
    var lib = el.libelleAutre || M.LIBELLE_AUTRE;
    return choixElement(el).filter(function (c) { return !(el.autre && c === lib); });
  }

  function resumeCondition(cond) {
    if (!cond || !cond.regles || !cond.regles.length) { return ""; }
    var morceaux = cond.regles.map(function (r) {
      var q = M.trouverElement(E.config, r.element);
      var nom = q ? "« " + (q.libelle || q.colonne) + " »" : "(question supprimée)";
      var op = M.OPERATEURS[r.operateur] || r.operateur;
      var val = "";
      if (M.OPERATEURS_SANS_VALEUR.indexOf(r.operateur) < 0) {
        var v = Array.isArray(r.valeur) ? r.valeur.join(" ou ") : (r.valeur || "…");
        val = " « " + v + " »";
      }
      return nom + " " + op + val;
    });
    return morceaux.join(cond.mode === "une" ? " OU " : " ET ");
  }

  function sanitizerColId(libelle) {
    var s = String(libelle || "Question").normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
    if (!/^[A-Za-z]/.test(s)) { s = "Q_" + s; }
    return s.slice(0, 40) || "Question";
  }

  /* ---------- Chargement ---------- */

  function configParDefaut() {
    var elements = E.colonnes.filter(function (c) { return !estFormule(c) && !estFichier(c); }).map(function (c) {
      return {
        id: M.nouvelId("q"), genre: "question", colonne: c.colId,
        libelle: c.label || c.colId, aide: c.description || "", obligatoire: false,
        type: c.type, choix: json(c.widgetOptions, {}).choices || undefined
      };
    });
    return {
      version: M.VERSION,
      titre: E.tableId,
      introduction: "",
      page: { marque: "République\nfrançaise", titre: "", sousTitre: "", boutons: [], pied: { accessibilite: "non conforme" } },
      envoi: {
        bouton: "Envoyer",
        titreConfirmation: "Votre réponse a bien été envoyée",
        messageConfirmation: "Merci pour votre participation.",
        autreReponse: false
      },
      mentionObligatoire: "asterisque",
      mentionsDonnees: "",
      etapes: [{ id: M.nouvelId("e"), titre: "", description: "", condition: null, elements: elements }]
    };
  }

  // Colonnes techniques du suivi des dépôts : remplies par Grist, jamais proposées comme questions.
  var COLONNES_DEPOT = { numero: "Depot_numero", recu: "Recu_le", periode: "Dans_periode" };
  // De même pour les places limitées (js/places.js).
  function colonneDepot(colId) { return colId === window.PlacesLab.COL_LIEN || colId === window.PlacesLab.COL_STATUT || colId === COLONNES_DEPOT.numero || colId === COLONNES_DEPOT.recu || colId === COLONNES_DEPOT.periode; }

  // Date saisie (datetime-local, lue comme heure de Paris) en secondes depuis 1970.
  function epochParis(texte) {
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(texte || "");
    if (!m) { return null; }
    var u = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    function decalage(t) {
      var p = {};
      new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
        .formatToParts(new Date(t)).forEach(function (x) { p[x.type] = +x.value; });
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t;
    }
    var t1 = u - decalage(u);
    return Math.round((u - decalage(t1)) / 1000);
  }

  async function chargerMeta() {
    var tables = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Tables"));
    var table = tables.find(function (t) { return t.tableId === E.tableId; });
    E.tableRef = table ? table.id : null;
    var cols = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Tables_column"))
      .filter(function (c) { return c.parentId === E.tableRef; });
    E.colConfig = cols.find(function (c) { return c.colId === M.NOM_COLONNE_CONFIG; }) || null;
    E.colonnes = cols.filter(function (c) {
      return c.colId !== M.NOM_COLONNE_CONFIG && c.colId !== "manualSort" &&
        c.colId.indexOf("gristHelper_") !== 0 && !colonneDepot(c.colId);
    });
    E.toutesColonnes = cols;
  }

  async function demarrer(tableId) {
    if (!tableId || tableId === E.tableId) { return; }
    E.tableId = tableId;
    await chargerMeta();
    var enregistree = E.colConfig && json(E.colConfig.description, null);
    E.config = enregistree && enregistree.etapes ? enregistree : configParDefaut();
    E.selection = null;
    E.choixModifies = {};
    await chargerPlaces();
    marquerModifie(!enregistree);
    if (!enregistree) {
      message("info", "Aucune configuration enregistrée : un questionnaire a été préparé à partir des colonnes de la table « " +
        tableId + " ». Ajustez-le puis enregistrez.");
      proposerExemple();
    }
    afficher();
  }

  // Places limitées : nombres et inscriptions connus de Grist (la table Places fait foi).
  async function chargerPlaces() {
    E.places = {};
    if (!window.PlacesLab.limitees(E.config).length) { return; }
    try { E.places = await window.PlacesLab.charger(grist.docApi, E.tableId); window.PlacesLab.reprendre(E.config, E.places); } catch (e) { E.places = {}; }
  }
  function placesPourRendu() { return window.PlacesLab.simuler(E.config, E.places); }

  /* ---------- Démarrage avec l'exemple ---------- */

  // Sur une table sans réglages, l'éditeur propose de partir d'un questionnaire d'exemple :
  // il crée les colonnes manquantes, charge l'exemple, et il ne reste qu'à enregistrer.
  function proposerExemple() {
    var z = $("#message");
    z.insertAdjacentHTML("beforeend", "<p class=\"fr-mt-1w\"><button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--secondary\" id=\"ed-exemple\">" +
      "Partir du questionnaire d'exemple (inscription à un atelier)</button></p>");
    $("#ed-exemple").addEventListener("click", function () { chargerExemple().catch(function (e) { message("error", "Chargement de l'exemple impossible : " + (e.message || e)); }); });
  }

  async function chargerExemple() {
    var ex = await fetch("exemples/inscription-atelier.json").then(function (r) { return r.json(); });
    var existantes = {};
    E.toutesColonnes.forEach(function (c) { existantes[c.colId] = true; });
    var actions = [], creeesExemple = [];
    ex.etapes.forEach(function (et) {
      et.elements.forEach(function (el) {
        if (el.genre !== "question" || !el.colonne || existantes[el.colonne]) { return; }
        var info = { type: el.type || "Text", label: el.libelle || el.colonne };
        if (el.choix && el.choix.length) { info.widgetOptions = JSON.stringify({ choices: el.choix }); }
        actions.push(["AddColumn", E.tableId, el.colonne, info]);
        creeesExemple.push(el.colonne);
        existantes[el.colonne] = true;
      });
    });
    if (actions.length) { await grist.docApi.applyUserActions(actions); }
    await chargerMeta();
    // Les places limitées de l'exemple servent à la démonstration : elles créeraient une table, à activer si on le souhaite.
    delete ex.placesExemple;
    ex.etapes.forEach(function (et) { et.elements.forEach(function (el) { delete el.placesActif; delete el.places; delete el.quandComplet; }); });
    E.config = ex;
    creeesExemple.forEach(noterColonneCreee);
    E.selection = null;
    E.choixModifies = {};
    marquerModifie(true);
    afficher();
    message("info", "Questionnaire d'exemple chargé et colonnes créées. Vérifiez-le, puis cliquez sur « Enregistrer ».");
  }

  /* ---------- Vue « Questions » ---------- */

  function htmlBoutonIcone(action, icone, titre, attrs) {
    return "<button type=\"button\" class=\"fr-btn fr-btn--tertiary-no-outline fr-btn--sm " + icone + "\" data-action=\"" +
      action + "\" title=\"" + esc(titre) + "\" " + (attrs || "") + ">" + esc(titre) + "</button>";
  }

  // Problèmes de logique (condition vers une question placée après, liste liée, etc.) : affichés dès qu'ils apparaissent.
  function alertesDe(id) { return (E.problemes && E.problemes.parElement && E.problemes.parElement[id]) || []; }
  function htmlAlertesElement(id) {
    var l = alertesDe(id);
    if (!l.length) { return ""; }
    return "<div class=\"fr-alert fr-alert--error fr-alert--sm ed-alerte\" role=\"alert\"><p>" + l.map(esc).join("</p><p>") + "</p></div>";
  }
  function htmlBandeauProblemes() {
    var p = E.problemes || [];
    if (!p.length) { return ""; }
    return "<div class=\"fr-alert fr-alert--warning ed-bandeau-problemes\" role=\"status\"><h3 class=\"fr-alert__title\">" + p.length + " point" + (p.length > 1 ? "s" : "") + " à corriger</h3><ul>" +
      p.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul></div>";
  }

  function htmlStructure() {
    var utilisees = colonnesUtilisees();
    var libres = E.colonnes.filter(function (c) { return !utilisees[c.colId] && !estFormule(c) && !estFichier(c); });
    var html = htmlBandeauProblemes();
    E.config.etapes.forEach(function (etape, i) {
      var choisie = E.selection && E.selection.type === "etape" && E.selection.id === etape.id;
      html += "<div class=\"ed-etape" + (choisie ? " est-choisi" : "") + "\" data-etape=\"" + etape.id + "\">";
      html += "<div class=\"ed-etape__entete\">" +
        "<button type=\"button\" class=\"ed-choisir\" data-action=\"choisir-etape\" data-id=\"" + etape.id + "\">" +
        "<span class=\"ed-etape__titre\">Étape " + (i + 1) + (etape.titre ? " · " + esc(etape.titre) : "") + "</span>" +
        (etape.condition && etape.condition.regles && etape.condition.regles.length ?
          " <span class=\"fr-badge fr-badge--sm fr-badge--purple-glycine\">Conditionnelle</span>" : "") +
        "</button>" +
        htmlBoutonIcone("monter-etape", "fr-icon-arrow-up-line", "Monter l'étape", "data-id=\"" + etape.id + "\"" + (i === 0 ? " disabled" : "")) +
        htmlBoutonIcone("descendre-etape", "fr-icon-arrow-down-line", "Descendre l'étape", "data-id=\"" + etape.id + "\"" + (i === E.config.etapes.length - 1 ? " disabled" : "")) +
        htmlBoutonIcone("supprimer-etape", "fr-icon-delete-line", "Supprimer l'étape", "data-id=\"" + etape.id + "\"") +
        "</div>";
      html += "<ol class=\"ed-liste\" data-etape=\"" + etape.id + "\">";
      if (!(etape.elements || []).length) {
        html += "<li class=\"ed-vide\">Étape vide : ajoutez une question ou un texte (ou glissez un élément ici).</li>";
      }
      (etape.elements || []).forEach(function (el) {
        var choisi = E.selection && E.selection.type === "element" && E.selection.id === el.id;
        var badges = "";
        if (el.genre === "question") {
          badges += "<span class=\"fr-badge fr-badge--sm\">" + esc(NOMS_FAMILLES[M.famille(typeElement(el))]) + "</span>";
          if (el.obligatoire) { badges += "<span class=\"fr-badge fr-badge--sm fr-badge--info\">Obligatoire</span>"; }
          if (el.aCreer) { badges += "<span class=\"fr-badge fr-badge--sm fr-badge--new\">Nouvelle colonne</span>"; }
        } else if (el.genre === "matrice") {
          badges += "<span class=\"fr-badge fr-badge--sm\">Tableau</span>";
          if (el.obligatoire) { badges += "<span class=\"fr-badge fr-badge--sm fr-badge--info\">Obligatoire</span>"; }
        } else if (el.genre === "repetable") {
          badges += "<span class=\"fr-badge fr-badge--sm\">Bloc répétable</span>";
        } else if (el.genre === "media") {
          badges += "<span class=\"fr-badge fr-badge--sm fr-badge--grey\">" + esc(NOMS_MEDIAS[el.type] || "Média") + "</span>";
        } else {
          badges += "<span class=\"fr-badge fr-badge--sm fr-badge--grey\">Texte</span>";
        }
        if (el.condition && el.condition.regles && el.condition.regles.length) {
          badges += "<span class=\"fr-badge fr-badge--sm fr-badge--purple-glycine\">Conditionnelle</span>";
        }
        html += "<li class=\"ed-item" + (choisi ? " est-choisi" : "") + "\" draggable=\"true\" data-id=\"" + el.id + "\">" +
          "<span class=\"ed-poignee\" aria-hidden=\"true\" title=\"Glisser pour déplacer\">⋮⋮</span>" +
          "<button type=\"button\" class=\"ed-choisir\" data-action=\"choisir-element\" data-id=\"" + el.id + "\">" +
          "<span class=\"ed-item__libelle\">" + esc(libelleElement(el)) + "</span>" +
          "<span class=\"ed-item__meta\">" + badges + "</span></button>" +
          htmlBoutonIcone("monter-element", "fr-icon-arrow-up-line", "Monter", "data-id=\"" + el.id + "\"") +
          htmlBoutonIcone("descendre-element", "fr-icon-arrow-down-line", "Descendre", "data-id=\"" + el.id + "\"") +
          htmlBoutonIcone("dupliquer-element", "fr-icon-add-line icone-dupliquer", "Dupliquer", "data-id=\"" + el.id + "\"") +
          htmlBoutonIcone("supprimer-element", "fr-icon-delete-line", "Retirer du questionnaire", "data-id=\"" + el.id + "\"") +
          htmlAlertesElement(el.id) + "</li>";
      });
      html += "</ol>";
      html += "<div class=\"ed-ajouts\">" +
        "<label class=\"fr-sr-only\" for=\"ajout-" + etape.id + "\">Insérer un nouveau champ dans l'étape " + (i + 1) + "</label>" +
        "<select class=\"fr-select\" id=\"ajout-" + etape.id + "\" data-action=\"ajouter-question\" data-etape=\"" + etape.id + "\">" +
        htmlOptionsAjout(libres) + "</select></div>";
      html += "</div>";
    });
    html += "<button type=\"button\" class=\"fr-btn fr-btn--secondary fr-icon-add-line fr-btn--icon-left\" data-action=\"ajouter-etape\">Ajouter une étape</button>";
    return html;
  }

  function champTexte(prop, libelle, valeur, opts) {
    opts = opts || {};
    var id = "p-" + prop.replace(/\./g, "-");
    var controle = opts.multiligne ?
      "<textarea class=\"fr-input\" id=\"" + id + "\" rows=\"" + (opts.lignes || 3) + "\" data-prop=\"" + prop + "\">" + esc(valeur) + "</textarea>" :
      "<input class=\"fr-input\" type=\"" + (opts.type || "text") + "\" id=\"" + id + "\" data-prop=\"" + prop + "\" value=\"" + esc(valeur) + "\">";
    return "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"" + id + "\">" + esc(libelle) +
      (opts.aide ? "<span class=\"fr-hint-text\">" + esc(opts.aide) + "</span>" : "") + "</label>" + controle + "</div>";
  }

  function champSelect(prop, libelle, valeur, choix, aide) {
    var id = "p-" + prop.replace(/\./g, "-");
    return "<div class=\"fr-select-group\"><label class=\"fr-label\" for=\"" + id + "\">" + esc(libelle) +
      (aide ? "<span class=\"fr-hint-text\">" + esc(aide) + "</span>" : "") + "</label>" +
      "<select class=\"fr-select\" id=\"" + id + "\" data-prop=\"" + prop + "\">" +
      choix.map(function (c) {
        return "<option value=\"" + esc(c[0]) + "\"" + (String(c[0]) === String(valeur) ? " selected" : "") + ">" + esc(c[1]) + "</option>";
      }).join("") + "</select></div>";
  }

  function champCase(prop, libelle, coche, aide) {
    var id = "p-" + prop.replace(/\./g, "-");
    return "<div class=\"fr-checkbox-group\"><input type=\"checkbox\" id=\"" + id + "\" data-prop=\"" + prop + "\"" +
      (coche ? " checked" : "") + "><label class=\"fr-label\" for=\"" + id + "\">" + esc(libelle) +
      (aide ? "<span class=\"fr-hint-text\">" + esc(aide) + "</span>" : "") + "</label></div>";
  }

  function htmlValeurRegle(regle, i, cible, pref) {
    pref = pref || "";
    if (!cible || M.OPERATEURS_SANS_VALEUR.indexOf(regle.operateur) >= 0) { return ""; }
    var fam = M.famille(typeElement(cible));
    if ((fam === "choix" || fam === "choix_multiple") && M.OPERATEURS_LISTE.indexOf(regle.operateur) >= 0) {
      var choisies = Array.isArray(regle.valeur) ? regle.valeur : (regle.valeur ? [regle.valeur] : []);
      var choix = choixElement(cible);
      if (!choix.length) { return "<p class=\"fr-text--sm\">Cette question n'a pas encore de choix.</p>"; }
      return "<fieldset class=\"fr-fieldset\"><legend class=\"fr-fieldset__legend fr-fieldset__legend--regular fr-text--sm\">Valeurs</legend>" +
        "<div class=\"ed-regle__valeurs\">" + choix.map(function (c, k) {
          var id = pref + "r" + i + "-v" + k;
          return "<div class=\"fr-checkbox-group fr-checkbox-group--sm\"><input type=\"checkbox\" id=\"" + id + "\" data-regle=\"" + i +
            "\" data-rprop=\"valeur-liste\" value=\"" + esc(c) + "\"" + (choisies.indexOf(c) >= 0 ? " checked" : "") +
            "><label class=\"fr-label\" for=\"" + id + "\">" + esc(c) + "</label></div>";
        }).join("") + "</div></fieldset>";
    }
    var type = fam === "nombre" ? "number" : (fam === "date" ? "date" : "text");
    var aide = M.OPERATEURS_LISTE.indexOf(regle.operateur) >= 0 ? "Plusieurs valeurs : séparez-les par un point-virgule." : "";
    var valeur = Array.isArray(regle.valeur) ? regle.valeur.join(" ; ") : (regle.valeur === undefined || regle.valeur === null ? "" : regle.valeur);
    return "<div class=\"fr-input-group\"><label class=\"fr-label fr-text--sm\" for=\"" + pref + "r" + i + "-valeur\">Valeur" +
      (aide ? "<span class=\"fr-hint-text\">" + aide + "</span>" : "") + "</label>" +
      "<input class=\"fr-input\" type=\"" + type + "\" id=\"" + pref + "r" + i + "-valeur\" data-regle=\"" + i + "\" data-rprop=\"valeur\" value=\"" + esc(valeur) + "\"></div>";
  }

  function htmlCondition(obj) {
    if (modeQuestions() === "construction") { return ""; }
    var avant = questionsAvant(E.selection);
    var cond = obj.condition;
    var actif = !!(cond && cond.regles);
    var html = "<h3 class=\"fr-h6 ed-section-titre\">Logique conditionnelle</h3>";
    if (!avant.length && !actif) {
      return html + "<p class=\"fr-text--sm\">Aucune question n'est placée avant : ajoutez une question plus haut pour créer une condition.</p>";
    }
    html += "<div class=\"fr-toggle\"><input type=\"checkbox\" class=\"fr-toggle__input\" id=\"cond-actif\" data-action=\"condition-activer\"" +
      (actif ? " checked" : "") + "><label class=\"fr-toggle__label\" for=\"cond-actif\" data-fr-checked-label=\"Oui\" data-fr-unchecked-label=\"Non\">" +
      (E.selection.type === "etape" ? "Afficher cette étape seulement sous condition" : "Afficher seulement sous condition") + "</label></div>";
    if (!actif) { return html; }

    html += "<div class=\"fr-select-group\"><label class=\"fr-label\" for=\"cond-mode\">Afficher si</label>" +
      "<select class=\"fr-select\" id=\"cond-mode\" data-action=\"condition-mode\">" +
      "<option value=\"toutes\"" + (cond.mode !== "une" ? " selected" : "") + ">toutes les règles sont vraies (ET)</option>" +
      "<option value=\"une\"" + (cond.mode === "une" ? " selected" : "") + ">au moins une règle est vraie (OU)</option></select></div>";

    cond.regles.forEach(function (regle, i) {
      var cible = M.trouverElement(E.config, regle.element);
      var fam = cible ? M.famille(typeElement(cible)) : "texte";
      var ops = M.OPERATEURS_PAR_FAMILLE[fam] || [];
      html += "<div class=\"ed-regle\">" +
        "<div class=\"fr-select-group\"><label class=\"fr-label fr-text--sm\" for=\"r" + i + "-q\">Règle " + (i + 1) + " : question</label>" +
        "<select class=\"fr-select\" id=\"r" + i + "-q\" data-regle=\"" + i + "\" data-rprop=\"element\">" +
        (cible ? "" : "<option value=\"\" selected>Choisir une question</option>") +
        avant.map(function (q) {
          return "<option value=\"" + q.id + "\"" + (q.id === regle.element ? " selected" : "") + ">" + esc(q.libelle || q.colonne) + "</option>";
        }).join("") + "</select></div>" +
        "<div class=\"fr-select-group\"><label class=\"fr-label fr-text--sm\" for=\"r" + i + "-op\">Condition</label>" +
        "<select class=\"fr-select\" id=\"r" + i + "-op\" data-regle=\"" + i + "\" data-rprop=\"operateur\">" +
        ops.map(function (op) {
          return "<option value=\"" + op + "\"" + (op === regle.operateur ? " selected" : "") + ">" + esc(M.OPERATEURS[op]) + "</option>";
        }).join("") + "</select></div>" +
        htmlValeurRegle(regle, i, cible) +
        "<div><button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--tertiary fr-icon-delete-line fr-btn--icon-left\" data-action=\"regle-supprimer\" data-regle=\"" + i + "\">Supprimer la règle</button></div>" +
        "</div>";
    });
    html += "<button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--secondary fr-icon-add-line fr-btn--icon-left fr-mb-2w\" data-action=\"regle-ajouter\">Ajouter une règle</button>";
    var resume = resumeCondition(cond);
    if (resume) {
      html += "<p class=\"fr-text--sm ed-resume\"><strong>Affiché si :</strong> " + esc(resume) + "</p>";
    }
    return html;
  }


  // Logique conditionnelle sous la question ou l'étape (comme l'éditeur de Démarche Numérique) :
  // bascule, puis une ligne par règle : « Afficher si » / « Et » / « Ou », question, condition, valeur.
  // Chaque cellule porte son libellé en capitales ; la valeur est un champ, une liste déroulante ou une liste de cases dans un cadre.
  function champLogique(libelle, id, controle, idLibelle) {
    return "<div class=\"ed-champ\"><" + (idLibelle ? "span id=\"" + idLibelle + "\"" : "label for=\"" + id + "\"") + " class=\"ed-champ__lib\">" + libelle + "</" + (idLibelle ? "span" : "label") + ">" + controle + "</div>";
  }

  function htmlValeurLogique(regle, i, cible, pref) {
    if (!cible || M.OPERATEURS_SANS_VALEUR.indexOf(regle.operateur) >= 0) { return ""; }
    var fam = M.famille(typeElement(cible));
    var id = pref + "r" + i + "-valeur";
    var liste = M.OPERATEURS_LISTE.indexOf(regle.operateur) >= 0;
    if ((fam === "choix" || fam === "choix_multiple") && liste) {
      var choisies = Array.isArray(regle.valeur) ? regle.valeur : (regle.valeur ? [regle.valeur] : []);
      var choix = choixElement(cible);
      var contenu = choix.length ? choix.map(function (c, k) {
        var idc = pref + "r" + i + "-v" + k;
        return "<div class=\"fr-checkbox-group fr-checkbox-group--sm\"><input type=\"checkbox\" id=\"" + idc + "\" data-regle=\"" + i +
          "\" data-rprop=\"valeur-liste\" value=\"" + esc(c) + "\"" + (choisies.indexOf(c) >= 0 ? " checked" : "") +
          "><label class=\"fr-label\" for=\"" + idc + "\">" + esc(c) + "</label></div>";
      }).join("") : "<p class=\"fr-text--sm fr-mb-0\">Cette question n'a pas encore de propositions.</p>";
      var idMenu = id + "-menu";
      var resumeValeurs = choisies.length ? choisies.join(", ") : "Choisir…";
      return champLogique("Valeurs", id, "<details class=\"ed-menu\" data-ouvert-id=\"" + idMenu + "\"" + (E.ouverts[idMenu] ? " open" : "") + ">" +
        "<summary class=\"fr-select ed-menu__resume\" id=\"" + id + "\" aria-labelledby=\"" + id + "-l\">" + esc(resumeValeurs) + "</summary>" +
        "<div class=\"ed-menu__liste ed-valeurs\" role=\"group\" aria-labelledby=\"" + id + "-l\">" + contenu + "</div></details>", id + "-l");
    }
    var type = fam === "nombre" ? "number" : (fam === "date" ? "date" : "text");
    var valeur = Array.isArray(regle.valeur) ? regle.valeur.join(" ; ") : (regle.valeur === undefined || regle.valeur === null ? "" : regle.valeur);
    return champLogique("Valeur", id, "<input class=\"fr-input\" type=\"" + type + "\" id=\"" + id + "\" data-regle=\"" + i + "\" data-rprop=\"valeur\" value=\"" + esc(valeur) + "\"" +
      (liste ? " placeholder=\"Séparées par un point-virgule\"" : "") + ">");
  }

  function htmlLogique(obj, type) {
    var sel = { type: type, id: obj.id };
    var pref = "lg" + obj.id + "-";
    var avant = questionsAvant(sel);
    var cond = obj.condition;
    var actif = !!(cond && cond.regles && cond.regles.length);
    if (!avant.length && !actif) { return ""; }
    var html = "<div class=\"ed-logique" + (actif ? " est-actif" : "") + "\" data-logique=\"" + obj.id + "\" data-logique-type=\"" + type + "\">";
    html += "<div class=\"ed-logique__entete\"><span class=\"ed-logique__titre\">Logique conditionnelle</span>";
    html += "<div class=\"fr-toggle fr-toggle--label-left\"><input type=\"checkbox\" class=\"fr-toggle__input\" id=\"" + pref + "actif\" data-action=\"logique-activer\"" +
      (actif ? " checked" : "") + "><label class=\"fr-toggle__label\" for=\"" + pref + "actif\">" +
      (type === "etape" ? "Afficher cette étape seulement sous condition" : "Afficher seulement sous condition") + "</label></div></div>";
    if (!actif) { return html + "</div>"; }
    cond.regles.forEach(function (regle, i) {
      var cible = M.trouverElement(E.config, regle.element);
      var fam = cible ? M.famille(typeElement(cible)) : "texte";
      var ops = M.OPERATEURS_PAR_FAMILLE[fam] || [];
      html += "<div class=\"ed-logique__ligne\">";
      html += i === 0 ? "<span class=\"ed-logique__si\">Afficher si</span>" :
        "<div class=\"ed-logique__si\"><label class=\"fr-sr-only\" for=\"" + pref + "mode" + i + "\">Combiner avec la règle précédente</label>" +
        "<select class=\"fr-select\" id=\"" + pref + "mode" + i + "\" data-action=\"condition-mode\">" +
        "<option value=\"toutes\"" + (cond.mode !== "une" ? " selected" : "") + ">Et</option>" +
        "<option value=\"une\"" + (cond.mode === "une" ? " selected" : "") + ">Ou</option></select></div>";
      html += champLogique("Question visée", pref + "r" + i + "-q",
        "<select class=\"fr-select\" id=\"" + pref + "r" + i + "-q\" data-regle=\"" + i + "\" data-rprop=\"element\">" +
        (cible ? "" : "<option value=\"\" selected>Choisir une question</option>") +
        avant.map(function (q) { return "<option value=\"" + q.id + "\"" + (q.id === regle.element ? " selected" : "") + ">" + esc(q.libelle || q.colonne) + "</option>"; }).join("") + "</select>");
      html += "<div class=\"ed-logique__cv\">" +
        champLogique("Condition", pref + "r" + i + "-op",
          "<select class=\"fr-select\" id=\"" + pref + "r" + i + "-op\" data-regle=\"" + i + "\" data-rprop=\"operateur\">" +
          ops.map(function (op) { return "<option value=\"" + op + "\"" + (op === regle.operateur ? " selected" : "") + ">" + esc(M.OPERATEURS[op]) + "</option>"; }).join("") + "</select>") +
        htmlValeurLogique(regle, i, cible, pref) + "</div>";
      html += "<div class=\"ed-logique__retirer\">" + htmlBoutonIcone("regle-supprimer", "fr-icon-delete-line", "Supprimer la règle " + (i + 1), "data-regle=\"" + i + "\"") + "</div>";
      html += "</div>";
    });
    html += "<div class=\"ed-logique__pied\"><button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--tertiary fr-icon-add-line fr-btn--icon-left\" data-action=\"regle-ajouter\">Ajouter une condition</button></div>";
    return html + "</div>";
  }

  function htmlProprietes() {
    var obj = objetChoisi();
    if (!obj) {
      return "<h2 class=\"fr-h5\">Mode d'emploi</h2>" +
        "<ol class=\"fr-text--sm\">" +
        "<li>Choisissez une étape ou une question à gauche pour la modifier.</li>" +
        "<li>Ajoutez des questions : une colonne existante ou une nouvelle colonne (créée à l'enregistrement).</li>" +
        "<li>Pour la logique conditionnelle, sélectionnez une question ou une étape, puis activez « Afficher seulement sous condition ».</li>" +
        "<li>Vérifiez dans l'onglet « Aperçu », puis cliquez sur « Enregistrer ».</li>" +
        "<li>Dans l'onglet « Publication », connectez le formulaire Grist publié pour obtenir le lien à diffuser.</li>" +
        "</ol>";
    }
    var html = "";
    if (E.selection.type === "etape") {
      var index = E.config.etapes.indexOf(obj) + 1;
      html += "<h2 class=\"fr-h5\">Étape " + index + "</h2>";
      html += champTexte("titre", "Titre de l'étape", obj.titre || "", { aide: "Affiché dans l'indicateur d'étapes." });
      html += champTexte("description", "Texte d'introduction de l'étape", obj.description || "", { multiligne: true, aide: "Facultatif. **gras** et [lien](https://…) acceptés." });
      html += htmlCondition(obj);
      return html;
    }

    if (obj.genre === "texte") {
      html += "<h2 class=\"fr-h5\">Bloc de texte</h2>";
      html += champSelect("style", "Présentation", obj.style || "paragraphe", STYLES_TEXTE);
      html += champTexte("titre", "Titre", obj.titre || "", { aide: "Facultatif (obligatoire pour un intertitre)." });
      if (obj.style !== "intertitre") {
        html += champTexte("texte", "Texte", obj.texte || "", { multiligne: true, lignes: 5, aide: "Une ligne vide sépare deux paragraphes. **gras** et [lien](https://…) acceptés." });
      }
    } else if (obj.genre === "media") {
      html += "<h2 class=\"fr-h5\">Média</h2>";
      html += champSelect("type", "Type de média", obj.type || "image", TYPES_MEDIA);
      html += champTexte("adresse", "Adresse du fichier", obj.adresse || "", {
        type: "url",
        aide: "Doit commencer par https://. Pour un fichier déposé dans Grist : adresse de téléchargement de la pièce jointe (le document doit être lisible publiquement)."
      });
      html += champTexte("titre", "Légende (facultatif)", obj.titre || "");
      if ((obj.type || "image") === "image") {
        html += champTexte("description", "Texte alternatif de l'image", obj.description || "", { aide: "Obligatoire : décrit l'image pour les personnes qui ne la voient pas." });
      }
      if (obj.type === "audio" || obj.type === "video") {
        html += champTexte("transcription", "Transcription", obj.transcription || "", { multiligne: true, lignes: 5, aide: "Obligatoire pour l'accessibilité (RGAA). S'affiche dans un bloc repliable." });
      }
      if (obj.type === "pdf") {
        html += champSelect("affichagePdf", "Présentation", obj.affichagePdf || "integre", [
          ["integre", "Document affiché dans la page + lien de téléchargement"],
          ["lien", "Lien de téléchargement seulement"]
        ]);
      }
    } else if (obj.genre === "repetable") {
      html += htmlReglagesRepetable(obj);
    } else if (obj.genre === "matrice") {
      html += "<h2 class=\"fr-h5\">Tableau de choix</h2>";
      html += "<p class=\"fr-text--sm\">Une réponse par ligne. Chaque ligne crée une colonne de choix dans la table Grist, à l'enregistrement.</p>";
      html += champTexte("libelle", "Intitulé du tableau", obj.libelle || "");
      html += champTexte("aide", "Texte d'aide", obj.aide || "");
      html += champCase("obligatoire", "Une réponse par ligne obligatoire", !!obj.obligatoire);
      html += champTexte("lignesTexte", "Lignes", (obj.lignes || []).map(function (l) { return l.libelle; }).join("\n"), {
        multiligne: true, lignes: 4, aide: "Une ligne par sujet à évaluer."
      });
      html += champTexte("colonnesTexte", "Colonnes (réponses possibles)", (obj.colonnesChoix || []).join("\n"), {
        multiligne: true, lignes: 4, aide: "Une réponse par ligne, par exemple : Pas d'accord, D'accord."
      });
    } else {
      var type = typeElement(obj);
      var fam = M.famille(type);
      html += "<h2 class=\"fr-h5\">Question</h2>";
      html += "<p class=\"fr-text--sm\">" + (obj.aCreer ?
        "Nouvelle colonne <strong>" + esc(NOMS_FAMILLES[fam]) + "</strong>, créée à l'enregistrement." :
        "Colonne Grist : <code>" + esc(obj.colonne) + "</code> · " + esc(NOMS_FAMILLES[fam]) + " (" + esc(type) + ")") + "</p>";
      var constr = modeQuestions() === "construction", av = "", avPlein = false;
      var avance = function (h, plein) { if (constr) { av += h; avPlein = avPlein || !!plein; } else { html += h; } };
      var rempli = function (v) { return Array.isArray(v) ? v.length > 0 : (v !== undefined && v !== null && v !== "" && v !== false); };
      if (!constr || !obj.libelle) { html += champTexte("libelle", "Intitulé de la question", obj.libelle || ""); }
      html += champTexte("aide", "Texte d'aide", obj.aide || "", { aide: "Facultatif. S'affiche sous l'intitulé." });
      if (modeQuestions() !== "construction") html += champCase("obligatoire", "Réponse obligatoire", !!obj.obligatoire,
        fam === "booleen" && obj.affichage !== "ouinon" ? "La case devra être cochée." : "S'applique seulement si la question est affichée.");
      avance(champSelect("prerempli", "Si la réponse est préremplie par l'adresse", obj.prerempli || "modifiable", [
        ["modifiable", "Modifiable par la personne"], ["fige", "Affichée, non modifiable"], ["masquee", "Masquée (la valeur est quand même envoyée)"]],
        "Lien de la forme ?pre_" + (obj.colonne || "Colonne") + "=valeur. Si la valeur n'est pas reconnue, la question reste ordinaire."), obj.prerempli && obj.prerempli !== "modifiable");
      var affichages = M.AFFICHAGES[fam] || [];
      if (affichages.length > 1) {
        html += champSelect("affichage", "Présentation", obj.affichage || M.affichageParDefaut(fam, type), affichages);
      }
      if (fam === "texte" && obj.affichage !== "long") {
        avance(champTexte("indication", "Exemple de saisie (facultatif)", obj.indication || "", { aide: "Le DSFR recommande de placer l'exemple dans le texte d'aide." }), rempli(obj.indication));
      }
      if (fam === "texte") {
        avance(champTexte("longueurMax", "Nombre maximal de caractères (facultatif)", obj.longueurMax || "", { type: "number" }), rempli(obj.longueurMax));
      }
      if (fam === "texte" && M.CHAMPS_LOCALISATION[obj.affichage]) {
        html += "<h3 class=\"fr-h6\">Colonnes remplies avec le résultat choisi</h3>" +
          "<p class=\"fr-text--sm\">La réponse reste libre si rien n'est trouvé. Cochez ce qu'il faut garder : une colonne est créée à l'enregistrement. Décocher conserve la colonne et ses données.</p>";
        (M.CHAMPS_LOCALISATION[obj.affichage] || []).forEach(function (c) {
          var coche = obj.remplit && Object.prototype.hasOwnProperty.call(obj.remplit, c[0]);
          html += "<div class=\"fr-checkbox-group fr-checkbox-group--sm\"><input type=\"checkbox\" id=\"p-remplit-" + c[0] + "\" data-prop=\"remplit:" + c[0] + "\"" + (coche ? " checked" : "") + ">" +
            "<label class=\"fr-label\" for=\"p-remplit-" + c[0] + "\">" + esc(c[1]) + (coche && obj.remplit[c[0]] ? " <span class=\"fr-hint-text\">(colonne " + esc(obj.remplit[c[0]]) + ")</span>" : "") + "</label></div>";
        });
      }
      if (fam === "texte" && obj.affichage === "format") {
        var regexMode = obj.formatMode === "regex";
        html += champSelect("formatMode", "Mode du format", regexMode ? "regex" : "simple", [["simple", "Simple : chiffres, lettres, caractères spéciaux"], ["regex", "Avancé : expression régulière"]]);
        if (!regexMode) {
          html += champCase("formatChiffres", "Chiffres acceptés", obj.formatChiffres !== false);
          html += champCase("formatLettres", "Lettres acceptées", obj.formatLettres !== false);
          html += champCase("formatSpeciaux", "Caractères spéciaux acceptés (espaces, tirets, ponctuation…)", !!obj.formatSpeciaux);
          html += champTexte("longueurMin", "Nombre minimal de caractères (facultatif)", obj.longueurMin || "", { type: "number" });
        } else {
          html += champTexte("formatRegex", "Expression régulière", obj.formatRegex || "", { aide: "Ce qui est saisi doit correspondre en entier, par exemple : [0-9]{5} pour un code postal." });
          html += champTexte("formatExemple", "Exemple de saisie valide (non affiché)", obj.formatExemple || "", { aide: "Sert seulement à vérifier l'expression ci-dessus." });
          if (obj.formatRegex && obj.formatExemple) {
            var reTest = M.expressionFormat(obj);
            html += "<p class=\"fr-text--sm " + (reTest ? (reTest.test(obj.formatExemple) ? "fr-icon-success-fill ed-test-ok" : "fr-icon-error-fill ed-test-ko") : "fr-icon-error-fill ed-test-ko") + "\">" +
              (reTest ? (reTest.test(obj.formatExemple) ? "L'exemple respecte l'expression." : "L'exemple ne respecte pas l'expression.") : "Expression régulière invalide.") + "</p>";
          } else if (obj.formatRegex && !M.expressionFormat(obj)) {
            html += "<p class=\"fr-text--sm fr-icon-error-fill ed-test-ko\">Expression régulière invalide.</p>";
          }
        }
        html += champTexte("formatIndication", "Indication sur le format attendu (affichée)", obj.formatIndication || "", { aide: "S'affiche sous l'intitulé, par exemple : 5 chiffres." });
        html += champTexte("formatMessage", "Message d'erreur si la saisie est invalide (facultatif)", obj.formatMessage || "", { aide: "Un message par défaut est affiché si vous laissez vide." });
      }
      if (fam === "nombre" && obj.affichage === "echelle") {
        html += champTexte("min", "Note la plus basse", obj.min === undefined ? "" : obj.min, { type: "number", aide: "Par défaut 1." });
        html += champTexte("max", "Note la plus haute", obj.max === undefined ? "" : obj.max, { type: "number", aide: "Par défaut 5. Onze notes au plus." });
        html += champTexte("libelleMin", "Sens de la note la plus basse (facultatif)", obj.libelleMin || "", { aide: "Par exemple : Pas du tout satisfait." });
        html += champTexte("libelleCentre", "Sens de la note du milieu (facultatif)", obj.libelleCentre || "", { aide: "Affiché seulement si le nombre de notes est impair, par exemple : Neutre." });
        html += champTexte("libelleMax", "Sens de la note la plus haute (facultatif)", obj.libelleMax || "", { aide: "Par exemple : Tout à fait satisfait." });
      } else if (fam === "nombre") {
        html += champCase("positif", "Nombre positif uniquement", !!obj.positif);
        if (String(type).indexOf("Int") !== 0) {
          avance(champTexte("decimalesMax", "Nombre maximal de décimales (facultatif)", obj.decimalesMax === undefined ? "" : obj.decimalesMax, { type: "number", aide: "0 : nombre entier. Vide : pas de limite." }), obj.decimalesMax !== undefined);
        }
        avance(champTexte("min", "Valeur minimale (facultatif)", obj.min === undefined ? "" : obj.min, { type: "number" }), rempli(obj.min));
        avance(champTexte("max", "Valeur maximale (facultatif)", obj.max === undefined ? "" : obj.max, { type: "number" }), rempli(obj.max));
      }
      if (fam === "date") {
        html += champSelect("contrainteDate", "Dates acceptées", obj.contrainteDate || "", [["", "Toutes"], ["naissance", "Date de naissance (de 1900 à aujourd'hui)"],
          ["passe", "Dans le passé uniquement"], ["futur", "Dans le futur uniquement"], ["bornes", "Entre deux dates"]]);
        if (obj.contrainteDate === "bornes") {
          html += champTexte("dateMin", "À partir du (facultatif)", obj.dateMin || "", { type: "date" });
          html += champTexte("dateMax", "Jusqu'au (facultatif)", obj.dateMax || "", { type: "date" });
        }
        var joursOk = obj.joursAutorises || [];
        var casesJours = [1, 2, 3, 4, 5, 6, 0].map(function (j) {
          return "<div class=\"fr-checkbox-group fr-checkbox-group--sm\"><input type=\"checkbox\" id=\"p-jour-" + j + "\" data-prop=\"jour:" + j + "\"" + ((!joursOk.length || joursOk.indexOf(j) >= 0) ? " checked" : "") + ">" +
            "<label class=\"fr-label\" for=\"p-jour-" + j + "\">" + esc(M.NOMS_JOURS[j].charAt(0).toUpperCase() + M.NOMS_JOURS[j].slice(1)) + "</label></div>";
        }).join("");
        html += avance("<fieldset class=\"fr-fieldset\"><legend class=\"fr-fieldset__legend\">Jours de la semaine acceptés</legend>" + casesJours + "</fieldset>", joursOk.length > 0);
      }
      if (fam === "choix") {
        var parents = questionsAvant(E.selection).filter(function (x) { return x.genre === "question" && !x.pseudo && M.famille(typeElement(x)) === "choix" && x.id !== obj.id; });
        if (parents.length) {
          var lie = obj.liee || null, parentLie = lie && parents.filter(function (x) { return x.id === lie.question; })[0];
          var htmlLiee = champSelect("lieeQuestion", "Liste dépendante d'une autre question", lie ? lie.question : "",
            [["", "Non (liste indépendante)"]].concat(parents.map(function (x) { return [x.id, x.libelle || x.colonne]; })),
            "Les choix proposés changent selon la réponse à cette question (par exemple dessert puis fromage). Affichée en liste déroulante.");
          if (parentLie) {
            choixElement(parentLie).forEach(function (valeurParent, k) {
              htmlLiee += champTexte("lieeVal:" + k, "Quand « " + valeurParent + " » est choisi", ((lie.valeurs || {})[valeurParent] || []).join("\n"), { multiligne: true, lignes: 3, aide: "Un choix par ligne." });
            });
          }
          avance(htmlLiee, !!lie);
        }
      }
      if (fam === "choix" || fam === "choix_multiple") {
        if (!constr) html += champTexte("choix", "Choix proposés", choixAffiches(obj).join("\n"), {
          multiligne: true, lignes: 5,
          aide: "Un choix par ligne. À l'enregistrement, la liste de choix de la colonne Grist est mise à jour."
        });
      }
      if (fam === "choix" && !obj.liee) { html += htmlPlaces(obj); }
      var affiche = obj.affichage || M.affichageParDefaut(fam, type);
      if ((fam === "choix_multiple" || fam === "ref_multiple") && affiche !== "classement") {
        avance(champTexte("choixMin", "Nombre minimal de choix (facultatif)", obj.choixMin || "", { type: "number", aide: "Par exemple 1." }), rempli(obj.choixMin));
        avance(champTexte("choixMax", "Nombre maximal de choix (facultatif)", obj.choixMax || "", { type: "number", aide: "Par exemple 3 : la personne ne peut pas en cocher davantage." }), rempli(obj.choixMax));
      }
      if (fam === "choix_multiple" && affiche !== "classement") {
        avance(champTexte("exclusif", "Choix exclusif (facultatif)", obj.exclusif || "", { aide: "Recopiez un des choix, par exemple « Aucun » : le cocher décoche les autres, et inversement." }), rempli(obj.exclusif));
      }
      if ((fam === "choix" || fam === "choix_multiple") && affiche !== "classement") {
        html += champCase("autre", "Ajouter un choix « Autre » avec précision", !!obj.autre,
          "Un champ libre apparaît quand « Autre » est choisi ; la précision va dans une colonne Grist dédiée.");
        if (obj.autre) { html += champTexte("libelleAutre", "Libellé du choix « Autre »", obj.libelleAutre || "", { aide: "Par défaut : Autre." }); }
      }
      if (fam === "choix" || fam === "choix_multiple" || fam === "ref" || fam === "ref_multiple") {
        avance(champCase("aleatoire", "Présenter les choix dans un ordre aléatoire", !!obj.aleatoire,
          affiche === "classement" ? "L'ordre de départ change à chaque affichage." : "L'ordre change à chaque affichage, pour éviter de favoriser le premier choix."), !!obj.aleatoire);
      }
      if (fam === "texte" || fam === "nombre" || fam === "date") {
        avance(champTexte("defaut", "Réponse par défaut (facultatif)", obj.defaut === undefined ? "" : obj.defaut, {
          type: fam === "date" ? (affiche === "datetime" ? "datetime-local" : "date") : (affiche === "heure" ? "time" : (fam === "nombre" ? "number" : "text")),
          aide: "Pré-remplit la réponse ; la personne peut la modifier."
        }), rempli(obj.defaut));
      } else if (fam === "choix") {
        avance(champSelect("defaut", "Réponse par défaut (facultatif)", obj.defaut || "", [["", "Aucune"]].concat(choixAffiches(obj).map(function (c) { return [c, c]; }))), rempli(obj.defaut));
      } else if (fam === "choix_multiple") {
        avance(champTexte("defaut", "Réponses cochées par défaut (facultatif)", Array.isArray(obj.defaut) ? obj.defaut.join("\n") : (obj.defaut || ""), {
          multiligne: true, lignes: 3,
          aide: affiche === "classement" ? "Ordre de départ proposé, un choix par ligne." : "Un choix par ligne."
        }), rempli(obj.defaut));
      } else if (fam === "booleen") {
        avance(champCase("defaut", "Coché ou « Oui » par défaut", obj.defaut === true), obj.defaut === true);
      }
      if (fam === "ref" || fam === "ref_multiple") {
        html += "<p class=\"fr-text--sm\">Les choix proviennent de la table liée dans Grist.</p>";
      }
      if (E.config.score && E.config.score.actif) {
        if ((fam === "choix" || fam === "choix_multiple") && affiche !== "classement" || fam === "booleen") {
          var cles = fam === "booleen" ? ["Oui", "Non"] : choixAffiches(obj);
          var pts = obj.points || {};
          avance(champTexte("pointsTexte", "Points par réponse (score)", cles.map(function (c) { return c + " : " + (pts[c] === undefined ? "" : pts[c]); }).join("\n"), {
            multiligne: true, lignes: Math.min(8, Math.max(2, cles.length)),
            aide: "Un choix par ligne, suivi de « : » et du nombre de points (négatif possible). Laissez vide pour 0." + (fam === "booleen" ? " « Oui » vaut pour la case cochée." : "")
          }), Object.keys(pts).length > 0);
        } else if (fam === "nombre" && affiche === "echelle") {
          avance(champCase("compterNote", "Compter la note dans le score", !!obj.compterNote, "La note choisie s'ajoute au score ; le maximum est la note la plus haute."), !!obj.compterNote);
        }
      }
      if (constr && av) {
        var idAv = "avance-" + obj.id;
        html += "<details class=\"ed-avance\" data-ouvert-id=\"" + idAv + "\"" + (avPlein || E.ouverts[idAv] ? " open" : "") + "><summary>Options avancées</summary><div class=\"ed-avance__corps\">" + av + "</div></details>";
      }
    }
    var etapeActuelle = etapeDeLElement(obj.id);
    if (modeQuestions() !== "construction") {
      html += champSelect("_etape", "Étape", etapeActuelle ? etapeActuelle.id : "", E.config.etapes.map(function (e, i) {
        return [e.id, "Étape " + (i + 1) + (e.titre ? " · " + e.titre : "")];
      }));
    }
    html += htmlCondition(obj);
    return html;
  }

  // Places limitées : un nombre par choix, et ce qui se passe quand c'est complet.
  function htmlPlaces(obj) {
    var h = champCase("placesActif", "Limiter le nombre de places", !!obj.placesActif, "Pour une inscription : chaque choix a un nombre de places, attribuées dans l'ordre d'arrivée des réponses.");
    if (!obj.placesActif) { return h; }
    var connus = (E.places || {})[obj.colonne] || {};
    h += "<fieldset class=\"fr-fieldset ed-places\"><legend class=\"fr-fieldset__legend fr-fieldset__legend--regular\">Places par choix<span class=\"fr-hint-text\">Laissez vide pour un choix sans limite.</span></legend>" +
      choixAffiches(obj).map(function (c, k) {
        var n = window.PlacesLab.nombre((obj.places || {})[c]), i = connus[c] ? connus[c].inscrits : 0;
        return "<div class=\"fr-fieldset__element ed-places__ligne\"><label class=\"fr-label\" for=\"p-place-" + k + "\">" + esc(c) + (i ? "<span class=\"fr-hint-text\">" + i + (i > 1 ? " inscrits" : " inscrit") + (n !== null && i > n ? ", dont " + (i - n) + " en attente" : "") + "</span>" : "") + "</label>" +
          "<input class=\"fr-input\" type=\"number\" min=\"0\" step=\"1\" inputmode=\"numeric\" id=\"p-place-" + k + "\" data-prop=\"place:" + k + "\" value=\"" + (n === null ? "" : n) + "\"></div>";
      }).join("") + "</fieldset>";
    h += champSelect("quandComplet", "Quand un choix est complet", obj.quandComplet || "attente", [["attente", "Accepter en liste d'attente"], ["ferme", "Ne plus le proposer"]]);
    return h + "<p class=\"fr-text--sm\">À l'enregistrement, le widget crée la table <code>Places</code> et, dans vos réponses, la colonne calculée <code>Inscription</code> : confirmée ou en attente. Supprimer une réponse libère sa place. Les visiteurs voient seulement des nombres.</p>";
  }

  // Deux façons de construire les questions : la Liste (vue condensée : type, obligatoire, conditions)
  // et la Construction (le questionnaire tel qu'il s'affiche, au DSFR, modifiable sur place).
  // Le panneau des propriétés reste à droite dans les deux cas ; l'onglet Aperçu reste non modifiable.
  function modeQuestions() {
    if (!E.modeQuestions) {
      var m = null; try { m = localStorage.getItem("qd-mode-questions"); } catch (e) { m = null; }
      E.modeQuestions = m === "construction" ? "construction" : "liste";
    }
    return E.modeQuestions;
  }
  function htmlBascule() {
    var m = modeQuestions();
    function choix(v, libelle, icone) {
      return "<div class=\"fr-segmented__element\"><input value=\"" + v + "\" type=\"radio\" id=\"ed-mode-" + v + "\" name=\"ed-mode\"" + (m === v ? " checked" : "") + ">" +
        "<label class=\"fr-label " + icone + "\" for=\"ed-mode-" + v + "\">" + libelle + "</label></div>";
    }
    return "<div class=\"ed-bascule\"><fieldset class=\"fr-segmented fr-segmented--sm\"><legend class=\"fr-segmented__legend\">Affichage des questions</legend>" +
      "<div class=\"fr-segmented__elements\">" + choix("liste", "Liste", "fr-icon-list-unordered") + choix("construction", "Construction", "fr-icon-edit-line") + "</div></fieldset>" +
      "<p class=\"fr-text--xs fr-mb-0\">" + (m === "construction" ?
        "Le questionnaire tel qu'il s'affichera, pleine largeur : cliquez un intitulé ou une proposition pour la renommer, cochez « Obligatoire », glissez un bloc ou utilisez « Déplacer après », « + » pour insérer. Cliquez un élément pour ouvrir ses réglages dans sa fiche." :
        "Vue condensée : type, caractère obligatoire et conditions de chaque élément.") + "</p></div>";
  }
  /* ---------- Colonnes de la table non utilisées ---------- */

  // Colonnes créées par le widget (mémorisées dans la configuration) : seules elles sont présentées comme telles.
  function noterColonneCreee(colId) {
    E.config.colonnesCreees = E.config.colonnesCreees || [];
    if (colId && E.config.colonnesCreees.indexOf(colId) < 0) { E.config.colonnesCreees.push(colId); }
  }

  // Colonnes de la table qui ne sont ni une question, ni une précision, ni le score.
  // « enregistree » : la version enregistrée du questionnaire (celle que le formulaire public lit) s'en sert encore.
  function colonnesLibres() {
    var utilisees = colonnesUtilisees();
    var enregistree = colonnesUtiliseesDe(E.colConfig ? json(E.colConfig.description, {}) || {} : {});
    var creees = E.config.colonnesCreees || [];
    return E.colonnes.filter(function (c) { return !utilisees[c.colId] && !estFormule(c) && !estFichier(c); }).map(function (c) {
      return { c: c, creee: creees.indexOf(c.colId) >= 0, enregistree: !!enregistree[c.colId] };
    });
  }

  function texteTypeColonne(c) {
    var fam = M.famille(c.type);
    return { texte: "Texte", nombre: "Nombre", date: "Date", choix: "Choix", choix_multiple: "Choix multiples", ref: "Référence",
      ref_multiple: "Références", booleen: "Oui / Non" }[fam] || c.type;
  }

  async function chargerComptes() {
    if (E.comptes || E.comptesEnCours) { return; }
    E.comptesEnCours = true;
    try {
      var d = await grist.docApi.fetchTable(E.tableId);
      var res = {};
      Object.keys(d).forEach(function (k) {
        if (k === "id") { return; }
        res[k] = (d[k] || []).filter(function (v) { return v !== null && v !== undefined && v !== "" && v !== 0 && v !== false && !(Array.isArray(v) && v.length <= 1 && (v.length === 0 || v[0] === "L")); }).length;
      });
      E.comptes = res;
    } catch (e) { E.comptes = {}; }
    E.comptesEnCours = false;
    E.cleColonnes = null;
    rafraichirColonnes();
  }

  function htmlColonnesLibres() {
    var liste = colonnesLibres();
    if (!liste.length) { return ""; }
    var nbCreees = liste.filter(function (x) { return x.creee; }).length;
    var cochees = E.colCochees || {};
    var aSupprimer = liste.filter(function (x) { return cochees[x.c.colId] && !x.enregistree; });
    var ouvert = !!E.ouverts["colonnes-libres"];
    var html = "<details class=\"ed-colonnes\" data-ouvert-id=\"colonnes-libres\"" + (ouvert ? " open" : "") + ">" +
      "<summary><span class=\"ed-colonnes__titre\">Colonnes de la table qui ne sont pas des questions</span> " +
      "<span class=\"fr-badge fr-badge--sm fr-badge--warning fr-badge--no-icon\">" + liste.length + "</span>" +
      (nbCreees ? " <span class=\"fr-text--xs ed-colonnes__creees\">dont " + nbCreees + " créée" + (nbCreees > 1 ? "s" : "") + " par ce widget</span>" : "") + "</summary>" +
      "<div class=\"ed-colonnes__corps\"><p class=\"fr-text--sm\">Ces colonnes existent dans la table mais aucune question ne les utilise. " +
      "Ajoutez-les au questionnaire, ou supprimez celles qui ne servent plus (essais, questions retirées).</p><ul class=\"ed-colonnes__liste\">";
    liste.forEach(function (x) {
      var c = x.c, id = "colx-" + c.colId;
      var n = E.comptes ? (E.comptes[c.colId] || 0) : null;
      var meta = [texteTypeColonne(c), x.creee ? "créée par ce widget" : "déjà présente dans la table",
        n === null ? "lecture des réponses…" : (n ? n + " réponse" + (n > 1 ? "s" : "") + " renseignée" + (n > 1 ? "s" : "") : "aucune donnée")];
      html += "<li class=\"ed-colonnes__ligne\"><div class=\"fr-checkbox-group fr-checkbox-group--sm\">" +
        "<input type=\"checkbox\" id=\"" + id + "\" data-action=\"col-cocher\" data-col=\"" + esc(c.colId) + "\"" +
        (cochees[c.colId] && !x.enregistree ? " checked" : "") + (x.enregistree ? " disabled" : "") + ">" +
        "<label class=\"fr-label\" for=\"" + id + "\">" + esc(c.label || c.colId) + "<span class=\"fr-hint-text\">" + esc(meta.join(" · ")) + "</span></label></div>" +
        (x.enregistree ? "<p class=\"fr-text--xs fr-mb-0 ed-colonnes__alerte\">Encore utilisée par la version enregistrée : enregistrez d'abord le questionnaire.</p>" : "") +
        "<button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--secondary fr-icon-add-line fr-btn--icon-left\" data-action=\"col-attribuer\" data-col=\"" + esc(c.colId) + "\">Ajouter comme question</button></li>";
    });
    html += "</ul>";
    if (E.suppressionDemandee && aSupprimer.length) {
      var total = aSupprimer.reduce(function (t, x) { return t + (E.comptes ? (E.comptes[x.c.colId] || 0) : 0); }, 0);
      html += "<div class=\"fr-alert fr-alert--warning fr-alert--sm ed-colonnes__confirmation\" role=\"alert\"><p><strong>Suppression définitive de " +
        aSupprimer.length + " colonne" + (aSupprimer.length > 1 ? "s" : "") + " de la table « " + esc(E.tableId) + " »</strong> : " +
        aSupprimer.map(function (x) { return "« " + esc(x.c.label || x.c.colId) + " »"; }).join(", ") + ". " +
        (total ? "Les " + total + " valeur" + (total > 1 ? "s" : "") + " renseignée" + (total > 1 ? "s" : "") + " qu'elles contiennent seront perdues. " : "Elles ne contiennent aucune donnée. ") +
        "Les vues ou formules Grist qui les utilisent seront aussi touchées.</p>" +
        "<ul class=\"fr-btns-group fr-btns-group--inline fr-btns-group--sm\"><li><button type=\"button\" class=\"fr-btn fr-btn--sm\" data-action=\"col-supprimer-confirmer\">Oui, supprimer définitivement</button></li>" +
        "<li><button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--secondary\" data-action=\"col-supprimer-annuler\">Annuler</button></li></ul></div>";
    } else {
      html += "<button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--tertiary fr-icon-delete-line fr-btn--icon-left\" data-action=\"col-supprimer\"" +
        (aSupprimer.length ? "" : " disabled") + ">Supprimer les colonnes cochées" + (aSupprimer.length ? " (" + aSupprimer.length + ")" : "") + "</button>";
    }
    return html + "</div></details>";
  }

  function rafraichirColonnes() {
    var z = $("#colonnes-libres");
    if (!z) { return; }
    var html = htmlColonnesLibres();
    var cle = html;
    if (E.cleColonnes === cle) { return; }
    E.cleColonnes = cle;
    z.innerHTML = html;
    if (html && !E.comptes) { chargerComptes(); }
  }

  async function supprimerColonnesCochees() {
    var cochees = E.colCochees || {};
    var cibles = colonnesLibres().filter(function (x) { return cochees[x.c.colId] && !x.enregistree; }).map(function (x) { return x.c.colId; });
    E.suppressionDemandee = false;
    if (!cibles.length) { rafraichirColonnes(); return; }
    try {
      await grist.docApi.applyUserActions(cibles.map(function (id) { return ["RemoveColumn", E.tableId, id]; }));
      E.config.colonnesCreees = (E.config.colonnesCreees || []).filter(function (id) { return cibles.indexOf(id) < 0; });
      if (!E.config.colonnesCreees.length) { delete E.config.colonnesCreees; }
      E.colCochees = {};
      E.comptes = null;
      await chargerMeta();
      marquerModifie(true);
      message("info", cibles.length + " colonne" + (cibles.length > 1 ? "s supprimées" : " supprimée") + " de la table. Cliquez sur « Enregistrer » pour mettre à jour le questionnaire.");
    } catch (e) {
      message("error", "Suppression impossible : " + (e && e.message ? e.message : e));
    }
    E.cleColonnes = null;
    rafraichirColonnes();
    rafraichirStructure();
  }

  function afficherQuestions() {
    var vue = $("#vue");
    var construction = modeQuestions() === "construction";
    vue.innerHTML = htmlBascule() + "<div id=\"colonnes-libres\" class=\"ed-colonnes-zone\"></div><div class=\"ed-grille" + (construction ? " ed-grille--construction" : "") + "\"><div class=\"ed-structure\" id=\"structure\"></div>" +
      (construction ? "" : "<div class=\"ed-panneau ed-proprietes\" id=\"proprietes\"></div>") + "</div>";
    E.cleColonnes = null;
    rafraichirStructure();
    rafraichirProprietes();
  }

  function rafraichirStructure() {
    var s = $("#structure");
    if (!s) { return; }
    rafraichirColonnes();
    E.problemes = M.verifierConfig(E.config);
    if (modeQuestions() === "construction") {
      // Le focus (et la position du curseur) est rendu au champ qu'on était en train de remplir.
      var actif = document.activeElement, memoire = null;
      if (actif && actif.id && s.contains(actif)) { memoire = { id: actif.id, debut: actif.selectionStart, fin: actif.selectionEnd }; }
      var defil = window.scrollY;
      s.innerHTML = htmlConstruction(); monterRendus(s); monterReglages();
      if (memoire) {
        var retour = document.getElementById(memoire.id);
        if (retour) {
          try { retour.focus({ preventScroll: true }); if (memoire.debut !== null && memoire.debut !== undefined && retour.setSelectionRange) { retour.setSelectionRange(memoire.debut, memoire.fin); } } catch (e) { /* champ sans sélection */ }
        }
      }
      if (window.scrollY !== defil) { window.scrollTo(0, defil); }
    }
    else { s.innerHTML = htmlStructure(); }
  }

  // Mode Construction : les réglages de l'élément (ou de l'étape) choisi s'affichent dans sa fiche.
  function monterReglages() {
    Array.prototype.forEach.call(document.querySelectorAll("#structure [data-reglages]"), function (z) { z.hidden = true; z.innerHTML = ""; });
    if (!E.selection) { return; }
    var z = document.querySelector("#structure [data-reglages=\"" + E.selection.id + "\"]");
    if (z) { z.hidden = false; z.innerHTML = htmlProprietes(); }
  }

  function marquerChoisi(id) {
    Array.prototype.forEach.call(document.querySelectorAll("#structure .ed-item"), function (n) {
      n.classList.toggle("est-choisi", n.getAttribute("data-id") === id);
    });
  }

  // Menu d'ajout (le même que celui de la Liste), placé à une position de l'étape.
  // Options communes des deux menus d'insertion : un seul menu pour tous les types de champ.
  function htmlOptionsAjout(libres) {
    var html = "<option value=\"\" selected>+ Insérer un nouveau champ…</option>";
    if (libres.length) {
      html += "<optgroup label=\"Colonnes existantes non utilisées\">" + libres.map(function (c) {
        return "<option value=\"col:" + esc(c.colId) + "\">" + esc(c.label || c.colId) + "</option>";
      }).join("") + "</optgroup>";
    }
    // Même classement que Démarche Numérique : structure, texte, dates, choix, identification, localisation, blocs.
    var nom = {}; TYPES_NOUVELLE_QUESTION.forEach(function (t) { nom[t[0]] = t[1]; });
    var GROUPES = [
      ["Structure du formulaire (sans colonne)", [["genre:texte", "Titre de section, explication ou texte (bloc de texte)"], ["genre:media", "Média (image, audio, vidéo, PDF)"]]],
      ["Texte et nombres", ["Text|court", "Text|long", "Text|format", "Text|lien", "Numeric|nombre", "Int|nombre", "Int|echelle"]],
      ["Dates et heures", ["Date|date", "DateTime|datetime", "Text|heure"]],
      ["Choix", ["Choice|radio", "ChoiceList|cases", "ChoiceList|classement", "Bool|ouinon", "Bool|case", ["genre:matrice", "Tableau de choix (une colonne par ligne)"]]],
      ["Identification", ["Choice|civilite", "Text|courriel", "Text|telephone"]],
      ["Localisation", ["Text|adresse", "Text|commune", "Text|epci", "Text|pays", "Text|etablissement"]],
      ["Bloc de champs", [["genre:repetable", "Bloc répétable (une colonne par champ et par répétition)"]]]
    ];
    GROUPES.forEach(function (g) {
      html += "<optgroup label=\"" + esc(g[0]) + "\">" + g[1].map(function (t) {
        if (typeof t === "string") { return "<option value=\"new:" + t + "\">" + esc(nom[t]) + "</option>"; }
        return "<option value=\"" + t[0] + "\">" + esc(t[1]) + "</option>";
      }).join("") + "</optgroup>";
    });
    return html;
  }
  function htmlMenuAjout(etape, position) {
    var utilisees = colonnesUtilisees();
    var libres = E.colonnes.filter(function (c) { return !utilisees[c.colId] && !estFormule(c) && !estFichier(c); });
    var idSel = "ins-" + etape.id + "-" + position;
    return "<div class=\"ed-ajouts ed-inserer__menu\"><label class=\"fr-sr-only\" for=\"" + idSel + "\">Insérer un nouveau champ ici</label>" +
      "<select class=\"fr-select\" id=\"" + idSel + "\" data-action=\"ajouter-question\" data-etape=\"" + etape.id + "\" data-position=\"" + position + "\">" +
      htmlOptionsAjout(libres) + "</select></div>";
  }
  function htmlInserer(etape, position) {
    var ouvert = E.insertion === etape.id + ":" + position;
    return "<li class=\"ed-inserer" + (ouvert ? " est-ouvert" : "") + "\">" +
      "<button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--tertiary-no-outline fr-icon-add-line ed-inserer__bouton\" data-action=\"inserer\" data-etape=\"" + etape.id + "\" data-position=\"" + position + "\"" +
      " aria-expanded=\"" + (ouvert ? "true" : "false") + "\" title=\"Insérer un élément ici\">Insérer ici</button>" +
      (ouvert ? htmlMenuAjout(etape, position) : "") + "</li>";
  }

  // Mode Construction, pleine largeur comme l'éditeur de Démarche Numérique : une fiche par élément,
  // le questionnaire rendu au DSFR, les réglages du bloc choisi dans la fiche, la logique conditionnelle dessous,
  // puis un pied avec le numéro, Monter / Descendre, « Déplacer après » et Retirer.
  function htmlDeplacerApres(el) {
    var html = "<option value=\"\" selected>Déplacer après…</option>";
    E.config.etapes.forEach(function (et, i) {
      html += "<option value=\"debut:" + et.id + "\">Début de l'étape " + (i + 1) + "</option>";
      (et.elements || []).forEach(function (x) {
        if (x.id === el.id) { return; }
        html += "<option value=\"" + x.id + "\">Étape " + (i + 1) + " · " + esc(libelleElement(x)) + "</option>";
      });
    });
    return "<div class=\"ed-bloc__deplacer\"><label class=\"fr-sr-only\" for=\"dep-" + el.id + "\">Déplacer « " + esc(libelleElement(el)) + " » après</label>" +
      "<select class=\"fr-select\" id=\"dep-" + el.id + "\" data-action=\"deplacer-apres\" data-id=\"" + el.id + "\">" + html + "</select></div>";
  }

  function htmlConstruction() {
    var html = htmlBandeauProblemes();
    if (!E.selection) {
      html += "<p class=\"fr-text--sm ed-aide-construction\">Cliquez un élément pour régler ses options (aide, présentation, valeur par défaut…). Les intitulés et les propositions se modifient directement dans le questionnaire.</p>";
    }
    E.config.etapes.forEach(function (etape, i) {
      var choisie = E.selection && E.selection.type === "etape" && E.selection.id === etape.id;
      html += "<div class=\"ed-etape ed-construction" + (choisie ? " est-choisi" : "") + "\" data-etape=\"" + etape.id + "\">";
      html += "<div class=\"ed-etape__entete\">" +
        "<button type=\"button\" class=\"ed-choisir\" data-action=\"choisir-etape\" data-id=\"" + etape.id + "\">" +
        "<span class=\"ed-etape__titre\">Étape " + (i + 1) + (etape.titre ? " · " + esc(etape.titre) : "") + "</span>" +
        (etape.condition && etape.condition.regles && etape.condition.regles.length ? " <span class=\"fr-badge fr-badge--sm fr-badge--purple-glycine\">Conditionnelle</span>" : "") +
        "</button>" +
        htmlBoutonIcone("monter-etape", "fr-icon-arrow-up-line", "Monter l'étape", "data-id=\"" + etape.id + "\"" + (i === 0 ? " disabled" : "")) +
        htmlBoutonIcone("descendre-etape", "fr-icon-arrow-down-line", "Descendre l'étape", "data-id=\"" + etape.id + "\"" + (i === E.config.etapes.length - 1 ? " disabled" : "")) +
        htmlBoutonIcone("supprimer-etape", "fr-icon-delete-line", "Supprimer l'étape", "data-id=\"" + etape.id + "\"") +
        "</div>";
      html += "<div class=\"ed-reglages ed-reglages--etape\" data-reglages=\"" + etape.id + "\" hidden></div>";
      if (etape.description) { html += "<div class=\"qd-etape-description ed-construction__description\" data-description=\"" + etape.id + "\"></div>"; }
      html += htmlLogique(etape, "etape") + htmlAlertesElement(etape.id);
      html += "<ol class=\"ed-liste ed-construction__liste\" data-etape=\"" + etape.id + "\">";
      var els = etape.elements || [];
      if (!els.length) { html += "<li class=\"ed-vide\">Étape vide : insérez un élément ou glissez-en un ici.</li>"; }
      els.forEach(function (el, k) {
        html += htmlInserer(etape, k);
        var choisi = E.selection && E.selection.type === "element" && E.selection.id === el.id;
        var obligatoirePossible = el.genre === "question" || el.genre === "matrice";
        var badges = "";
        if (el.genre === "question" && el.aCreer) { badges += "<span class=\"fr-badge fr-badge--sm fr-badge--new\">Nouvelle colonne</span>"; }
        if (el.condition && el.condition.regles && el.condition.regles.length) {
          badges += "<span class=\"fr-badge fr-badge--sm fr-badge--purple-glycine\" title=\"" + esc(resumeCondition(el.condition)) + "\">Conditionnelle</span>";
        }
        html += "<li class=\"ed-item ed-bloc" + (choisi ? " est-choisi" : "") + "\" draggable=\"true\" data-id=\"" + el.id + "\" data-action=\"choisir-element\">" +
          "<div class=\"ed-bloc__outils\">" +
          "<span class=\"ed-poignee\" aria-hidden=\"true\" title=\"Glisser pour déplacer\">⋮⋮</span>" +
          "<span class=\"ed-bloc__type\">" + esc(el.genre === "question" ? NOMS_FAMILLES[M.famille(typeElement(el))] : el.genre === "matrice" ? "Tableau" : el.genre === "repetable" ? "Bloc répétable" : el.genre === "media" ? (NOMS_MEDIAS[el.type] || "Média") : "Texte") + "</span>" +
          badges +
          (obligatoirePossible ? "<div class=\"fr-checkbox-group fr-checkbox-group--sm ed-bloc__obligatoire\"><input type=\"checkbox\" id=\"ob-" + el.id + "\" data-obligatoire=\"" + el.id + "\"" + (el.obligatoire ? " checked" : "") + ">" +
            "<label class=\"fr-label\" for=\"ob-" + el.id + "\">Obligatoire</label></div>" : "") +
          "</div>" +
          "<div class=\"ed-bloc__rendu\" data-rendu=\"" + el.id + "\"></div>" +
          "<div class=\"ed-reglages\" data-reglages=\"" + el.id + "\" hidden></div>" +
          htmlLogique(el, "element") + htmlAlertesElement(el.id) +
          "<div class=\"ed-bloc__pied\">" +
          "<span class=\"ed-bloc__numero\" title=\"Position dans l'étape\">" + (k + 1) + "</span>" +
          htmlBoutonIcone("monter-element", "fr-icon-arrow-up-line", "Monter", "data-id=\"" + el.id + "\"") +
          htmlBoutonIcone("descendre-element", "fr-icon-arrow-down-line", "Descendre", "data-id=\"" + el.id + "\"") +
          htmlBoutonIcone("dupliquer-element", "fr-icon-add-line icone-dupliquer", "Dupliquer", "data-id=\"" + el.id + "\"") +
          htmlDeplacerApres(el) +
          "<span class=\"ed-bloc__supprimer\">" + htmlBoutonIcone("supprimer-element", "fr-icon-delete-line", "Retirer du questionnaire", "data-id=\"" + el.id + "\"") + "</span>" +
          "</div></li>";
      });
      html += htmlInserer(etape, els.length);
      html += "</ol></div>";
    });
    html += "<button type=\"button\" class=\"fr-btn fr-btn--secondary fr-icon-add-line fr-btn--icon-left\" data-action=\"ajouter-etape\">Ajouter une étape</button>";
    return html;
  }

  // Le rendu DSFR de chaque bloc : les champs ne se remplissent pas (ce n'est pas l'Aperçu),
  // seul l'intitulé se modifie sur place.
  function monterRendus(racine) {
    var champs = champsPourRendu();
    var mention = E.config.mentionObligatoire || "asterisque";
    Array.prototype.forEach.call(racine.querySelectorAll("[data-description]"), function (n) {
      var et = trouverEtape(n.getAttribute("data-description"));
      if (et) { n.innerHTML = R.formater(et.description || ""); }
    });
    Array.prototype.forEach.call(racine.querySelectorAll("[data-rendu]"), function (zone) {
      var el = M.trouverElement(E.config, zone.getAttribute("data-rendu"));
      if (!el) { return; }
      var r = null;
      try { r = R.element(el, champs, { mentionObligatoire: mention, apercu: true, places: placesPourRendu() }); } catch (e) { r = null; }
      if (!r || !r.noeud) {
        zone.innerHTML = "<p class=\"fr-text--sm ed-bloc__vide\">" + esc(libelleElement(el)) + "</p>";
        return;
      }
      var n = r.noeud;
      // Champs inertes : ni saisie ni focus ; les étiquettes ne renvoient plus vers un champ.
      Array.prototype.forEach.call(n.querySelectorAll("input, select, textarea, button, a"), function (c) {
        c.setAttribute("tabindex", "-1"); c.setAttribute("aria-hidden", "true");
      });
      Array.prototype.forEach.call(n.querySelectorAll("label[for]"), function (l) { l.removeAttribute("for"); });
      Array.prototype.forEach.call(n.querySelectorAll("[id]"), function (c) { c.removeAttribute("id"); });
      zone.appendChild(n);
      monterPropositions(n, el, champs);
      // Intitulé modifiable sur place (questions, tableaux, titre d'un texte).
      var champ = el.genre === "texte" ? "titre" : (el.genre === "question" || el.genre === "matrice" || el.genre === "repetable") ? "libelle" : null;
      var valeur = champ ? String(el[champ] || "").trim() : "";
      if (!champ || !valeur) { return; }
      var marcheur = document.createTreeWalker(n, NodeFilter.SHOW_TEXT, null);
      var noeud;
      while ((noeud = marcheur.nextNode())) {
        if (noeud.nodeValue.trim() === valeur) {
          var span = document.createElement("span");
          span.className = "ed-libelle-inline";
          span.setAttribute("contenteditable", "true");
          span.setAttribute("role", "textbox");
          span.setAttribute("aria-label", champ === "titre" ? "Titre du texte" : "Intitulé, modifiable");
          span.setAttribute("data-libelle-inline", el.id);
          span.setAttribute("data-champ", champ);
          span.setAttribute("spellcheck", "true");
          span.textContent = noeud.nodeValue;
          noeud.parentNode.replaceChild(span, noeud);
          break;
        }
      }
    });
  }



  // Un réglage fait dans la logique placée sous un bloc ou une étape : ce bloc ou cette étape devient la sélection
  // (le panneau de droite suit), pour que les règles s'appliquent bien à lui.
  function ancrerLogique(t) {
    var lg = t && t.closest && t.closest("[data-logique]");
    if (!lg) { return; }
    var type = lg.getAttribute("data-logique-type"), id = lg.getAttribute("data-logique");
    if (E.selection && E.selection.type === type && E.selection.id === id) { return; }
    E.selection = { type: type, id: id };
    if (type === "element") { marquerChoisi(id); }
    rafraichirProprietes();
  }

  /* ---------- Propositions modifiables sur place (mode Construction) ---------- */

  function ecrireChoix(el, liste) {
    if (el.colonne && !el.aCreer) { E.choixModifies[el.colonne] = liste; }
    el.choix = liste;
  }

  // Une proposition renommée ou retirée : tout ce qui s'y réfère suit (réponse par défaut, choix exclusif, points, règles).
  function propagerChoix(el, ancien, nouveau) {
    if (el.defaut === ancien) { if (nouveau === null) { delete el.defaut; } else { el.defaut = nouveau; } }
    if (el.exclusif === ancien) { if (nouveau === null) { delete el.exclusif; } else { el.exclusif = nouveau; } }
    if (el.points && Object.prototype.hasOwnProperty.call(el.points, ancien)) {
      if (nouveau !== null) { el.points[nouveau] = el.points[ancien]; }
      delete el.points[ancien];
      if (!Object.keys(el.points).length) { delete el.points; }
    }
    if (el.places && Object.prototype.hasOwnProperty.call(el.places, ancien)) {
      if (nouveau !== null) { el.places[nouveau] = el.places[ancien]; }
      delete el.places[ancien];
    }
    function suivre(obj) {
      if (!obj.condition || !obj.condition.regles) { return; }
      obj.condition.regles.forEach(function (r) {
        if (r.element !== el.id) { return; }
        if (Array.isArray(r.valeur)) {
          r.valeur = r.valeur.map(function (v) { return v === ancien ? nouveau : v; }).filter(function (v) { return v !== null; });
        } else if (r.valeur === ancien) { r.valeur = nouveau; }
      });
    }
    E.config.etapes.forEach(function (e) { suivre(e); (e.elements || []).forEach(suivre); });
  }

  function validerChoix(t) {
    var el = M.trouverElement(E.config, t.getAttribute("data-choix-inline"));
    if (!el) { return; }
    var k = Number(t.getAttribute("data-index"));
    var liste = choixAffiches(el).slice();
    var ancien = liste[k];
    var texte = t.textContent.replace(/\s+/g, " ").trim();
    if (texte === ancien) { return; }
    if (texte && liste.indexOf(texte) >= 0) { message("warning", "« " + texte + " » existe déjà dans cette liste."); return; }
    if (texte) { liste[k] = texte; propagerChoix(el, ancien, texte); }
    else { liste.splice(k, 1); propagerChoix(el, ancien, null); }
    ecrireChoix(el, liste);
    marquerModifie(true);
    rafraichirProprietes();
  }

  function ajouterChoix(id) {
    var el = M.trouverElement(E.config, id);
    if (!el) { return null; }
    var liste = choixAffiches(el).slice();
    var n = liste.length + 1, nom = "Proposition " + n;
    while (liste.indexOf(nom) >= 0) { n++; nom = "Proposition " + n; }
    liste.push(nom);
    ecrireChoix(el, liste);
    E.selection = { type: "element", id: id };
    marquerModifie(true);
    return liste.length - 1;
  }

  function retirerChoix(id, k) {
    var el = M.trouverElement(E.config, id);
    if (!el) { return; }
    var liste = choixAffiches(el).slice();
    var ancien = liste.splice(k, 1)[0];
    propagerChoix(el, ancien, null);
    ecrireChoix(el, liste);
    marquerModifie(true);
  }

  function spanChoix(el, k, texte) {
    var span = document.createElement("span");
    span.className = "ed-libelle-inline ed-choix-inline";
    span.setAttribute("contenteditable", "true");
    span.setAttribute("role", "textbox");
    span.setAttribute("aria-label", "Proposition " + (k + 1) + ", modifiable");
    span.setAttribute("data-choix-inline", el.id);
    span.setAttribute("data-index", String(k));
    span.setAttribute("spellcheck", "true");
    span.textContent = texte;
    return span;
  }
  function boutonChoix(action, classe, titre, el, k) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "fr-btn fr-btn--sm fr-btn--tertiary-no-outline " + classe;
    b.setAttribute("data-action", action);
    b.setAttribute("data-id", el.id);
    if (k !== undefined) { b.setAttribute("data-index", String(k)); }
    b.setAttribute("title", titre);
    b.textContent = titre;
    return b;
  }

  // Questions à choix : chaque proposition se renomme sur place, se retire, et une nouvelle s'ajoute au bout.
  // Cases et boutons radio : dans le rendu même. Liste déroulante ou classement : petite liste sous la question.
  function monterPropositions(n, el, champs) {
    if (el.genre !== "question") { return; }
    var fam = M.famille(typeElement(el));
    if (fam !== "choix" && fam !== "choix_multiple") { return; }
    var liste = choixAffiches(el);
    var entrees = n.querySelectorAll("input[type=radio], input[type=checkbox]");
    var cibles = [];
    Array.prototype.forEach.call(entrees, function (inp) {
      var k = liste.indexOf(inp.value);
      var lab = inp.nextElementSibling;
      if (k >= 0 && lab && lab.tagName === "LABEL") { cibles.push({ k: k, lab: lab, groupe: inp.parentNode }); }
    });
    var conteneur = n;
    if (cibles.length) {
      cibles.forEach(function (c) {
        var marcheur = document.createTreeWalker(c.lab, NodeFilter.SHOW_TEXT, null), noeud;
        while ((noeud = marcheur.nextNode())) {
          if (noeud.nodeValue.trim() === liste[c.k]) { noeud.parentNode.replaceChild(spanChoix(el, c.k, noeud.nodeValue), noeud); break; }
        }
        c.groupe.classList.add("ed-choix__ligne");
        c.groupe.appendChild(boutonChoix("retirer-choix", "fr-icon-close-line ed-choix__retirer", "Retirer la proposition « " + liste[c.k] + " »", el, c.k));
      });
      conteneur = n;
    } else {
      conteneur = document.createElement("div");
      conteneur.className = "ed-choix-liste";
      liste.forEach(function (c, k) {
        var ligne = document.createElement("div");
        ligne.className = "ed-choix__ligne";
        ligne.appendChild(spanChoix(el, k, c));
        ligne.appendChild(boutonChoix("retirer-choix", "fr-icon-close-line ed-choix__retirer", "Retirer la proposition « " + c + " »", el, k));
        conteneur.appendChild(ligne);
      });
      n.appendChild(conteneur);
    }
    var ajout = boutonChoix("ajouter-choix", "fr-icon-add-line fr-btn--icon-left ed-choix__ajouter", "Ajouter une proposition", el);
    ajout.classList.remove("fr-btn--tertiary-no-outline"); ajout.classList.add("fr-btn--tertiary");
    conteneur.appendChild(ajout);
  }

  function rafraichirProprietes() {
    if (modeQuestions() === "construction") { monterReglages(); return; }
    var p = $("#proprietes");
    if (p) { p.innerHTML = htmlProprietes(); }
  }

  /* ---------- Vue « Textes » ---------- */

  function afficherTextes() {
    var c = E.config;
    c.envoi = c.envoi || {};
    var html = "<div class=\"ed-panneau ed-textes\">";
    html += "<h2 class=\"fr-h5\">Présentation du questionnaire</h2>";
    html += champTexte("c.titre", "Titre du questionnaire", c.titre || "");
    html += champTexte("c.introduction", "Texte d'introduction", c.introduction || "", { multiligne: true, lignes: 4, aide: "Affiché sur la première étape. **gras** et [lien](https://…) acceptés." });
    html += champSelect("c.mentionObligatoire", "Signalement des champs obligatoires", c.mentionObligatoire || "asterisque", [
      ["asterisque", "Astérisque (*) sur les champs obligatoires"],
      ["facultatif", "« Sauf mention contraire, tous les champs sont obligatoires » + (facultatif)"]
    ]);
    html += "<h2 class=\"fr-h5 ed-section-titre\">Envoi</h2>";
    html += champTexte("c.envoi.bouton", "Libellé du bouton d'envoi", c.envoi.bouton || "Envoyer");
    html += champTexte("c.envoi.titreConfirmation", "Titre du message de confirmation", c.envoi.titreConfirmation || "");
    html += champTexte("c.envoi.messageConfirmation", "Message de confirmation", c.envoi.messageConfirmation || "", { multiligne: true });
    html += champCase("c.envoi.brouillon", "Garder la saisie en cas de rechargement de la page", c.envoi.brouillon !== false, "La saisie reste dans l'onglet de la personne (jusqu'à l'envoi ou la fermeture de l'onglet), sur son appareil uniquement.");
    html += champCase("c.envoi.relire", "Faire relire les réponses avant l'envoi", !!c.envoi.relire, "Ajoute une dernière étape « Vérifier et envoyer », avec un lien pour corriger chaque étape. À partir de deux étapes" + (c.etapes.length < 2 ? " : ce questionnaire n'en a qu'une." : "."));
    html += champCase("c.envoi.autreReponse", "Proposer d'envoyer une autre réponse", !!c.envoi.autreReponse);
    html += champCase("c.envoi.indiceEtapes", "Prévenir quand des étapes sont masquées par leurs conditions", c.envoi.indiceEtapes !== false, "Affiche « Les étapes qui ne correspondent pas à vos réponses ne sont pas affichées. » au-dessus du bouton d'envoi, quand la dernière étape visible n'est pas la dernière du questionnaire.");
    c.score = c.score || {};
    // Le score n'est plus proposé à la création. Un questionnaire qui l'a déjà activé garde ses réglages, modifiables ici.
    if (c.score.actif) {
      html += "<h2 class=\"fr-h5 ed-section-titre\">Score</h2>";
      html += "<p class=\"fr-text--sm\">Ce questionnaire calcule un score : des points par réponse (réglés question par question), additionnés à l'envoi pour les questions affichées. Décochez pour le retirer.</p>";
      html += champCase("c.score.actif", "Calculer un score", true);
      html += champTexte("c.score.colonne", "Colonne qui reçoit le score", c.score.colonne || "Score", { aide: "Colonne numérique de la table des réponses, créée à l'enregistrement si elle n'existe pas." });
      html += champCase("c.score.afficher", "Montrer le score à la personne après l'envoi", !!c.score.afficher);
      html += champTexte("c.score.message", "Message du score", c.score.message || "Votre score : {score} sur {max}.", { aide: "{score} et {max} sont remplacés par les valeurs calculées." });
    }
    c.ouverture = c.ouverture || {};
    html += "<h2 class=\"fr-h5 ed-section-titre\">Période de réponse</h2>";
    html += "<p class=\"fr-text--sm\">Facultatif. Avant l'ouverture ou après la clôture, la page n'affiche qu'un message et n'envoie rien. Ce contrôle se fait dans le navigateur : il guide les personnes, il n'empêche pas un envoi fabriqué à la main. Pour savoir quelles réponses sont arrivées dans la période, activez le numéro de dépôt ci-dessous ; pour une limite stricte, dépubliez le formulaire Grist à la clôture.</p>";
    html += champTexte("c.ouverture.debut", "Réponses acceptées à partir du (facultatif)", c.ouverture.debut || "", { type: "datetime-local" });
    html += champTexte("c.ouverture.fin", "Réponses acceptées jusqu'au (facultatif)", c.ouverture.fin || "", { type: "datetime-local", aide: "Date et heure de clôture, heure de l'appareil de la personne qui répond." });
    html += champTexte("c.ouverture.messageApres", "Message après la clôture (facultatif)", c.ouverture.messageApres || "", { multiligne: true, lignes: 2, aide: "Par défaut : « Les réponses étaient acceptées jusqu'au … »." });
    c.depot = c.depot || {};
    html += "<h2 class=\"fr-h5 ed-section-titre\">Numéro de dépôt et date de réception</h2>";
    html += "<p class=\"fr-text--sm\">Facultatif. Grist attribue à chaque réponse un numéro unique et note la date de réception à son horloge (la personne ne peut pas la modifier). La personne reçoit un accusé de réception avec ce numéro, à imprimer ou enregistrer en PDF. Avec une période de réponse, une colonne indique aussi si la réponse est arrivée dans la période : Grist ne sait pas refuser une réponse selon la date, elle est donc enregistrée et marquée, à vous de ne compter que les réponses dans la période.</p>";
    html += champCase("c.depot.actif", "Numéroter les dépôts et dater leur réception", !!c.depot.actif, "Crée les colonnes Depot_numero et Recu_le (et Dans_periode si une période est réglée) à l'enregistrement.");
    html += champTexte("c.depot.prefixe", "Début du numéro", c.depot.prefixe || "D", { aide: "Lettres, chiffres et tirets, 10 caractères au plus. Exemple : D-00042." });
    html += champCase("c.depot.recapitulatif", "Joindre à l'accusé le récapitulatif des réponses", c.depot.recapitulatif !== false, "Les tableaux de choix et les blocs répétables ne sont pas détaillés.");
    html += "<h2 class=\"fr-h5 ed-section-titre\">Données personnelles</h2>";
    html += champTexte("c.mentionsDonnees", "Mentions sur le traitement des données", c.mentionsDonnees || "", {
      multiligne: true, lignes: 5,
      aide: "Affichées sous le formulaire : finalité, responsable, durée de conservation, droits et contact."
    });
    html += "</div>";
    $("#vue").innerHTML = html;
  }

  /* ---------- Vue « En-tête et pied » ---------- */

  // Anciennes configurations : « entete » devient « page » (réglages communs aux outils).
  function migrerPage(c) {
    if (c.page) { return c.page; }
    var e = c.entete || {};
    c.page = {
      marque: e.marque !== undefined ? e.marque : "République\nfrançaise",
      titre: e.service || "", sousTitre: e.sousTitre || "",
      boutons: [], pied: { texte: e.piedDePage || "", accessibilite: "non conforme" }
    };
    delete c.entete;
    return c.page;
  }

  function afficherPage() {
    var z = document.createElement("div");
    z.className = "ed-panneau ed-textes";
    $("#vue").innerHTML = "";
    $("#vue").appendChild(z);
    window.PageEditeur.monter(z, migrerPage(E.config), function () { marquerModifie(true); });
  }

  /* ---------- Vue « Aperçu » ---------- */

  async function chargerRefValues() {
    for (var i = 0; i < E.colonnes.length; i++) {
      var c = E.colonnes[i];
      var fam = M.famille(c.type);
      if ((fam !== "ref" && fam !== "ref_multiple") || E.refValues[c.colId]) { continue; }
      try {
        var tableLiee = c.type.split(":")[1];
        var donnees = await grist.docApi.fetchTable(tableLiee);
        var colVisible = (E.toutesColonnesDoc || []).find(function (x) { return x.id === c.visibleCol; });
        var cle = colVisible ? colVisible.colId : "id";
        E.refValues[c.colId] = (donnees.id || []).map(function (id, k) { return [id, cle === "id" ? id : donnees[cle][k]]; })
          .filter(function (r) { return r[1] !== null && r[1] !== ""; });
      } catch (e) {
        E.refValues[c.colId] = [];
      }
    }
  }

  function champsPourRendu() {
    var champs = {};
    E.colonnes.forEach(function (c) {
      champs[c.colId] = {
        type: c.type,
        choix: E.choixModifies[c.colId] || json(c.widgetOptions, {}).choices || [],
        refValues: E.refValues[c.colId] || []
      };
    });
    return champs;
  }

  async function afficherApercu() {
    $("#vue").innerHTML = "<div class=\"fr-notice fr-notice--info fr-mb-2w\"><div class=\"fr-container\"><div class=\"fr-notice__body\">" +
      "<p class=\"fr-notice__title\">Aperçu interactif : la logique conditionnelle fonctionne, rien n'est enregistré.</p></div></div></div>" +
      "<div class=\"fr-checkbox-group fr-checkbox-group--sm fr-mb-2w\"><input type=\"checkbox\" id=\"apercu-passer\" data-action=\"apercu-passer\"" + (E.apercuPasser === false ? "" : " checked") + ">" +
      "<label class=\"fr-label\" for=\"apercu-passer\">Passer les champs obligatoires" +
      "<span class=\"fr-hint-text\">Avancer d'une étape sans renseigner les champs obligatoires. Décochez pour tester les messages d'erreur.</span></label></div>" +
      "<div class=\"ed-apercu\" id=\"apercu\"></div>";
    if (!E.toutesColonnesDoc) {
      E.toutesColonnesDoc = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Tables_column"));
    }
    await chargerRefValues();
    R.monter($("#apercu"), { config: E.config, champs: champsPourRendu(), places: placesPourRendu(), apercu: true, passerObligatoires: E.apercuPasser !== false });
  }

  /* ---------- Vue « Publication » ---------- */

  function lienPublic() {
    var lien = E.config.publication && E.config.publication.lienGrist;
    if (!lien) { return null; }
    var u = new URL("formulaire.html", location.href);
    u.search = "?grist=" + encodeURIComponent(lien);
    return u.href;
  }

  function afficherPublication() {
    var pub = E.config.publication || {};
    var lien = lienPublic();
    var html = "<div class=\"ed-panneau ed-textes\">";
    html += "<h2 class=\"fr-h5\">1. Publier le formulaire Grist (une seule fois)</h2>" +
      "<p class=\"fr-text--sm\">Un clic crée le formulaire Grist sur la table « " + esc(E.tableId) + " » (champs du questionnaire) et le publie. Il reste à copier son lien, une seule fois.</p>" +
      "<button type=\"button\" class=\"fr-btn fr-btn--sm fr-btn--secondary\" data-action=\"creer-formulaire\">Créer et publier le formulaire Grist</button>" +
      "<div id=\"creation-formulaire\" class=\"fr-mt-1w fr-text--sm\" aria-live=\"polite\"></div>" +
      "<details class=\"fr-mt-2w\"><summary class=\"fr-text--sm\">Ou le faire à la main dans Grist</summary><ol class=\"fr-text--sm\">" +
      "<li>Dans Grist : <strong>Ajouter</strong> › <strong>Ajouter une page</strong> › <strong>Formulaire</strong>, sur la table « " + esc(E.tableId) + " ».</li>" +
      "<li>Cliquez sur <strong>Publier</strong>, puis sur <strong>Partager</strong>, et copiez le lien.</li>" +
      "<li>Ne diffusez pas ce lien Grist : il ne connaît pas la logique conditionnelle. Diffusez le lien DSFR (point 3).</li>" +
      "</ol></details>" +
      "<p class=\"fr-text--sm\">Ne diffusez pas le lien Grist du formulaire : il ne connaît pas la logique conditionnelle. Diffusez le lien DSFR (point 3).</p>";
    html += "<h2 class=\"fr-h5 ed-section-titre\">2. Connecter le formulaire publié</h2>";
    html += "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"lien-grist\">Lien du formulaire Grist publié" +
      "<span class=\"fr-hint-text\">Exemple : https://grist.numerique.gouv.fr/o/organisation/forms/…/7</span></label>" +
      "<input class=\"fr-input\" type=\"url\" id=\"lien-grist\" value=\"" + esc(pub.lienGrist || "") + "\"></div>";
    html += "<button type=\"button\" class=\"fr-btn fr-icon-link fr-btn--icon-left\" data-action=\"connecter\">Vérifier et connecter</button>";
    html += "<div id=\"controles\" class=\"fr-mt-2w\" aria-live=\"polite\"></div>";
    html += "<h2 class=\"fr-h5 ed-section-titre\">3. Lien à diffuser</h2>";
    if (lien) {
      var iframe = "<iframe src=\"" + lien + "&integre=1\" title=\"" + esc(E.config.titre || "Questionnaire") +
        "\" style=\"width:100%;height:900px;border:0\"></iframe>";
      html += "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"lien-public\">Lien public du questionnaire DSFR</label>" +
        "<input class=\"fr-input ed-code\" type=\"text\" readonly id=\"lien-public\" value=\"" + esc(lien) + "\"></div>" +
        "<ul class=\"fr-btns-group fr-btns-group--inline fr-btns-group--sm\">" +
        "<li><button type=\"button\" class=\"fr-btn fr-btn--secondary\" data-action=\"copier\" data-cible=\"lien-public\">Copier le lien</button></li>" +
        "<li><a class=\"fr-btn fr-btn--tertiary\" href=\"" + esc(lien) + "\" target=\"_blank\" rel=\"noopener\" title=\"Ouvrir le questionnaire - nouvelle fenêtre\">Ouvrir le questionnaire</a></li></ul>" +
        "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"code-integration\">Code d'intégration (iframe, sans en-tête ni pied de page)</label>" +
        "<textarea class=\"fr-input ed-code\" readonly rows=\"3\" id=\"code-integration\">" + esc(iframe) + "</textarea></div>";
    } else {
      html += "<p class=\"fr-text--sm\">Le lien apparaîtra ici une fois le formulaire connecté.</p>";
    }
    html += "<div class=\"fr-callout fr-mt-3w\"><h3 class=\"fr-callout__title\">Public ou réservé ?</h3><p class=\"fr-callout__text fr-text--sm\">Le lien ci-dessus est public : toute personne qui l'a peut répondre, sans compte. Pour un questionnaire interne, ne le diffusez pas : invitez les personnes dans le document Grist (<strong>Partager</strong>, rôle Éditeur) et envoyez-leur l'adresse de la page Grist qui contient le formulaire.</p></div>";
    html += "</div>";
    $("#vue").innerHTML = html;
    if (lien) { signalerChampsAbsents(); }
    if (window.PageEditeur.placerAlerte) { window.PageEditeur.placerAlerte($("#vue"), migrerPage(E.config), function () { E.vue = "page"; afficher(); }); }
  }

  // Crée (ou complète) le formulaire Grist publié sur la table du questionnaire : champs du questionnaire, partage public.
  function idHasard() { return Math.random().toString(36).slice(2, 10); }
  async function creerFormulaireGrist() {
    var zone = $("#creation-formulaire");
    function dire(t) { if (zone) { zone.textContent = t; } }
    try {
      dire("Création du formulaire…");
      var G = grist.docApi;
      var lg = async function (t) { return colonnesEnLignes(await G.fetchTable(t)); };
      var sections = await lg("_grist_Views_section");
      var form = sections.filter(function (x) { return x.tableRef === E.tableRef && x.parentKey === "form"; })[0];
      var vueId, secId, neuf = !form;
      if (form) { vueId = form.parentId; secId = form.id; }
      else {
        var v = (await G.applyUserActions([["CreateViewSection", E.tableRef, 0, "form", null, null]])).retValues[0];
        vueId = v.viewRef; secId = v.sectionRef;
        await G.applyUserActions([["UpdateRecord", "_grist_Views", vueId, { name: "Formulaire : " + (E.config.titre || E.tableId) }]]);
      }
      var cols = await lg("_grist_Tables_column");
      var utilisees = colonnesUtilisees();
      var voulues = cols.filter(function (c) {
        if (c.parentId !== E.tableRef) { return false; }
        if (c.colId === M.NOM_COLONNE_CONFIG) { return true; }
        if (colonnesCompagnes()[c.colId]) { return true; }
        return !!utilisees[c.colId] && !estFormule(c);
      });
      var champs = (await lg("_grist_Views_section_field")).filter(function (f) { return f.parentId === secId; });
      var presentes = {}; champs.forEach(function (f) { presentes[f.colRef] = true; });
      var ajouts = voulues.filter(function (c) { return !presentes[c.id]; });
      if (neuf) { champs.forEach(function (f) { if (!voulues.some(function (c) { return c.id === f.colRef; })) { ajouts.push({ retirer: f.id }); } }); }
      var acts = [];
      ajouts.forEach(function (c, k) {
        if (c.retirer) { acts.push(["RemoveRecord", "_grist_Views_section_field", c.retirer]); }
        else { acts.push(["AddRecord", "_grist_Views_section_field", null, { parentId: secId, colRef: c.id, parentPos: 100 + k }]); }
      });
      if (acts.length) { await G.applyUserActions(acts); }
      if (neuf) {
        champs = (await lg("_grist_Views_section_field")).filter(function (f) { return f.parentId === secId; });
        var feuilles = champs.map(function (f) { return { id: idHasard(), type: "Field", leaf: f.id }; });
        await G.applyUserActions([["UpdateRecord", "_grist_Views_section", secId, { layoutSpec: JSON.stringify({ id: idHasard(), type: "Layout", children: [
          { id: idHasard(), type: "Paragraph", text: "# **" + (E.config.titre || "Formulaire") + "**", alignment: "center" },
          { id: idHasard(), type: "Paragraph", text: "Formulaire technique : diffusez plutôt le lien du questionnaire DSFR.", alignment: "center" },
          { id: idHasard(), type: "Section", children: feuilles },
          { id: idHasard(), type: "Submit" }] }) }]]);
      }
      var page = (await lg("_grist_Pages")).filter(function (p) { return p.viewRef === vueId; })[0];
      var partage = page && page.shareRef ? (await lg("_grist_Shares")).filter(function (x) { return x.id === page.shareRef; })[0] : null;
      if (!partage) {
        var lienId = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
        var sid = (await G.applyUserActions([["AddRecord", "_grist_Shares", null, { linkId: lienId, options: JSON.stringify({ publish: true }) }]])).retValues[0];
        await G.applyUserActions([["UpdateRecord", "_grist_Pages", page.id, { shareRef: sid }], ["UpdateRecord", "_grist_Views_section", secId, { shareOptions: JSON.stringify({ form: true, publish: true }) }]]);
      }
      dire(neuf ? "Formulaire créé et publié. Dans Grist, ouvrez sa page, cliquez sur Partager puis Copier le lien, et collez le lien au point 2." : "Formulaire mis à jour. Son lien est inchangé.");
    } catch (e) { dire("Création impossible : " + ((e && e.message) || e) + " (réservé aux propriétaires du document)."); }
  }

  // Colonnes du questionnaire qui ne font pas partie du formulaire Grist publié : leurs réponses seraient perdues.
  async function signalerChampsAbsents() {
    try {
      var cible = M.analyserLienGrist(E.config.publication.lienGrist);
      if (!cible) { return; }
      var champs = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Views_section_field"))
        .filter(function (f) { return f.parentId === cible.section; });
      var presentes = {};
      champs.forEach(function (f) { presentes[f.colRef] = true; });
      var utilisees = colonnesUtilisees();
      var absents = E.toutesColonnes.filter(function (c) { return utilisees[c.colId] && !estFormule(c) && !presentes[c.id]; });
      var zone = $("#controles");
      if (absents.length && zone && E.vue === "publication") {
        zone.innerHTML = "<div class=\"fr-alert fr-alert--warning fr-alert--sm\"><p>" + absents.length + " colonne(s) du questionnaire ne sont pas dans le formulaire Grist publié, leurs réponses ne seraient pas gardées : " +
          absents.map(function (c) { return esc(c.colId); }).join(", ") + ". Cliquez sur « Vérifier et connecter » pour les y ajouter.</p></div>";
      }
    } catch (e) { /* vérification facultative */ }
  }

  function afficherJson() {
    var html = "<div class=\"ed-panneau ed-textes\">";
    html += "<h2 class=\"fr-h5\">Export et import de la configuration</h2>" +
      "<p class=\"fr-text--sm\">Copiez ce texte pour réutiliser la structure dans un autre document. Il ne contient aucune réponse.</p>" +
      "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"config-json\">Configuration (JSON)</label>" +
      "<textarea class=\"fr-input ed-code\" rows=\"6\" id=\"config-json\">" + esc(JSON.stringify(E.config, null, 2)) + "</textarea></div>" +
      "<ul class=\"fr-btns-group fr-btns-group--inline fr-btns-group--sm\">" +
      "<li><button type=\"button\" class=\"fr-btn fr-btn--secondary\" data-action=\"copier\" data-cible=\"config-json\">Copier</button></li>" +
      "<li><button type=\"button\" class=\"fr-btn fr-btn--tertiary\" data-action=\"importer\">Remplacer par le texte ci-dessus</button></li></ul>";
    html += "</div>";
    $("#vue").innerHTML = html;
  }

  async function connecter() {
    var zone = $("#controles");
    var lien = $("#lien-grist").value.trim();
    var cible = M.analyserLienGrist(lien);
    var lignes = [];
    function rendre(type) {
      zone.innerHTML = "<div class=\"fr-alert fr-alert--" + type + " fr-alert--sm\"><ul class=\"ed-controles\">" +
        lignes.map(function (l) { return "<li>" + l + "</li>"; }).join("") + "</ul></div>";
    }
    if (!cible) {
      lignes.push("Ce lien n'est pas un lien de formulaire Grist publié (il doit contenir « /forms/ »).");
      return rendre("error");
    }
    try {
      var sections = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Views_section"));
      var section = sections.find(function (s) { return s.id === cible.section; });
      if (!section || section.parentKey !== "form") {
        lignes.push("Ce formulaire n'existe pas dans ce document. Vérifiez que vous avez copié le lien du bon document.");
        return rendre("error");
      }
      if (section.tableRef !== E.tableRef) {
        lignes.push("Ce formulaire porte sur une autre table. Il doit porter sur la table « " + esc(E.tableId) + " ».");
        return rendre("error");
      }
      lignes.push("Formulaire trouvé sur la table « " + esc(E.tableId) + " ».");
      if (!json(section.shareOptions, {}).publish) {
        lignes.push("Le formulaire n'est pas publié : cliquez sur « Publier » dans la page du formulaire Grist.");
        return rendre("error");
      }
      lignes.push("Formulaire publié.");

      var publicationAvant = E.config.publication;
      E.config.publication = { lienGrist: lien };
      await enregistrer(true);

      // La colonne de configuration et les colonnes de référence doivent faire partie
      // du formulaire publié pour être lisibles à travers le lien de partage.
      var champsSection = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Views_section_field"))
        .filter(function (f) { return f.parentId === cible.section; });
      var presentes = {};
      champsSection.forEach(function (f) { presentes[f.colRef] = true; });
      var utilisees = colonnesUtilisees();
      var aAjouter = E.toutesColonnes.filter(function (c) {
        if (presentes[c.id]) { return false; }
        if (c.colId === M.NOM_COLONNE_CONFIG) { return true; }
        if (colonnesCompagnes()[c.colId]) { return true; }
        return !!utilisees[c.colId] && !estFormule(c);
      });
      if (aAjouter.length) {
        await grist.docApi.applyUserActions(aAjouter.map(function (c, k) {
          return ["AddRecord", "_grist_Views_section_field", null, { parentId: cible.section, colRef: c.id, parentPos: 1000 + k }];
        }));
        lignes.push("Colonnes ajoutées au formulaire publié : " + aAjouter.map(function (c) { return esc(c.colId); }).join(", ") + ".");
      }

      // Test réel, comme le ferait un visiteur anonyme.
      var reponse = await fetch(cible.base + "/forms/" + cible.section);
      if (!reponse.ok) {
        // Lien refusé : on ne garde pas un lien à diffuser qui ne marche pas.
        E.config.publication = publicationAvant;
        await enregistrer(true);
        lignes.push("Le formulaire n'est pas lisible publiquement (erreur " + reponse.status + "). " +
          "Copiez le lien donné par le bouton « Partager » de la page du formulaire Grist publié.");
        return rendre("error");
      }
      var form = await reponse.json();
      var champConfig = Object.values(form.formFieldsById).find(function (f) { return f.colId === M.NOM_COLONNE_CONFIG; });
      var lue = champConfig && json(champConfig.description, null);
      if (!lue || lue.majLe !== E.config.majLe) {
        lignes.push("La configuration n'est pas encore lisible à travers le lien public. Réessayez dans quelques secondes.");
        return rendre("warning");
      }
      lignes.push("Configuration lisible à travers le lien public : le questionnaire DSFR est prêt.");
      rendre("success");
      afficherPublication();
      $("#controles").innerHTML = zone.innerHTML;
    } catch (e) {
      lignes.push("Erreur : " + esc(e.message || e));
      rendre("error");
    }
  }

  /* ---------- Enregistrement ---------- */

  async function enregistrer(silencieux) {
    var problemes = M.verifierConfig(E.config);
    var bouton = $("#enregistrer");
    bouton.disabled = true;
    try {
      // 1. Créer les nouvelles colonnes.
      var nouvelles = toutesQuestions().map(function (o) { return o.element; }).filter(function (el) { return el.aCreer; });
      if (nouvelles.length) {
        var res = await grist.docApi.applyUserActions(nouvelles.map(function (el) {
          var info = { type: el.aCreer.type, label: el.libelle || "Question", isFormula: false };
          if (el.choix && el.choix.length) {
            var lesChoix = el.choix.slice();
            var libAutre = el.libelleAutre || M.LIBELLE_AUTRE;
            if (el.autre && lesChoix.indexOf(libAutre) < 0) { lesChoix.push(libAutre); }
            info.widgetOptions = JSON.stringify({ choices: lesChoix });
          }
          if (el.affichage === "lien") { info.widgetOptions = JSON.stringify({ widget: "HyperLink" }); }
          return ["AddColumn", E.tableId, sanitizerColId(el.colonneVoulue || el.libelle), info];
        }));
        nouvelles.forEach(function (el, i) {
          el.colonne = res.retValues[i].colId;
          noterColonneCreee(el.colonne);
          el.type = el.aCreer.type;
          delete el.aCreer;
          delete el.colonneVoulue;
        });
      }

      // 1b. Colonnes compagnes : précision du choix « Autre » et une colonne de choix par ligne de tableau.
      var compagnes = [];
      toutesQuestions().forEach(function (o) {
        if (o.element.autre && o.element.colonne && !o.element.colonneAutre) { compagnes.push({ el: o.element }); }
      });
      M.elementsOrdonnes(E.config).forEach(function (o) {
        if (o.element.genre !== "matrice") { return; }
        (o.element.lignes || []).forEach(function (l) { if (!l.colonne) { compagnes.push({ m: o.element, l: l }); } });
      });
      if (compagnes.length) {
        var resC = await grist.docApi.applyUserActions(compagnes.map(function (c) {
          if (c.el) {
            var nomQ = c.el.libelle || "Question";
            return ["AddColumn", E.tableId, sanitizerColId(nomQ + " precision"), { type: "Text", label: nomQ + " (précision)", isFormula: false }];
          }
          var nomM = (c.m.libelle || "Tableau") + " - " + c.l.libelle;
          return ["AddColumn", E.tableId, sanitizerColId(nomM), { type: "Choice", label: nomM, isFormula: false, widgetOptions: JSON.stringify({ choices: c.m.colonnesChoix || [] }) }];
        }));
        compagnes.forEach(function (c, i) {
          noterColonneCreee(resC.retValues[i].colId);
          if (c.el) { c.el.colonneAutre = resC.retValues[i].colId; } else { c.l.colonne = resC.retValues[i].colId; }
        });
      }

      // 1b-bis. Blocs répétables : une colonne par champ et par répétition (jusqu'au maximum).
      var reps = [];
      M.elementsOrdonnes(E.config).forEach(function (o) {
        var g = o.element;
        if (g.genre !== "repetable") { return; }
        g.colonnes = g.colonnes || {};
        (g.champs || []).forEach(function (c) {
          var liste = g.colonnes[c.id] = g.colonnes[c.id] || [];
          for (var k = 1; k <= M.maxRepetable(g); k++) { if (!liste[k - 1]) { reps.push({ g: g, c: c, k: k }); } }
        });
      });
      if (reps.length) {
        var resR = await grist.docApi.applyUserActions(reps.map(function (r) {
          var nomR = M.nomColonneRepetition(r.g, r.c, r.k);
          var infoR = { type: r.c.type || "Text", label: nomR, isFormula: false };
          if (r.c.choix && r.c.choix.length) { infoR.widgetOptions = JSON.stringify({ choices: r.c.choix.slice() }); }
          if (r.c.affichage === "lien") { infoR.widgetOptions = JSON.stringify({ widget: "HyperLink" }); }
          return ["AddColumn", E.tableId, sanitizerColId(nomR), infoR];
        }));
        reps.forEach(function (r, i) {
          var idCol = resR.retValues[i].colId;
          r.g.colonnes[r.c.id][r.k - 1] = idCol;
          noterColonneCreee(idCol);
        });
      }

      // 1b-ter. Adresse, établissement : une colonne par information à garder.
      var liees = [];
      M.elementsOrdonnes(E.config).forEach(function (o) {
        var q = o.element;
        if (q.genre !== "question") { return; }
        Object.keys(q.remplit || {}).forEach(function (k) { if (!q.remplit[k]) { liees.push({ q: q, k: k }); } });
      });
      if (liees.length) {
        var resL = await grist.docApi.applyUserActions(liees.map(function (l) {
          return ["AddColumn", E.tableId, sanitizerColId(M.nomColonneLiee(l.q, l.k)),
            { type: M.typeColonneLiee(l.k), label: M.nomColonneLiee(l.q, l.k), isFormula: false }];
        }));
        liees.forEach(function (l, i) { var idCol = resL.retValues[i].colId; l.q.remplit[l.k] = idCol; noterColonneCreee(idCol); });
      }

      // 1c. Les choix des colonnes existantes suivent le tableau (colonnes) et l'option « Autre ».
      M.elementsOrdonnes(E.config).forEach(function (o) {
        var el = o.element;
        if (el.genre === "matrice") {
          (el.lignes || []).forEach(function (l) {
            var cc = colonne(l.colonne);
            if (cc && JSON.stringify(json(cc.widgetOptions, {}).choices || []) !== JSON.stringify(el.colonnesChoix || [])) {
              E.choixModifies[l.colonne] = (el.colonnesChoix || []).slice();
            }
          });
        } else if (el.genre === "question" && el.autre && el.colonne && colonne(el.colonne)) {
          var libA = el.libelleAutre || M.LIBELLE_AUTRE;
          var base = (E.choixModifies[el.colonne] || json(colonne(el.colonne).widgetOptions, {}).choices || []).filter(function (x) { return x !== libA; });
          E.choixModifies[el.colonne] = base.concat([libA]);
        }
      });

      // 2. Mettre à jour les listes de choix modifiées.
      var actions = [];
      Object.keys(E.choixModifies).forEach(function (colId) {
        var c = colonne(colId);
        if (!c) { return; }
        var opts = json(c.widgetOptions, {});
        opts.choices = E.choixModifies[colId];
        actions.push(["ModifyColumn", E.tableId, colId, { widgetOptions: JSON.stringify(opts) }]);
      });

      // 3. Garder un instantané du type et des choix dans la configuration (secours).
      toutesQuestions().forEach(function (o) {
        var el = o.element;
        el.type = typeElement(el);
        var ch = choixElement(el);
        if (ch.length) { el.choix = ch; } else { delete el.choix; }
      });

      // 3b. Colonne du score, créée si elle manque.
      var sc = E.config.score;
      if (sc && sc.actif && sc.colonne && !colonne(sc.colonne)) {
        var resS = await grist.docApi.applyUserActions([["AddColumn", E.tableId, sanitizerColId(sc.colonne), { type: "Numeric", label: sc.colonne, isFormula: false }]]);
        sc.colonne = resS.retValues[0].colId;
        noterColonneCreee(sc.colonne);
        await chargerMeta();
      }

      // 3b bis. Suivi des dépôts : colonnes remplies par Grist (numéro, date de réception, dans la période).
      var dp = E.config.depot;
      if (dp && dp.actif) {
        dp.prefixe = String(dp.prefixe || "D").replace(/[^A-Za-z0-9-]/g, "").slice(0, 10) || "D";
        var existe = function (id) { return E.toutesColonnes.some(function (c) { return c.colId === id; }); };
        var acts = [];
        var fNum = "\"{}-{:05d}\".format(\"" + dp.prefixe + "\", $id)";
        if (existe(COLONNES_DEPOT.numero)) { acts.push(["ModifyColumn", E.tableId, COLONNES_DEPOT.numero, { formula: fNum, isFormula: true }]); }
        else { acts.push(["AddColumn", E.tableId, COLONNES_DEPOT.numero, { type: "Text", label: "Numéro de dépôt", isFormula: true, formula: fNum }]); noterColonneCreee(COLONNES_DEPOT.numero); }
        if (!existe(COLONNES_DEPOT.recu)) {
          acts.push(["AddColumn", E.tableId, COLONNES_DEPOT.recu, { type: "DateTime:Europe/Paris", label: "Reçue le", isFormula: false, formula: "NOW()" }]);
          noterColonneCreee(COLONNES_DEPOT.recu);
        }
        var deb = epochParis((E.config.ouverture || {}).debut), fin = epochParis((E.config.ouverture || {}).fin);
        if (deb !== null || fin !== null) {
          var cond = ["$Recu_le is not None"];
          if (deb !== null) { cond.push("$Recu_le.timestamp() >= " + deb); }
          if (fin !== null) { cond.push("$Recu_le.timestamp() <= " + fin); }
          var fPer = cond.join(" and ");
          if (existe(COLONNES_DEPOT.periode)) { acts.push(["ModifyColumn", E.tableId, COLONNES_DEPOT.periode, { formula: fPer, isFormula: true }]); }
          else { acts.push(["AddColumn", E.tableId, COLONNES_DEPOT.periode, { type: "Bool", label: "Reçue dans la période", isFormula: true, formula: fPer }]); noterColonneCreee(COLONNES_DEPOT.periode); }
        }
        await grist.docApi.applyUserActions(acts);
        await chargerMeta();
      }

      // 3b ter. Places limitées : table Places, colonne Inscription et lien lu par le formulaire public.
      if (window.PlacesLab.limitees(E.config).length || Object.keys(E.places || {}).length) {
        await window.PlacesLab.installer(grist.docApi, E.tableId, E.config, E.toutesColonnes);
        await chargerMeta();
        await chargerPlaces();
        var cibleP = E.config.publication && E.config.publication.lienGrist && M.analyserLienGrist(E.config.publication.lienGrist), colP = E.toutesColonnes.find(function (c) { return c.colId === window.PlacesLab.COL_LIEN; });
        if (cibleP && colP && window.PlacesLab.limitees(E.config).length) {
          var chP = colonnesEnLignes(await grist.docApi.fetchTable("_grist_Views_section_field"));
          if (!chP.some(function (f) { return f.parentId === cibleP.section && f.colRef === colP.id; })) {
            await grist.docApi.applyUserActions([["AddRecord", "_grist_Views_section_field", null, { parentId: cibleP.section, colRef: colP.id, parentPos: 2000 }]]);
          }
        }
      }

      // 3c. Compteur de visites du document (table Visites) : le formulaire public n'a pas accès au document,
      //     le lien du compteur voyage donc avec la configuration du questionnaire.
      if (window.VisitesLab) {
        var rv = await window.VisitesLab.lireReglages();
        if (rv && rv.lien) { E.config.visites = { lien: rv.lien }; } else { delete E.config.visites; }
      }

      // 4. Écrire la configuration dans la description de la colonne technique.
      migrerPage(E.config);
      E.config.version = M.VERSION;
      E.config.majLe = new Date().toISOString();
      if (!E.colConfig) {
        actions.push(["AddColumn", E.tableId, M.NOM_COLONNE_CONFIG, { type: "Text", label: M.NOM_COLONNE_CONFIG }]);
      }
      actions.push(["ModifyColumn", E.tableId, M.NOM_COLONNE_CONFIG, { description: JSON.stringify(E.config) }]);
      await grist.docApi.applyUserActions(actions);

      E.choixModifies = {};
      await chargerMeta();
      E.toutesColonnesDoc = null;
      var sansColonne = questionsSansColonne();
      if (sansColonne.length) {
        marquerModifie(true);
        message("error", "Enregistrement incomplet : " + sansColonne.length + " question(s) pointent vers une colonne absente de la table « " + E.tableId +
          " » (" + sansColonne.join(", ") + "). Leurs réponses ne seraient pas gardées. Choisissez une colonne existante pour chacune, ou recréez la question.");
        return;
      }
      marquerModifie(false);
      if (problemes.length) {
        message("warning", "Enregistré, mais à vérifier : " + problemes.join(" "));
      } else if (!silencieux) {
        message("success", "Questionnaire enregistré.");
      }
      if (E.vue === "questions") { afficherQuestions(); }
    } catch (e) {
      message("error", "Échec de l'enregistrement : " + (e.message || e));
      throw e;
    } finally {
      bouton.disabled = false;
    }
  }

  /* ---------- Actions de structure ---------- */

  function deplacer(liste, objet, sens) {
    var i = liste.indexOf(objet);
    var j = i + sens;
    if (i < 0 || j < 0 || j >= liste.length) { return false; }
    liste.splice(i, 1);
    liste.splice(j, 0, objet);
    return true;
  }

  // Copie d'un élément, placée juste après l'original. Une question copiée aura sa propre colonne, créée à l'enregistrement :
  // deux questions n'écrivent jamais dans la même colonne. Les conditions sont reprises ; celles des autres éléments continuent
  // de viser l'original.
  function dupliquerElement(id) {
    var etape = etapeDeLElement(id), el = M.trouverElement(E.config, id);
    if (!etape || !el) { return false; }
    var c = JSON.parse(JSON.stringify(el));
    c.id = M.nouvelId({ question: "q", matrice: "m", repetable: "r", media: "i" }[c.genre] || "t");
    if (c.libelle) { c.libelle += " (copie)"; }
    if (c.genre === "question") {
      var col = el.colonne ? colonne(el.colonne) : null, type = (el.aCreer && el.aCreer.type) || el.type || (col && col.type) || "Text";
      if (!c.choix && el.colonne && /^Choice/.test(type) && col) { try { c.choix = (JSON.parse(col.widgetOptions || "{}").choices || []).slice(); } catch (e) { /* liste vide */ } }
      c.colonne = null; c.type = type; c.aCreer = { type: type };
      delete c.colonneVoulue; delete c.colonneAutre; delete c.remplit; delete c.placesLignes;
    } else if (c.genre === "matrice") {
      (c.lignes || []).forEach(function (l) { l.id = M.nouvelId("l"); l.colonne = null; });
    } else if (c.genre === "repetable") {
      (c.champs || []).forEach(function (x) { x.id = M.nouvelId("c"); });
      c.colonnes = {};
    }
    etape.elements.splice(etape.elements.indexOf(el) + 1, 0, c);
    E.selection = { type: "element", id: c.id };
    message("info", c.genre === "question" || c.genre === "matrice" || c.genre === "repetable" ? "Copie ajoutée sous l'original. Ses réponses iront dans une nouvelle colonne, créée à l'enregistrement." : "Copie ajoutée sous l'original.");
    return true;
  }

  function deplacerElement(id, sens) {
    var etape = etapeDeLElement(id);
    var el = M.trouverElement(E.config, id);
    if (deplacer(etape.elements, el, sens)) { return; }
    // En bout d'étape : passer à l'étape voisine.
    var k = E.config.etapes.indexOf(etape) + sens;
    if (k < 0 || k >= E.config.etapes.length) { return; }
    etape.elements.splice(etape.elements.indexOf(el), 1);
    var voisine = E.config.etapes[k];
    voisine.elements = voisine.elements || [];
    if (sens < 0) { voisine.elements.push(el); } else { voisine.elements.unshift(el); }
  }

  function supprimerReferences(id) {
    // Les règles qui visaient l'élément supprimé sont retirées.
    function nettoyer(obj) {
      if (obj.condition && obj.condition.regles) {
        obj.condition.regles = obj.condition.regles.filter(function (r) { return r.element !== id && String(r.element).indexOf(id + "#") !== 0; });
        if (!obj.condition.regles.length) { obj.condition = null; }
      }
    }
    E.config.etapes.forEach(function (e) { nettoyer(e); (e.elements || []).forEach(nettoyer); });
  }

  // Place un nouvel élément dans l'étape : à la position demandée (mode Construction), sinon à la fin.
  function placerElement(etape, el, position) {
    etape.elements = etape.elements || [];
    var k = position === null || position === undefined || position === "" || isNaN(Number(position)) ? etape.elements.length : Math.max(0, Math.min(Number(position), etape.elements.length));
    etape.elements.splice(k, 0, el);
    E.insertion = null;
  }

  // Une liste dépendante : la colonne Grist reçoit l'ensemble des choix de toutes les listes.
  function majChoixLies(o) {
    if (!o.liee) { return; }
    var tous = [];
    Object.keys(o.liee.valeurs || {}).forEach(function (k) {
      o.liee.valeurs[k].forEach(function (c) { if (tous.indexOf(c) < 0) { tous.push(c); } });
    });
    if (!tous.length) { return; }
    o.choix = tous;
    if (o.colonne && !o.aCreer) { E.choixModifies[o.colonne] = tous; }
  }

  // Bloc répétable : mêmes champs, répétés de « min » à « max » fois ; une colonne Grist par champ et par répétition.
  function htmlReglagesRepetable(g) {
    var mini = Math.max(1, M.minRepetable(g)), maxi = M.maxRepetable(g);
    var html = "<div class=\"ed-rep\"><h2 class=\"fr-h5\">Bloc répétable</h2>";
    html += "<p class=\"fr-text--sm\">La personne répond une première fois, puis ajoute d'autres fois (autant que le maximum). " +
      "Chaque champ crée une colonne par répétition dans la table Grist, à l'enregistrement : <strong>" +
      ((g.champs || []).length * maxi) + " colonne(s)</strong> pour ce bloc.</p>";
    html += champTexte("libelle", "Titre du bloc", g.libelle || "");
    html += champTexte("aide", "Texte d'aide", g.aide || "");
    html += champTexte("libelleItem", "Nom d'une répétition", g.libelleItem || "", { aide: "Affiché avant le numéro : « Responsable 1 », « Responsable 2 »…" });
    html += "<div class=\"ed-deux\">" +
      champTexte("min", "Minimum de répétitions", String(mini), { type: "number" }) +
      champTexte("max", "Maximum de répétitions", String(maxi), { type: "number", aide: "Au plus " + M.MAX_REPETITIONS + "." }) + "</div>";
    html += "<h3 class=\"fr-h6\">Champs du bloc, l'un sous l'autre</h3><div class=\"ed-rep-liste\">";
    (g.champs || []).forEach(function (c, i) {
      var cle = TYPES_NOUVELLE_QUESTION.filter(function (t) { return t[0] === (c.type === "DateTime:Europe/Paris" ? "DateTime" : c.type) + "|" + c.affichage; })[0];
      var choix = c.type === "Choice" || c.type === "ChoiceList";
      html += "<div class=\"ed-rep-champ\" data-rep-champ=\"" + c.id + "\">" +
        "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"rep-lib-" + c.id + "\">Champ " + (i + 1) + "</label>" +
        "<input class=\"fr-input\" id=\"rep-lib-" + c.id + "\" data-prop=\"rep:" + c.id + ":libelle\" value=\"" + esc(c.libelle || "") + "\"></div>" +
        "<div class=\"fr-select-group\"><label class=\"fr-label\" for=\"rep-typ-" + c.id + "\">Type</label>" +
        "<select class=\"fr-select\" id=\"rep-typ-" + c.id + "\" data-prop=\"rep:" + c.id + ":type\">" +
        TYPES_NOUVELLE_QUESTION.map(function (t) {
          return "<option value=\"" + t[0] + "\"" + (cle && cle[0] === t[0] ? " selected" : "") + ">" + esc(t[1]) + "</option>";
        }).join("") + "</select></div>" +
        (choix ? "<div class=\"fr-input-group\"><label class=\"fr-label\" for=\"rep-cho-" + c.id + "\">Choix<span class=\"fr-hint-text\">Un par ligne.</span></label>" +
          "<textarea class=\"fr-input\" rows=\"3\" id=\"rep-cho-" + c.id + "\" data-prop=\"rep:" + c.id + ":choix\">" + esc((c.choix || []).join("\n")) + "</textarea></div>" : "") +
        "<div class=\"fr-checkbox-group fr-checkbox-group--sm\"><input type=\"checkbox\" id=\"rep-obl-" + c.id + "\" data-prop=\"rep:" + c.id + ":obligatoire\"" + (c.obligatoire ? " checked" : "") + ">" +
        "<label class=\"fr-label\" for=\"rep-obl-" + c.id + "\">Obligatoire</label></div>" +
        "<button type=\"button\" class=\"fr-btn fr-btn--tertiary fr-btn--sm fr-icon-delete-line fr-btn--icon-left\" data-action=\"rep-supprimer-champ\" data-id=\"" + g.id + "\" data-champ=\"" + c.id + "\">Retirer ce champ</button>" +
        "</div>";
    });
    html += "</div><div><button type=\"button\" class=\"fr-btn fr-btn--secondary fr-btn--sm fr-icon-add-line fr-btn--icon-left\" data-action=\"rep-ajouter-champ\" data-id=\"" + g.id + "\">Ajouter un champ</button></div>";
    html += "<details class=\"ed-avance\"><summary>Options avancées</summary>" +
      champTexte("prefixe", "Début du nom des colonnes", g.prefixe || "", { aide: "Colonnes créées : « " + (g.prefixe || g.libelle || "Bloc") + " 1 - " + ((g.champs || [])[0] || {}).libelle + " », … Sans effet sur les colonnes déjà créées." }) +
      champTexte("libelleAjout", "Texte du bouton d'ajout", g.libelleAjout || "") + "</details></div>";
    return html;
  }

  function ajouterQuestion(idEtape, valeur, position) {
    var etape = trouverEtape(idEtape);
    var el;
    if (valeur.indexOf("genre:") === 0) {
      var genre = valeur.slice(6);
      if (genre === "texte") {
        el = { id: M.nouvelId("t"), genre: "texte", style: "paragraphe", titre: "", texte: "", condition: null };
      } else if (genre === "matrice") {
        el = { id: M.nouvelId("m"), genre: "matrice", libelle: "Nouveau tableau", aide: "", obligatoire: false,
          lignes: [{ id: M.nouvelId("l"), libelle: "Ligne 1", colonne: null }, { id: M.nouvelId("l"), libelle: "Ligne 2", colonne: null }],
          colonnesChoix: ["Pas d'accord", "D'accord"], condition: null };
      } else if (genre === "repetable") {
        el = { id: M.nouvelId("r"), genre: "repetable", libelle: "Responsable légal", prefixe: "Responsable", libelleItem: "Responsable",
          aide: "", min: 1, max: 3, colonnes: {}, condition: null,
          champs: [
            { id: M.nouvelId("c"), libelle: "Nom", type: "Text", affichage: "court", obligatoire: true },
            { id: M.nouvelId("c"), libelle: "Prénom", type: "Text", affichage: "court", obligatoire: true }
          ] };
      } else {
        el = { id: M.nouvelId("i"), genre: "media", type: "image", adresse: "", titre: "", description: "", condition: null };
      }
      placerElement(etape, el, position);
      E.selection = { type: "element", id: el.id };
      return;
    } else if (valeur.indexOf("col:") === 0) {
      var c = colonne(valeur.slice(4));
      el = {
        id: M.nouvelId("q"), genre: "question", colonne: c.colId, libelle: c.label || c.colId,
        aide: c.description || "", obligatoire: false, type: c.type
      };
    } else {
      var p = valeur.slice(4).split("|");
      var typeGrist = p[0] === "DateTime" ? "DateTime:Europe/Paris" : p[0];
      el = {
        id: M.nouvelId("q"), genre: "question", colonne: null, libelle: "Nouvelle question",
        aide: "", obligatoire: false, type: typeGrist, affichage: p[1], aCreer: { type: typeGrist }
      };
      if (p[0] === "Choice" || p[0] === "ChoiceList") { el.choix = ["Option 1", "Option 2"]; }
      if (p[1] === "civilite") { el.affichage = "radio"; el.libelle = "Civilité"; el.choix = ["Madame", "Monsieur"]; }
    }
    placerElement(etape, el, position);
    E.selection = { type: "element", id: el.id };
  }

  /* ---------- Événements ---------- */

  function surClic(ev) {
    var b = ev.target.closest("[data-action]");
    if (!b || b.tagName === "SELECT" || (b.tagName === "INPUT" && b.type !== "button")) { return; }
    var action = b.getAttribute("data-action");
    var id = b.getAttribute("data-id");
    var structureChangee = true;
    ancrerLogique(ev.target);
    if (action === "ajouter-choix") {
      var kNouveau = ajouterChoix(id);
      rafraichirStructure(); rafraichirProprietes();
      if (kNouveau !== null) {
        var nouveauSpan = document.querySelector("[data-choix-inline=\"" + id + "\"][data-index=\"" + kNouveau + "\"]");
        if (nouveauSpan) { nouveauSpan.focus(); var rg = document.createRange(); rg.selectNodeContents(nouveauSpan); var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(rg); }
      }
      return;
    }
    if (action === "retirer-choix") { retirerChoix(id, Number(b.getAttribute("data-index"))); rafraichirStructure(); rafraichirProprietes(); return; }

    // Mode Construction : choisir un bloc ne redessine pas le questionnaire (un intitulé peut être en cours de saisie).
    if (action === "choisir-element" && E.modeQuestions === "construction") {
      if (E.selection && E.selection.type === "element" && E.selection.id === id) { return; }
      E.selection = { type: "element", id: id }; marquerChoisi(id); rafraichirProprietes(); return;
    }
    if (action === "col-attribuer") {
      var derniere = E.config.etapes[E.config.etapes.length - 1];
      ajouterQuestion(derniere.id, "col:" + b.getAttribute("data-col"));
      marquerModifie(true); rafraichirStructure(); rafraichirProprietes();
      message("info", "Colonne ajoutée à la fin de l'étape " + E.config.etapes.length + ". Déplacez-la où vous voulez.");
      return;
    }
    if (action === "col-supprimer") { E.suppressionDemandee = true; E.cleColonnes = null; rafraichirColonnes(); return; }
    if (action === "col-supprimer-annuler") { E.suppressionDemandee = false; E.cleColonnes = null; rafraichirColonnes(); return; }
    if (action === "col-supprimer-confirmer") { supprimerColonnesCochees(); return; }
    if (action === "inserer") {
      var cle = b.getAttribute("data-etape") + ":" + b.getAttribute("data-position");
      E.insertion = E.insertion === cle ? null : cle;
      rafraichirStructure();
      var sel = document.querySelector(".ed-inserer__menu select");
      if (sel) { sel.focus(); }
      return;
    }
    switch (action) {
      case "choisir-etape": E.selection = { type: "etape", id: id }; structureChangee = false; break;
      case "choisir-element": E.selection = { type: "element", id: id }; structureChangee = false; break;
      case "monter-etape": deplacer(E.config.etapes, trouverEtape(id), -1); break;
      case "descendre-etape": deplacer(E.config.etapes, trouverEtape(id), 1); break;
      case "supprimer-etape":
        var etape = trouverEtape(id);
        if (E.config.etapes.length === 1) { message("warning", "Un questionnaire garde au moins une étape."); return; }
        var cible = E.config.etapes[E.config.etapes.indexOf(etape) === 0 ? 1 : E.config.etapes.indexOf(etape) - 1];
        cible.elements = (cible.elements || []).concat(etape.elements || []);
        E.config.etapes.splice(E.config.etapes.indexOf(etape), 1);
        supprimerReferences(id);
        if ((etape.elements || []).length) {
          message("info", "Étape supprimée : ses éléments ont été déplacés dans l'étape voisine.");
        }
        E.selection = null;
        break;
      case "monter-element": deplacerElement(id, -1); break;
      case "descendre-element": deplacerElement(id, 1); break;
      case "dupliquer-element": if (!dupliquerElement(id)) { return; } break;
      case "supprimer-element":
        var e = etapeDeLElement(id);
        e.elements = e.elements.filter(function (x) { return x.id !== id; });
        supprimerReferences(id);
        if (E.selection && E.selection.id === id) { E.selection = null; }
        message("info", "Élément retiré du questionnaire. La colonne Grist et ses données sont conservées.");
        break;
      case "rep-ajouter-champ":
        var gA = M.trouverElement(E.config, id);
        if (gA) { gA.champs = gA.champs || []; gA.champs.push({ id: M.nouvelId("c"), libelle: "Nouveau champ", type: "Text", affichage: "court", obligatoire: false }); }
        break;
      case "rep-supprimer-champ":
        var gS = M.trouverElement(E.config, id);
        if (gS) {
          var idc = b.getAttribute("data-champ");
          gS.champs = (gS.champs || []).filter(function (c) { return c.id !== idc; });
          // Les colonnes déjà créées restent dans la table (les données sont conservées).
          if (gS.colonnes) { delete gS.colonnes[idc]; }
        }
        break;
      case "ajouter-etape":
        var n = { id: M.nouvelId("e"), titre: "Nouvelle étape", description: "", condition: null, elements: [] };
        E.config.etapes.push(n);
        E.selection = { type: "etape", id: n.id };
        break;
      case "regle-ajouter":
        var o = objetChoisi();
        var avant = questionsAvant(E.selection);
        var q = avant[avant.length - 1];
        if (!q) { message("warning", "Aucune question n'est placée avant cet élément."); return; }
        o.condition.regles.push({ element: q.id, operateur: M.OPERATEURS_PAR_FAMILLE[M.famille(typeElement(q))][0], valeur: null });
        break;
      case "regle-supprimer":
        var oo = objetChoisi();
        oo.condition.regles.splice(Number(b.getAttribute("data-regle")), 1);
        if (!oo.condition.regles.length) { oo.condition = null; }
        break;
      case "enregistrer": return;
      case "connecter": connecter(); return;
      case "creer-formulaire": creerFormulaireGrist(); return;
      case "copier":
        var champ = document.getElementById(b.getAttribute("data-cible"));
        champ.select();
        if (navigator.clipboard) {
          navigator.clipboard.writeText(champ.value).then(function () { message("success", "Copié."); },
            function () { document.execCommand("copy"); message("success", "Copié."); });
        } else { document.execCommand("copy"); message("success", "Copié."); }
        return;
      case "importer":
        try {
          var importee = JSON.parse($("#config-json").value);
          if (!importee.etapes) { throw new Error("aucune étape"); }
          delete importee.publication;
          importee.publication = E.config.publication;
          E.config = importee;
          E.selection = null;
          var manquantes = marquerColonnesManquantes(importee);
          marquerModifie(true);
          if (manquantes.length) {
            message("warning", "Configuration importée. " + manquantes.length + " colonne(s) absente(s) de la table « " + E.tableId +
              " » seront créées à l'enregistrement : " + manquantes.join(", ") + ". Enregistrez, puis connectez le formulaire dans l'onglet Publication.");
          } else {
            message("success", "Configuration importée. Toutes les colonnes existent déjà : enregistrez.");
          }
        } catch (err) {
          message("error", "Texte invalide : " + err.message);
        }
        return;
      default: return;
    }
    if (structureChangee) { marquerModifie(true); }
    rafraichirStructure();
    rafraichirProprietes();
  }

  function definir(objet, chemin, valeur) {
    var parties = chemin.split(".");
    var o = objet;
    for (var i = 0; i < parties.length - 1; i++) {
      o[parties[i]] = o[parties[i]] || {};
      o = o[parties[i]];
    }
    o[parties[parties.length - 1]] = valeur;
  }

  function surSaisie(ev, finale) {
    var t = ev.target;
    ancrerLogique(t);

    // Changement d'onglet
    if (t.name === "onglet") { if (finale) { E.vue = t.value; afficher(); } return; }

    // Bascule Liste / Construction des questions
    if (t.name === "ed-mode") {
      if (finale) { E.modeQuestions = t.value; try { localStorage.setItem("qd-mode-questions", t.value); } catch (e) { /* stockage indisponible */ } afficherQuestions(); }
      return;
    }
    // Mode Construction : intitulé modifié directement dans le questionnaire
    if (t.hasAttribute && t.hasAttribute("data-libelle-inline")) {
      var oi = M.trouverElement(E.config, t.getAttribute("data-libelle-inline"));
      if (oi) {
        var champI = t.getAttribute("data-champ") || "libelle";
        oi[champI] = t.textContent.replace(/\s+/g, " ").trim();
        marquerModifie(true);
        var pl = document.getElementById("p-" + champI);
        if (pl && E.selection && E.selection.id === oi.id) { pl.value = oi[champI]; }
      }
      return;
    }
    // Mode Construction : case « Obligatoire » d'un bloc
    if (t.hasAttribute && t.hasAttribute("data-obligatoire")) {
      if (!finale) { return; }
      var oo2 = M.trouverElement(E.config, t.getAttribute("data-obligatoire"));
      if (oo2) { oo2.obligatoire = t.checked; E.selection = { type: "element", id: oo2.id }; marquerModifie(true); rafraichirStructure(); rafraichirProprietes(); }
      return;
    }

    // Mode Construction : « Déplacer après… »
    if (t.getAttribute("data-action") === "deplacer-apres") {
      if (!finale || !t.value) { return; }
      var elD = M.trouverElement(E.config, t.getAttribute("data-id"));
      var srcD = etapeDeLElement(t.getAttribute("data-id"));
      if (!elD || !srcD) { return; }
      srcD.elements.splice(srcD.elements.indexOf(elD), 1);
      var destD, posD;
      if (t.value.indexOf("debut:") === 0) { destD = trouverEtape(t.value.slice(6)); posD = 0; }
      else { destD = etapeDeLElement(t.value); posD = destD.elements.findIndex(function (x) { return x.id === t.value; }) + 1; }
      destD.elements = destD.elements || [];
      destD.elements.splice(posD, 0, elD);
      E.selection = { type: "element", id: elD.id };
      marquerModifie(true);
      rafraichirStructure();
      message("info", "« " + libelleElement(elD) + " » déplacé. Vérifiez les conditions qui en dépendent.");
      return;
    }

    // Ajout de question
    if (t.getAttribute("data-action") === "ajouter-question") {
      if (finale && t.value) {
        ajouterQuestion(t.getAttribute("data-etape"), t.value, t.getAttribute("data-position"));
        marquerModifie(true);
        rafraichirStructure();
        rafraichirProprietes();
        var champLibelle = $("#p-libelle");
        if (champLibelle) { champLibelle.focus(); champLibelle.select(); }
      }
      return;
    }

    if (t.getAttribute("data-action") === "col-cocher") {
      if (finale) {
        E.colCochees = E.colCochees || {};
        if (t.checked) { E.colCochees[t.getAttribute("data-col")] = true; } else { delete E.colCochees[t.getAttribute("data-col")]; }
        E.suppressionDemandee = false; E.cleColonnes = null; rafraichirColonnes();
      }
      return;
    }
    if (t.getAttribute("data-action") === "apercu-passer") {
      if (finale) { E.apercuPasser = t.checked; afficherApercu(); }
      return;
    }

    // Activation / mode de condition
    if (t.getAttribute("data-action") === "condition-activer" || t.getAttribute("data-action") === "logique-activer") {
      var obj = objetChoisi();
      if (t.checked) {
        var avant = questionsAvant(E.selection);
        var q = avant[avant.length - 1];
        obj.condition = { mode: "toutes", regles: q ? [{ element: q.id, operateur: M.OPERATEURS_PAR_FAMILLE[M.famille(typeElement(q))][0], valeur: null }] : [] };
      } else {
        obj.condition = null;
      }
      marquerModifie(true);
      rafraichirStructure();
      rafraichirProprietes();
      return;
    }
    if (t.getAttribute("data-action") === "condition-mode") {
      objetChoisi().condition.mode = t.value;
      marquerModifie(true);
      rafraichirProprietes();
      return;
    }

    // Règles
    if (t.hasAttribute("data-regle")) {
      var regle = objetChoisi().condition.regles[Number(t.getAttribute("data-regle"))];
      var rprop = t.getAttribute("data-rprop");
      if (rprop === "element") {
        regle.element = t.value;
        var cible = M.trouverElement(E.config, t.value);
        regle.operateur = M.OPERATEURS_PAR_FAMILLE[M.famille(typeElement(cible))][0];
        regle.valeur = null;
      } else if (rprop === "operateur") {
        regle.operateur = t.value;
        if (M.OPERATEURS_SANS_VALEUR.indexOf(t.value) >= 0) { regle.valeur = null; }
      } else if (rprop === "valeur-liste") {
        var cases = (t.closest("[data-logique]") || document).querySelectorAll("[data-regle=\"" + t.getAttribute("data-regle") + "\"][data-rprop=\"valeur-liste\"]:checked");
        regle.valeur = Array.prototype.map.call(cases, function (c) { return c.value; });
      } else if (rprop === "valeur") {
        if (M.OPERATEURS_LISTE.indexOf(regle.operateur) >= 0) {
          regle.valeur = t.value.split(";").map(function (s) { return s.trim(); }).filter(Boolean);
        } else {
          regle.valeur = t.value;
        }
      }
      marquerModifie(true);
      if (finale && rprop !== "valeur") { rafraichirProprietes(); }
      else {
        var resume = $(".ed-resume");
        if (resume) { resume.innerHTML = "<strong>Affiché si :</strong> " + esc(resumeCondition(objetChoisi().condition)); }
      }
      if (finale) { rafraichirStructure(); }
      return;
    }

    // Propriétés
    var prop = t.getAttribute("data-prop");
    if (!prop) { return; }
    var valeur = t.type === "checkbox" ? t.checked : t.value;

    if (prop.indexOf("c.") === 0) {
      definir(E.config, prop.slice(2), valeur);
      if (prop === "c.score.actif") {
        if (valeur && !E.config.score.colonne) { E.config.score.colonne = "Score"; }
        if (finale) { afficherTextes(); }
      }
      marquerModifie(true);
      return;
    }

    var o = objetChoisi();
    if (!o) { return; }
    if (prop === "_etape") {
      if (!finale) { return; }
      var source = etapeDeLElement(o.id);
      var dest = trouverEtape(valeur);
      if (source !== dest) {
        source.elements.splice(source.elements.indexOf(o), 1);
        dest.elements = dest.elements || [];
        dest.elements.push(o);
      }
    } else if (prop.indexOf("rep:") === 0) {
      var parties = prop.split(":"), champR = (o.champs || []).filter(function (c) { return c.id === parties[1]; })[0];
      if (champR) {
        if (parties[2] === "libelle") { champR.libelle = valeur; }
        else if (parties[2] === "obligatoire") { champR.obligatoire = !!valeur; }
        else if (parties[2] === "choix") { champR.choix = valeur.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); }
        else if (parties[2] === "type") {
          var pt = valeur.split("|");
          champR.type = pt[0] === "DateTime" ? "DateTime:Europe/Paris" : pt[0];
          champR.affichage = pt[1];
          if (pt[1] === "civilite") { champR.affichage = "radio"; champR.choix = ["Madame", "Monsieur"]; }
          else if ((pt[0] === "Choice" || pt[0] === "ChoiceList") && !(champR.choix || []).length) { champR.choix = ["Option 1", "Option 2"]; }
          else if (pt[0] !== "Choice" && pt[0] !== "ChoiceList") { delete champR.choix; }
        }
      }
    } else if (prop === "choix") {
      var liste = valeur.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      if (o.colonne && !o.aCreer) { E.choixModifies[o.colonne] = liste; }
      o.choix = liste;
    } else if (prop.indexOf("place:") === 0) {
      var cPlace = choixAffiches(o)[Number(prop.slice(6))], nPlace = window.PlacesLab.nombre(valeur);
      o.places = o.places || {};
      if (cPlace !== undefined) { if (nPlace === null) { delete o.places[cPlace]; } else { o.places[cPlace] = nPlace; } }
    } else if (prop === "lignesTexte") {
      var libs = valeur.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
      var anciennes = o.lignes || [], parLibelle = {}, prises = {};
      // Chaque ligne garde un identifiant stable (les anciens tableaux gardent leur position) : les conditions qui visent une case la suivent.
      anciennes.forEach(function (l, i) { if (!l.id) { l.id = String(i); } parLibelle[l.libelle] = l; });
      var nouvelles = libs.map(function (t, i) {
        var l = parLibelle[t];
        if (l && !prises[t]) { prises[t] = true; return l; }
        var vieille = anciennes[i];
        if (vieille && libs.indexOf(vieille.libelle) < 0) { return { id: vieille.id, libelle: t, colonne: vieille.colonne || null }; }
        return { id: M.nouvelId("l"), libelle: t, colonne: null };
      });
      o.lignes = nouvelles;
    } else if (prop === "pointsTexte") {
      var pts = {};
      valeur.split("\n").forEach(function (ligne) {
        var i = ligne.lastIndexOf(":");
        if (i < 0) { return; }
        var k = ligne.slice(0, i).trim(), n = ligne.slice(i + 1).trim().replace(",", ".");
        if (k && n !== "" && !isNaN(Number(n))) { pts[k] = Number(n); }
      });
      if (Object.keys(pts).length) { o.points = pts; } else { delete o.points; }
    } else if (prop === "colonnesTexte") {
      o.colonnesChoix = valeur.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
    } else if (prop.indexOf("jour:") === 0) {
      var jr = Number(prop.slice(5));
      var tous = [0, 1, 2, 3, 4, 5, 6];
      var cour = (o.joursAutorises && o.joursAutorises.length) ? o.joursAutorises.slice() : tous.slice();
      cour = valeur ? (cour.indexOf(jr) < 0 ? cour.concat([jr]) : cour) : cour.filter(function (x) { return x !== jr; });
      if (cour.length === 7) { delete o.joursAutorises; } else { o.joursAutorises = cour; }
    } else if (prop.indexOf("remplit:") === 0) {
      var cleR = prop.slice(8);
      o.remplit = o.remplit || {};
      if (valeur) { if (!Object.prototype.hasOwnProperty.call(o.remplit, cleR)) { o.remplit[cleR] = null; } }
      else { delete o.remplit[cleR]; }
    } else if (prop === "lieeQuestion") {
      if (!valeur) { delete o.liee; } else { o.liee = { question: valeur, valeurs: (o.liee && o.liee.question === valeur ? o.liee.valeurs : {}) || {} }; }
      majChoixLies(o);
    } else if (prop.indexOf("lieeVal:") === 0) {
      var parentCourant = o.liee && M.trouverElement(E.config, o.liee.question);
      var vp = parentCourant && choixElement(parentCourant)[Number(prop.slice(8))];
      if (vp !== undefined) {
        o.liee.valeurs = o.liee.valeurs || {};
        o.liee.valeurs[vp] = valeur.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        majChoixLies(o);
      }
    } else if (o.genre === "repetable" && (prop === "min" || prop === "max")) {
      var nb = Math.round(Number(valeur));
      if (!isNaN(nb)) { o[prop] = Math.max(prop === "min" ? 1 : 1, Math.min(nb, M.MAX_REPETITIONS)); }
    } else if (["min", "max", "longueurMax", "longueurMin", "decimalesMax", "choixMin", "choixMax"].indexOf(prop) >= 0) {
      if (valeur === "") { delete o[prop]; } else { o[prop] = Number(valeur); }
    } else {
      o[prop] = valeur;
    }
    marquerModifie(true);
    if (finale && (prop === "formatRegex" || prop === "formatExemple")) {
      // Le test de l'expression régulière se met à jour à la sortie du champ (sans perdre un clic en cours).
      var rafraichirTest = function () { if (E.sourisBas) { setTimeout(rafraichirTest, 100); return; } rafraichirProprietes(); };
      setTimeout(rafraichirTest, 100);
    }
    if (t.tagName === "SELECT" || t.type === "checkbox") {
      rafraichirStructure();
      if (finale) { rafraichirProprietes(); }
    } else {
      // Saisie de texte : on ne remplace que l'intitulé, pour ne pas perdre un clic en cours sur un bouton voisin.
      var libelleListe = document.querySelector(".ed-item.est-choisi .ed-item__libelle");
      if (libelleListe) { libelleListe.textContent = libelleElement(o); }
      // Mode Construction : le questionnaire suit la saisie, à la sortie du champ.
      if ((E.modeQuestions === "construction" || prop.indexOf("place:") === 0) && finale) { rafraichirQuandCalme(); }
      else if (E.modeQuestions === "construction") {
        clearTimeout(E.minuteurConstruction);
        E.minuteurConstruction = setTimeout(function () {
          var a = document.activeElement;
          if (a && a.closest && a.closest("#structure")) { return; }
          rafraichirStructure();
        }, 300);
      }
    }
  }

  // Le redessin qui suit la fin d'une saisie attend la fin du clic en cours : sinon le bouton cliqué est remplacé entre l'appui et le relâchement, et le clic est perdu.
  function rafraichirQuandCalme() {
    clearTimeout(E.minuteurConstruction);
    E.minuteurConstruction = setTimeout(function () {
      if (E.sourisBas) { rafraichirQuandCalme(); return; }
      rafraichirStructure();
    }, 150);
  }
  document.addEventListener("mousedown", function () { E.sourisBas = true; }, true);
  document.addEventListener("mouseup", function () { E.sourisBas = false; }, true);
  document.addEventListener("dragend", function () { E.sourisBas = false; }, true);

  /* ---------- Glisser-déposer des éléments ---------- */

  // En complément des boutons Monter / Descendre : on prend un élément avec la souris et on le dépose
  // avant ou après un autre, ou dans une étape vide.
  var glisse = null;

  function effacerRepereDepot() {
    Array.prototype.forEach.call(document.querySelectorAll(".depot-avant, .depot-apres, .depot-fin"), function (n) {
      n.classList.remove("depot-avant", "depot-apres", "depot-fin");
    });
  }

  document.addEventListener("dragstart", function (ev) {
    var li = ev.target.closest && ev.target.closest("li.ed-item");
    if (!li) { return; }
    glisse = li.getAttribute("data-id");
    li.classList.add("est-glisse");
    if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", glisse); }
  });
  document.addEventListener("dragover", function (ev) {
    if (!glisse) { return; }
    var li = ev.target.closest && ev.target.closest("li.ed-item");
    var etape = ev.target.closest && ev.target.closest(".ed-etape");
    if (!li && !etape) { return; }
    ev.preventDefault();
    effacerRepereDepot();
    if (li && li.getAttribute("data-id") !== glisse) {
      var r = li.getBoundingClientRect();
      li.classList.add(ev.clientY > r.top + r.height / 2 ? "depot-apres" : "depot-avant");
    } else if (!li) {
      etape.classList.add("depot-fin");
    }
  });
  document.addEventListener("drop", function (ev) {
    if (!glisse) { return; }
    var li = ev.target.closest && ev.target.closest("li.ed-item");
    var etape = ev.target.closest && ev.target.closest(".ed-etape");
    if (!li && !etape) { return; }
    ev.preventDefault();
    var id = glisse;
    var source = etapeDeLElement(id);
    var el = M.trouverElement(E.config, id);
    if (!source || !el) { return; }
    var destEtape, position;
    if (li && li.getAttribute("data-id") !== id) {
      var cibleId = li.getAttribute("data-id");
      destEtape = etapeDeLElement(cibleId);
      var r = li.getBoundingClientRect();
      source.elements.splice(source.elements.indexOf(el), 1);
      position = destEtape.elements.findIndex(function (x) { return x.id === cibleId; }) + (ev.clientY > r.top + r.height / 2 ? 1 : 0);
      destEtape.elements.splice(position, 0, el);
    } else if (!li) {
      destEtape = trouverEtape(etape.getAttribute("data-etape"));
      source.elements.splice(source.elements.indexOf(el), 1);
      destEtape.elements = destEtape.elements || [];
      destEtape.elements.push(el);
    } else {
      return;
    }
    E.selection = { type: "element", id: id };
    marquerModifie(true);
    rafraichirStructure();
    rafraichirProprietes();
    var libelle = libelleElement(el);
    message("info", "« " + libelle + " » déplacé. Vérifiez les conditions qui en dépendent.");
  });
  document.addEventListener("dragend", function () {
    glisse = null;
    effacerRepereDepot();
    Array.prototype.forEach.call(document.querySelectorAll(".est-glisse"), function (n) { n.classList.remove("est-glisse"); });
  });

  /* ---------- Affichage général ---------- */

  function afficher() {
    if (PAGE_USAGE) { E.vue = "apercu"; }
    if (BARRE) { BARRE.choisir(E.vue); }
    if (!E.config) { return; }
    if (E.vue === "questions") { afficherQuestions(); }
    else if (E.vue === "textes") { afficherTextes(); }
    else if (E.vue === "json") { afficherJson(); }
    else if (E.vue === "page") { afficherPage(); }
    else if (E.vue === "apercu") { afficherApercu(); }
    else if (E.vue === "statistiques" && window.VisitesLab) { window.VisitesLab.monterStatistiques($("#vue"), { outil: "grist-questionnaire" }); }
    else { afficherPublication(); }
  }

  document.addEventListener("click", surClic);
  // Menus déroulants (valeurs d'une condition, options avancées) : l'état ouvert survit au redessin.
  document.addEventListener("toggle", function (ev) {
    var d = ev.target;
    if (d && d.getAttribute && d.getAttribute("data-ouvert-id")) { E.ouverts[d.getAttribute("data-ouvert-id")] = d.open; }
  }, true);
  document.addEventListener("click", function (ev) {
    var dedans = ev.target.closest && ev.target.closest(".ed-menu");
    Array.prototype.forEach.call(document.querySelectorAll("details.ed-menu[open]"), function (d) { if (d !== dedans) { d.open = false; } });
  });
  // Un bloc se glisse par sa barre d'outils ; pendant la saisie d'un intitulé, il ne se glisse pas (sélection du texte).
  document.addEventListener("mousedown", function (ev) {
    var t = ev.target;
    var bloc = t && t.closest && t.closest(".ed-bloc");
    if (bloc) { bloc.draggable = !(t.closest("[data-libelle-inline], [data-choix-inline], [data-logique], [data-reglages], .ed-bloc__pied")); }
  });
  document.addEventListener("keydown", function (ev) {
    var t = ev.target;
    if (t && t.hasAttribute && (t.hasAttribute("data-libelle-inline") || t.hasAttribute("data-choix-inline")) && ev.key === "Enter") { ev.preventDefault(); t.blur(); }
    if (t && t.hasAttribute && t.hasAttribute("data-choix-inline") && ev.key === "Escape") { t.textContent = choixAffiches(M.trouverElement(E.config, t.getAttribute("data-choix-inline")))[Number(t.getAttribute("data-index"))] || ""; t.blur(); }
    if (ev.key === "Escape" && E.insertion) { E.insertion = null; rafraichirStructure(); }
  });
  // Mode Construction : à la sortie d'un intitulé, le questionnaire est redessiné (le panneau suit déjà la saisie).
  document.addEventListener("focusout", function (ev) {
    var t = ev.target;
    if (t && t.hasAttribute && t.hasAttribute("data-choix-inline")) { validerChoix(t); setTimeout(function () { var a = document.activeElement; if (!(a && a.hasAttribute && (a.hasAttribute("data-libelle-inline") || a.hasAttribute("data-choix-inline")))) { rafraichirStructure(); } }, 0); return; }
    if (t && t.hasAttribute && t.hasAttribute("data-libelle-inline")) { setTimeout(function () { var a = document.activeElement; if (!(a && a.hasAttribute && a.hasAttribute("data-libelle-inline"))) { rafraichirStructure(); } }, 0); }
  });
  document.addEventListener("input", function (ev) { surSaisie(ev, false); });
  document.addEventListener("change", function (ev) { surSaisie(ev, true); });
  $("#enregistrer").addEventListener("click", function () { enregistrer(false).catch(function () {}); });

  window.addEventListener("beforeunload", function (ev) {
    if (E.modifie) { ev.preventDefault(); ev.returnValue = ""; }
  });

  /* ---------- Démarrage ---------- */

  if (typeof grist === "undefined") {
    $("#etat").textContent = "Hors de Grist";
    $("#vue").innerHTML = "<div class=\"fr-alert fr-alert--info\"><h1 class=\"fr-alert__title\">Ce widget s'utilise dans Grist</h1>" +
      "<p>Ajoutez une vue « Personnalisée » sur la table des réponses, avec l'URL de cette page et l'accès « complet » au document.</p></div>";
    return;
  }

  grist.ready({ requiredAccess: "full", allowSelectBy: false });
  grist.onRecords(function () {
    grist.selectedTable.getTableId().then(demarrer).catch(function (e) {
      message("error", "Impossible de lire la table : " + (e.message || e));
    });
  });
  // Premier chargement, même si la table est vide.
  setTimeout(function () {
    if (!E.tableId) {
      grist.selectedTable.getTableId().then(demarrer).catch(function () {
        message("warning", "Accordez l'accès complet au document au widget (panneau de droite).");
      });
    }
  }, 800);
})();
