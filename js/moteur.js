/*
 * Moteur du questionnaire DSFR adossé à Grist.
 * - Modèle de configuration (version 1)
 * - Familles de champs déduites des types de colonnes Grist
 * - Évaluation de la logique conditionnelle (affichage des étapes, questions, textes)
 *
 * Aucun accès réseau ici : ce fichier est partagé par l'éditeur et la page publique.
 */
(function (global) {
  "use strict";

  var NOM_COLONNE_CONFIG = "Config_questionnaire";
  var VERSION = 1;

  /* ---------- Familles de champs ---------- */

  // Type de colonne Grist -> famille utilisée par le questionnaire.
  function famille(typeGrist) {
    var t = String(typeGrist || "Text").split(":")[0];
    switch (t) {
      case "Numeric":
      case "Int":
        return "nombre";
      case "Date":
      case "DateTime":
        return "date";
      case "Choice":
        return "choix";
      case "ChoiceList":
        return "choix_multiple";
      case "Bool":
        return "booleen";
      case "Ref":
        return "ref";
      case "RefList":
        return "ref_multiple";
      case "Attachments":
        return "fichier";
      default:
        return "texte";
    }
  }

  // Présentations possibles par famille (la première est la valeur par défaut).
  var AFFICHAGES = {
    texte: [
      ["court", "Texte court"],
      ["long", "Texte long (plusieurs lignes)"],
      ["courriel", "Adresse électronique"],
      ["telephone", "Numéro de téléphone"],
      ["lien", "Adresse web (lien)"],
      ["format", "Texte formaté (code, référence, expression régulière)"],
      ["heure", "Heure"],
      ["adresse", "Adresse postale (recherche dans la Base adresse nationale)"],
      ["etablissement", "Établissement scolaire (annuaire de l'éducation)"],
      ["commune", "Commune (recherche)"],
      ["epci", "EPCI (intercommunalité)"],
      ["pays", "Pays"]
    ],
    nombre: [
      ["nombre", "Nombre"],
      ["echelle", "Note sur une échelle (boutons 1, 2, 3…)"]
    ],
    date: [
      ["date", "Date"],
      ["datetime", "Date et heure"]
    ],
    choix: [
      ["radio", "Boutons radio"],
      ["liste", "Liste déroulante"]
    ],
    choix_multiple: [
      ["cases", "Cases à cocher"],
      ["classement", "Classement par ordre (éléments à déplacer)"]
    ],
    booleen: [
      ["case", "Case à cocher"],
      ["ouinon", "Boutons Oui / Non"],
      ["interrupteur", "Interrupteur"]
    ],
    ref: [
      ["liste", "Liste déroulante"],
      ["radio", "Boutons radio"]
    ],
    ref_multiple: [
      ["cases", "Cases à cocher"],
      ["classement", "Classement par ordre (éléments à déplacer)"]
    ],
    fichier: [["fichier", "Dépôt de fichiers"]]
  };

  /* ---------- Opérateurs de condition ---------- */

  var OPERATEURS = {
    egal: "est égal à",
    different: "est différent de",
    contient: "contient",
    ne_contient_pas: "ne contient pas",
    parmi: "est",
    hors: "n'est pas",
    contient_un: "contient au moins une de",
    contient_tous: "contient toutes",
    ne_contient_aucun: "ne contient aucune de",
    sup: "est supérieur à",
    sup_egal: "est supérieur ou égal à",
    inf: "est inférieur à",
    inf_egal: "est inférieur ou égal à",
    avant: "est avant le",
    apres: "est après le",
    vrai: "est coché (oui)",
    faux: "n'est pas coché (non)",
    rempli: "est renseigné",
    vide: "n'est pas renseigné"
  };

  var OPERATEURS_PAR_FAMILLE = {
    texte: ["egal", "different", "contient", "ne_contient_pas", "rempli", "vide"],
    nombre: ["egal", "different", "sup", "sup_egal", "inf", "inf_egal", "rempli", "vide"],
    date: ["egal", "avant", "apres", "rempli", "vide"],
    choix: ["parmi", "hors", "rempli", "vide"],
    ref: ["parmi", "hors", "rempli", "vide"],
    choix_multiple: ["contient_un", "contient_tous", "ne_contient_aucun", "rempli", "vide"],
    ref_multiple: ["contient_un", "contient_tous", "ne_contient_aucun", "rempli", "vide"],
    booleen: ["vrai", "faux"],
    fichier: ["rempli", "vide"]
  };

  // Présentation par défaut d'une question : la première de la famille, sauf pour une colonne date et heure.
  function affichageParDefaut(fam, typeGrist) {
    if (fam === "date" && /^DateTime/.test(String(typeGrist || ""))) { return "datetime"; }
    return (AFFICHAGES[fam] || [[""]])[0][0];
  }

  var LIBELLE_AUTRE = "Autre";

  // Adresse de média acceptée : https uniquement, sans espace ni caractère de balisage.
  function adresseSure(url) {
    var u = String(url || "").trim();
    return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : "";
  }

  // Copie mélangée (Fisher-Yates) : sert à présenter les choix dans un ordre aléatoire.
  function melanger(liste) {
    var a = liste.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  var OPERATEURS_SANS_VALEUR = ["rempli", "vide", "vrai", "faux"];
  var OPERATEURS_LISTE = ["parmi", "hors", "contient_un", "contient_tous", "ne_contient_aucun"];

  /* ---------- Outils ---------- */

  function estVide(v) {
    return v === null || v === undefined || v === "" ||
      (Array.isArray(v) && v.length === 0);
  }

  function normaliser(s) {
    return String(s === null || s === undefined ? "" : s)
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
  }

  function enListe(v) {
    if (estVide(v)) { return []; }
    return Array.isArray(v) ? v : [v];
  }

  function nombre(v) {
    if (estVide(v)) { return null; }
    var n = Number(String(v).replace(",", "."));
    return isNaN(n) ? null : n;
  }

  /* ---------- Parcours de la configuration ---------- */

  // Liste ordonnée de tous les éléments, avec leur étape.
  function elementsOrdonnes(config) {
    var liste = [];
    (config.etapes || []).forEach(function (etape, iEtape) {
      (etape.elements || []).forEach(function (el) {
        liste.push({ element: el, etape: etape, indexEtape: iEtape });
      });
    });
    return liste;
  }

  // Une case de tableau peut servir de cible à une condition : « tableau#ligne ».
  // La ligne est repérée par son identifiant (ou, pour les anciens tableaux, par sa position).
  function cleLigne(ligne, index) { return ligne && ligne.id ? ligne.id : String(index); }

  function celluleMatrice(matrice, ligne, index) {
    return {
      id: matrice.id + "#" + cleLigne(ligne, index), genre: "question", type: "Choice", pseudo: true, matrice: matrice.id,
      libelle: (matrice.libelle || "Tableau") + " · " + (ligne.libelle || "Ligne " + (index + 1)),
      choix: (matrice.colonnesChoix || []).slice()
    };
  }

  function cellulesMatrice(matrice) {
    return (matrice.lignes || []).map(function (l, i) { return celluleMatrice(matrice, l, i); });
  }

  // Bloc répétable : mêmes champs répétés de 1 à 10 fois, une colonne Grist par champ et par répétition.
  var MAX_REPETITIONS = 10;
  function minRepetable(g) { var n = Number(g && g.min); return isNaN(n) || n < 0 ? 1 : Math.min(Math.round(n), MAX_REPETITIONS); }
  function maxRepetable(g) {
    var n = Number(g && g.max);
    if (isNaN(n) || !n) { n = 3; }
    return Math.max(minRepetable(g), 1, Math.min(Math.round(n), MAX_REPETITIONS));
  }

  // Champs d'une recherche (adresse, établissement) qui peuvent remplir d'autres colonnes une fois un résultat choisi.
  var CHAMPS_LOCALISATION = {
    commune: [["codeinsee", "Code INSEE"], ["codepostal", "Code postal"], ["departement", "Département"], ["region", "Région"], ["epci", "EPCI"]],
    epci: [["codeepci", "Code SIREN de l'EPCI"]],
    pays: [["codepays", "Code ISO du pays"]],
    adresse: [["voie", "Voie"], ["codepostal", "Code postal"], ["commune", "Commune"], ["codeinsee", "Code INSEE"],
      ["departement", "Département"], ["region", "Région"], ["latitude", "Latitude"], ["longitude", "Longitude"]],
    etablissement: [["uai", "UAI"], ["nom", "Nom"], ["type", "Type"], ["adresse", "Adresse"], ["codepostal", "Code postal"],
      ["commune", "Commune"], ["departement", "Département"], ["region", "Région"], ["academie", "Académie"],
      ["statut", "Public ou privé"], ["courriel", "Courriel"], ["telephone", "Téléphone"]]
  };
  function nomColonneLiee(el, cle) {
    var l = (CHAMPS_LOCALISATION[el.affichage] || []).filter(function (c) { return c[0] === cle; })[0];
    return (el.libelle || "Lieu") + " - " + (l ? l[1] : cle);
  }
  function typeColonneLiee(cle) { return cle === "latitude" || cle === "longitude" ? "Numeric" : "Text"; }

  // Colonne Grist d'un champ du bloc pour la répétition k (1, 2, …) ; son nom voulu avant création.
  function colonneRepetition(g, champ, k) {
    var l = g && g.colonnes && g.colonnes[champ.id];
    return l && l[k - 1] ? l[k - 1] : null;
  }
  function nomColonneRepetition(g, champ, k) {
    return (g.prefixe || g.libelle || "Bloc") + " " + k + " - " + (champ.libelle || "Champ");
  }

  function trouverElement(config, id) {
    var liste = elementsOrdonnes(config);
    // Un champ d'un bloc répétable se retrouve par son identifiant.
    for (var g = 0; g < liste.length; g++) {
      if (liste[g].element.genre !== "repetable") { continue; }
      var champs = liste[g].element.champs || [];
      for (var c = 0; c < champs.length; c++) { if (champs[c].id === id) { return champs[c]; } }
    }
    var pos = typeof id === "string" ? id.indexOf("#") : -1;
    var cherche = pos > 0 ? id.slice(0, pos) : id;
    for (var i = 0; i < liste.length; i++) {
      if (liste[i].element.id !== cherche) { continue; }
      if (pos < 0) { return liste[i].element; }
      var m = liste[i].element;
      if (m.genre !== "matrice") { return null; }
      var cellules = cellulesMatrice(m);
      for (var k = 0; k < cellules.length; k++) { if (cellules[k].id === id) { return cellules[k]; } }
      return null;
    }
    return null;
  }


  /* ---------- Contraintes de saisie (texte formaté, nombre, date) ---------- */

  var CLASSE_LETTRES = "A-Za-zÀ-ÖØ-öø-ÿ";
  var CLASSE_CHIFFRES = "0-9";

  // Expression qui décrit le format attendu d'un texte formaté (mode simple ou expression régulière), ou null.
  function expressionFormat(el) {
    if (!el || el.affichage !== "format") { return null; }
    if (el.formatMode === "regex") {
      if (!el.formatRegex) { return null; }
      try { return new RegExp("^(?:" + el.formatRegex + ")$"); } catch (e) { return null; }
    }
    var ch = el.formatChiffres !== false, le = el.formatLettres !== false, sp = !!el.formatSpeciaux;
    var cls = (ch ? CLASSE_CHIFFRES : "") + (le ? CLASSE_LETTRES : "");
    var motif = sp ? (cls ? "[" + cls + "]|[^" + CLASSE_CHIFFRES + CLASSE_LETTRES + "]" : "[^" + CLASSE_CHIFFRES + CLASSE_LETTRES + "]") : (cls ? "[" + cls + "]" : null);
    if (!motif) { return null; }
    return new RegExp("^(?:" + motif + ")*$");
  }

  function messageFormat(el) {
    if (el.formatMessage) { return el.formatMessage; }
    if (el.formatMode === "regex") { return "Le format saisi n'est pas valide."; }
    var types = [];
    if (el.formatChiffres !== false) { types.push("des chiffres"); }
    if (el.formatLettres !== false) { types.push("des lettres"); }
    if (el.formatSpeciaux) { types.push("des caractères spéciaux"); }
    return "Saisissez uniquement " + (types.length ? types.join(", ").replace(/, ([^,]*)$/, " et $1") : "des caractères autorisés") + ".";
  }

  // Message d'erreur d'un texte qui ne respecte pas le format, la longueur minimale ou maximale ; null si tout va bien.
  function erreurFormatTexte(el, valeur) {
    if (!el || el.affichage !== "format" || valeur === null || valeur === undefined || valeur === "") { return null; }
    var v = String(valeur);
    var min = Number(el.longueurMin), max = Number(el.longueurMax);
    if (min && v.length < min) { return "Saisissez au moins " + min + " caractère" + (min > 1 ? "s" : "") + "."; }
    if (max && v.length > max) { return "Saisissez au plus " + max + " caractère" + (max > 1 ? "s" : "") + "."; }
    var re = expressionFormat(el);
    if (re && !re.test(v)) { return messageFormat(el); }
    return null;
  }

  function nbDecimales(n) {
    var t = String(n);
    if (/e-/i.test(t)) { return 20; }
    var i = t.indexOf(".");
    return i < 0 ? 0 : t.length - i - 1;
  }

  function erreurNombre(el, n) {
    if (typeof n !== "number") { return null; }
    if (el.positif && n < 0) { return "Saisissez un nombre positif ou nul."; }
    var dm = el.decimalesMax;
    if (dm !== undefined && dm !== null && dm !== "" && !isNaN(Number(dm)) && nbDecimales(n) > Number(dm)) {
      return Number(dm) === 0 ? "Saisissez un nombre entier." : "Saisissez au plus " + dm + " chiffre" + (Number(dm) > 1 ? "s" : "") + " après la virgule.";
    }
    return null;
  }

  function deuxChiffres(n) { return (n < 10 ? "0" : "") + n; }
  function jourIso(d) { return d.getFullYear() + "-" + deuxChiffres(d.getMonth() + 1) + "-" + deuxChiffres(d.getDate()); }
  function heureIso(d) { return jourIso(d) + "T" + deuxChiffres(d.getHours()) + ":" + deuxChiffres(d.getMinutes()); }

  // Bornes d'une date (ou d'une date et heure) selon la contrainte choisie : { min, max } en AAAA-MM-JJ ou AAAA-MM-JJThh:mm.
  function bornesDate(el, avecHeure, maintenant) {
    var c = el && el.contrainteDate;
    var n = maintenant || new Date();
    var fmt = avecHeure ? heureIso : jourIso;
    var res = { min: null, max: null };
    if (c === "naissance") { res.min = avecHeure ? "1900-01-01T00:00" : "1900-01-01"; res.max = fmt(n); }
    else if (c === "passe") { res.max = fmt(n); }
    else if (c === "futur") { res.min = fmt(n); }
    else if (c === "bornes") {
      if (el.dateMin) { res.min = avecHeure && String(el.dateMin).length === 10 ? el.dateMin + "T00:00" : el.dateMin; }
      if (el.dateMax) { res.max = avecHeure && String(el.dateMax).length === 10 ? el.dateMax + "T23:59" : el.dateMax; }
    }
    return res;
  }

  function dateFr(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? m[3] + "/" + m[2] + "/" + m[1] : String(iso || "");
  }

  // Jours de la semaine acceptés (0 = dimanche … 6 = samedi) ; vide = tous.
  var NOMS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  function joursAutorises(el) {
    var l = (el && el.joursAutorises) || [];
    var propres = l.filter(function (j) { return typeof j === "number" && j >= 0 && j <= 6; });
    return propres.length === 7 ? [] : propres.slice().sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); });
  }

  function erreurDate(el, valeur, avecHeure, maintenant) {
    if (valeur === null || valeur === undefined || valeur === "") { return null; }
    var b = bornesDate(el, avecHeure, maintenant), v = String(valeur);
    var c = el.contrainteDate;
    var jours = joursAutorises(el);
    if (jours.length) {
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
      if (m && jours.indexOf(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()) < 0) {
        return "Choisissez un jour parmi : " + jours.map(function (j) { return NOMS_JOURS[j]; }).join(", ") + ".";
      }
    }
    if (!c) { return null; }
    var hors = (b.min && v < b.min) || (b.max && v > b.max);
    if (!hors) { return null; }
    if (c === "naissance") { return "Saisissez une date de naissance valide : après le 1er janvier 1900 et pas dans le futur."; }
    if (c === "passe") { return "Saisissez une date dans le passé."; }
    if (c === "futur") { return "Saisissez une date dans le futur."; }
    if (b.min && b.max) { return "Saisissez une date comprise entre le " + dateFr(b.min) + " et le " + dateFr(b.max) + "."; }
    return b.min ? "Saisissez une date à partir du " + dateFr(b.min) + "." : "Saisissez une date jusqu'au " + dateFr(b.max) + ".";
  }

  // Liste dépendante : choix proposés selon la valeur d'une autre question (el.liee = { question, valeurs: { parent: [choix] } }).
  function choixLies(el, valeurParent) {
    if (!el || !el.liee || valeurParent === null || valeurParent === undefined || valeurParent === "") { return []; }
    var m = el.liee.valeurs || {};
    return Array.isArray(m[valeurParent]) ? m[valeurParent].slice() : [];
  }

  /* ---------- Évaluation ---------- */

  /*
   * valeur : valeur courante de la question (déjà normalisée en libellés pour
   *          les références et listes de choix).
   */
  function evaluerRegle(regle, valeur) {
    var op = regle.operateur;
    var attendu = regle.valeur;

    if (op === "rempli") { return !estVide(valeur); }
    if (op === "vide") { return estVide(valeur); }
    if (op === "vrai") { return valeur === true; }
    if (op === "faux") { return valeur !== true; }

    if (OPERATEURS_LISTE.indexOf(op) >= 0) {
      var attendus = enListe(attendu).map(normaliser);
      var actuels = enListe(valeur).map(normaliser);
      if (op === "parmi") {
        return actuels.length > 0 && actuels.some(function (a) { return attendus.indexOf(a) >= 0; });
      }
      if (op === "hors") {
        return !actuels.some(function (a) { return attendus.indexOf(a) >= 0; });
      }
      if (op === "contient_un") {
        return actuels.some(function (a) { return attendus.indexOf(a) >= 0; });
      }
      if (op === "contient_tous") {
        return attendus.length > 0 && attendus.every(function (a) { return actuels.indexOf(a) >= 0; });
      }
      if (op === "ne_contient_aucun") {
        return !actuels.some(function (a) { return attendus.indexOf(a) >= 0; });
      }
    }

    if (["sup", "sup_egal", "inf", "inf_egal"].indexOf(op) >= 0) {
      var a = nombre(valeur), b = nombre(attendu);
      if (a === null || b === null) { return false; }
      if (op === "sup") { return a > b; }
      if (op === "sup_egal") { return a >= b; }
      if (op === "inf") { return a < b; }
      return a <= b;
    }

    if (op === "avant" || op === "apres") {
      if (estVide(valeur) || estVide(attendu)) { return false; }
      // Dates au format AAAA-MM-JJ : la comparaison de chaînes suffit.
      return op === "avant" ? String(valeur) < String(attendu) : String(valeur) > String(attendu);
    }

    if (op === "egal" || op === "different") {
      // Les questions de type nombre fournissent un nombre : comparaison numérique.
      var egal = typeof valeur === "number" ?
        valeur === nombre(attendu) :
        normaliser(valeur) === normaliser(attendu);
      return op === "egal" ? egal : !egal;
    }

    if (op === "contient") { return normaliser(valeur).indexOf(normaliser(attendu)) >= 0; }
    if (op === "ne_contient_pas") { return normaliser(valeur).indexOf(normaliser(attendu)) < 0; }

    return true;
  }

  function evaluerCondition(condition, valeurs) {
    if (!condition || !condition.regles || condition.regles.length === 0) { return true; }
    var resultats = condition.regles.map(function (regle) {
      return evaluerRegle(regle, valeurs[regle.element]);
    });
    return condition.mode === "une" ?
      resultats.some(Boolean) :
      resultats.every(Boolean);
  }

  /*
   * Calcule ce qui est visible à partir des valeurs saisies.
   * Une question masquée compte comme vide pour les conditions suivantes :
   * les conditions en cascade restent cohérentes.
   *
   * valeursSaisies : { idElement: valeur }
   * Retourne { etapes: {id: bool}, elements: {id: bool}, valeurs: {id: valeur effective} }
   */
  function calculerVisibilite(config, valeursSaisies) {
    var resultat = { etapes: {}, elements: {}, valeurs: {} };
    (config.etapes || []).forEach(function (etape) {
      var etapeVisible = evaluerCondition(etape.condition, resultat.valeurs);
      resultat.etapes[etape.id] = etapeVisible;
      var auMoinsUn = false;
      (etape.elements || []).forEach(function (el) {
        var visible = etapeVisible && evaluerCondition(el.condition, resultat.valeurs);
        resultat.elements[el.id] = visible;
        if (visible) { auMoinsUn = true; }
        if (el.genre === "question") {
          resultat.valeurs[el.id] = visible ? valeursSaisies[el.id] : null;
        }
        if (el.genre === "matrice") {
          cellulesMatrice(el).forEach(function (c) { resultat.valeurs[c.id] = visible ? valeursSaisies[c.id] : null; });
        }
      });
      // Une étape dont tous les éléments sont masqués serait vide : on la saute.
      if (etapeVisible && (etape.elements || []).length && !auMoinsUn) { resultat.etapes[etape.id] = false; }
    });
    return resultat;
  }

  /* ---------- Contrôle de cohérence (éditeur) ---------- */

  // Signale les règles qui pointent vers une question absente ou placée après.
  function verifierConfig(config) {
    var problemes = [];
    var par = {};
    var cible = null;
    function ajouter(texte) { problemes.push(texte); if (cible) { (par[cible] = par[cible] || []).push(texte); } }
    var vues = {};
    var ids = {};
    elementsOrdonnes(config).forEach(function (o) {
      ids[o.element.id] = o.element;
      if (o.element.genre === "matrice") { cellulesMatrice(o.element).forEach(function (c) { ids[c.id] = c; }); }
    });

    function verifierRegles(condition, ou, avant, idEl) {
      cible = idEl;
      if (!condition || !condition.regles) { return; }
      condition.regles.forEach(function (r) {
        if (!ids[r.element]) {
          ajouter(ou + " : une règle vise une question supprimée.");
        } else if (r.element === idEl) {
          ajouter(ou + " : une condition ne peut pas viser la question elle-même.");
        } else if (!avant[r.element]) {
          ajouter(ou + " : la condition dépend de « " + (ids[r.element].libelle || ids[r.element].colonne || "une question") + " », placée après. Une condition ne peut viser qu'une question située avant : déplacez l'une des deux.");
        } else if (OPERATEURS_SANS_VALEUR.indexOf(r.operateur) < 0 && estVide(r.valeur)) {
          ajouter(ou + " : une règle n'a pas de valeur.");
        }
      });
    }

    (config.etapes || []).forEach(function (etape, i) {
      var nomEtape = "Étape " + (i + 1) + (etape.titre ? " « " + etape.titre + " »" : "");
      var avantEtape = Object.assign({}, vues);
      verifierRegles(etape.condition, nomEtape, avantEtape, etape.id);
      (etape.elements || []).forEach(function (el) {
        cible = el.id;
        var nom = el.genre === "question" ? "Question « " + (el.libelle || el.colonne) + " »" :
          el.genre === "matrice" ? "Tableau « " + (el.libelle || "sans titre") + " »" :
          el.genre === "repetable" ? "Bloc répétable « " + (el.libelle || "sans titre") + " »" :
          el.genre === "media" ? "Média" : "Bloc de texte";
        if (el.genre === "matrice" && (!(el.lignes || []).length || !(el.colonnesChoix || []).length)) {
          ajouter(nom + " : ajoutez au moins une ligne et une colonne.");
        }
        if (el.genre === "repetable") {
          if (!(el.champs || []).length) { ajouter(nom + " : ajoutez au moins un champ au bloc répétable."); }
          if (el.max && Number(el.max) > MAX_REPETITIONS) { ajouter(nom + " : au plus " + MAX_REPETITIONS + " répétitions."); }
          if (el.min && el.max && Number(el.min) > Number(el.max)) { ajouter(nom + " : le minimum de répétitions dépasse le maximum."); }
        }
        if (el.genre === "media") {
          if (!adresseSure(el.adresse)) { ajouter(nom + " : l'adresse doit commencer par https://."); }
          if (el.type === "image" && !el.description) { ajouter(nom + " : ajoutez un texte alternatif à l'image."); }
          if ((el.type === "audio" || el.type === "video") && !el.transcription) { ajouter(nom + " : ajoutez une transcription."); }
        }
        if (el.genre === "question" && famille(el.type) === "fichier") {
          ajouter(nom + " : Grist refuse les fichiers déposés par une personne anonyme, cette question ne peut pas fonctionner. Retirez-la.");
        }
        if (el.genre === "question" && el.choixMin && el.choixMax && Number(el.choixMin) > Number(el.choixMax)) {
          ajouter(nom + " : le minimum de choix dépasse le maximum.");
        }
        if (el.genre === "question" && el.affichage === "format" && el.formatMode === "regex") {
          if (!el.formatRegex) { ajouter(nom + " : saisissez l'expression régulière du format."); }
          else if (!expressionFormat(el)) { ajouter(nom + " : l'expression régulière est invalide."); }
        }
        if (el.genre === "question" && el.contrainteDate === "bornes" && el.dateMin && el.dateMax && el.dateMin > el.dateMax) {
          ajouter(nom + " : la date de début dépasse la date de fin.");
        }
        if (el.genre === "question" && el.placesActif && !el.liee && !Object.keys(el.places || {}).length) {
          ajouter(nom + " : les places sont limitées, mais aucun choix n'a de nombre de places.");
        }
        if (el.genre === "question" && el.liee && !vues[el.liee.question]) {
          ajouter(nom + " : la liste dépend d'une question absente ou placée après. Déplacez la question.");
        }
        verifierRegles(el.condition, nom, vues, el.id);
        if (el.genre === "question") { vues[el.id] = true; }
        if (el.genre === "matrice") { cellulesMatrice(el).forEach(function (c) { vues[c.id] = true; }); }
      });
    });
    problemes.parElement = par;
    return problemes;
  }

  /* ---------- Identifiants ---------- */

  function nouvelId(prefixe) {
    return (prefixe || "x") + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- Lien public ---------- */

  // Décompose un lien de formulaire Grist publié :
  // https://hote/o/organisation/forms/CLE/IDSECTION
  function analyserLienGrist(lien) {
    try {
      var u = new URL(String(lien).trim());
      var m = u.pathname.match(/^(?:\/o\/([^/]+))?\/forms\/([^/]+)\/(\d+)/);
      if (!m) { return null; }
      var org = m[1] || "";
      // Sur getgrist.com, l'organisation peut être dans le sous-domaine.
      return {
        origine: u.origin,
        organisation: org,
        cle: m[2],
        section: Number(m[3]),
        base: u.origin + (org ? "/o/" + org : "") + "/api/s/" + m[2]
      };
    } catch (e) {
      return null;
    }
  }

  // Score : chaque réponse de choix (unique, multiple, oui / non) peut valoir des points (element.points = {choix: nombre}),
  // une note sur une échelle peut compter pour sa valeur (element.compterNote). Seules les questions affichées comptent.
  // valeurs : {idElement: réponse} (texte, liste, booléen ou nombre) ; visibles : {idElement: true/false}.
  function calculerScore(config, valeurs, visibles) {
    var score = 0, max = 0, n = 0;
    elementsOrdonnes(config).forEach(function (o) {
      var el = o.element;
      if (el.genre !== "question" || (visibles && visibles[el.id] === false)) { return; }
      var fam = famille(el.type), aff = el.affichage || affichageParDefaut(fam, el.type), v = valeurs[el.id];
      if (fam === "nombre" && aff === "echelle" && el.compterNote) {
        n++; max += el.max === undefined || el.max === "" ? 5 : Number(el.max);
        if (!estVide(v) && !isNaN(Number(v))) { score += Number(v); }
        return;
      }
      if (!el.points || (fam !== "choix" && fam !== "choix_multiple" && fam !== "booleen")) { return; }
      var pts = Object.keys(el.points).map(function (k) { return Number(el.points[k]) || 0; });
      if (!pts.length) { return; }
      n++;
      if (fam === "choix_multiple") {
        var pos = pts.filter(function (p) { return p > 0; }).sort(function (a, b) { return b - a; });
        if (el.choixMax) { pos = pos.slice(0, Number(el.choixMax)); }
        max += pos.reduce(function (a, b) { return a + b; }, 0);
        enListe(v).forEach(function (k) { score += Number(el.points[k]) || 0; });
        return;
      }
      max += Math.max(0, Math.max.apply(null, pts));
      var cle = fam === "booleen" ? (v === true ? "Oui" : v === false ? "Non" : null) : v;
      if (cle !== null && cle !== undefined && el.points[cle] !== undefined) { score += Number(el.points[cle]) || 0; }
    });
    return { score: Math.round(score * 100) / 100, max: Math.round(max * 100) / 100, questions: n };
  }

  global.QuestionnaireMoteur = {
    NOM_COLONNE_CONFIG: NOM_COLONNE_CONFIG,
    VERSION: VERSION,
    AFFICHAGES: AFFICHAGES,
    OPERATEURS: OPERATEURS,
    OPERATEURS_PAR_FAMILLE: OPERATEURS_PAR_FAMILLE,
    OPERATEURS_SANS_VALEUR: OPERATEURS_SANS_VALEUR,
    OPERATEURS_LISTE: OPERATEURS_LISTE,
    famille: famille,
    affichageParDefaut: affichageParDefaut,
    LIBELLE_AUTRE: LIBELLE_AUTRE,
    adresseSure: adresseSure,
    melanger: melanger,
    estVide: estVide,
    elementsOrdonnes: elementsOrdonnes,
    trouverElement: trouverElement,
    cleLigne: cleLigne,
    NOMS_JOURS: NOMS_JOURS,
    joursAutorises: joursAutorises,
    CHAMPS_LOCALISATION: CHAMPS_LOCALISATION,
    nomColonneLiee: nomColonneLiee,
    typeColonneLiee: typeColonneLiee,
    colonneRepetition: colonneRepetition,
    nomColonneRepetition: nomColonneRepetition,
    minRepetable: minRepetable,
    maxRepetable: maxRepetable,
    MAX_REPETITIONS: MAX_REPETITIONS,
    expressionFormat: expressionFormat,
    erreurFormatTexte: erreurFormatTexte,
    erreurNombre: erreurNombre,
    bornesDate: bornesDate,
    erreurDate: erreurDate,
    dateFr: dateFr,
    choixLies: choixLies,
    cellulesMatrice: cellulesMatrice,
    evaluerRegle: evaluerRegle,
    evaluerCondition: evaluerCondition,
    calculerVisibilite: calculerVisibilite,
    calculerScore: calculerScore,
    verifierConfig: verifierConfig,
    nouvelId: nouvelId,
    analyserLienGrist: analyserLienGrist
  };
})(typeof window !== "undefined" ? window : globalThis);
