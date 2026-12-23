/*
 * Rendu DSFR d'un questionnaire.
 * Utilisé par la page publique (formulaire.html) et par l'aperçu de l'éditeur.
 *
 * QuestionnaireRendu.monter(conteneur, {
 *   config,            // configuration (voir moteur.js)
 *   champs,            // { colId: { type, choix: [..], refValues: [[id, libellé], ..] } }
 *   apercu,            // true : rien n'est envoyé
 *   passerObligatoires, // avec apercu : les champs obligatoires ne bloquent pas le passage à l'étape suivante
 *   envoyer,           // async (champsGrist, fichiersParColonne) => void ; lève une Error en cas d'échec
 *   titrePage          // true : met à jour document.title à chaque étape
 * })
 */
(function (global) {
  "use strict";

  var M = global.QuestionnaireMoteur;

  /* ---------- Outils DOM ---------- */

  function h(tag, attrs, enfants) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) { return; }
        if (k === "class") { el.className = v; }
        else if (k === "text") { el.textContent = v; }
        else if (k === "html") { el.innerHTML = v; }
        else if (k.slice(0, 2) === "on" && typeof v === "function") { el.addEventListener(k.slice(2), v); }
        else { el.setAttribute(k, v === true ? "" : v); }
      });
    }
    (enfants || []).forEach(function (e) {
      if (e === null || e === undefined || e === false) { return; }
      el.appendChild(typeof e === "string" ? document.createTextNode(e) : e);
    });
    return el;
  }

  function echapper(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // Mise en forme minimale et sûre : paragraphes, retours à la ligne,
  // **gras** et liens [texte](https://…).
  function formater(texte) {
    var paragraphes = String(texte || "").trim().split(/\n\s*\n/);
    return paragraphes.filter(function (p) { return p.trim(); }).map(function (p) {
      var s = echapper(p.trim());
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, function (_, lib, url) {
        var externe = url.indexOf("mailto:") !== 0;
        return "<a href=\"" + url + "\"" + (externe ?
          " target=\"_blank\" rel=\"noopener\" title=\"" + lib + " - nouvelle fenêtre\"" : "") +
          ">" + lib + "</a>";
      });
      s = s.replace(/\n/g, "<br>");
      return "<p>" + s + "</p>";
    }).join("");
  }

  function messages(id) {
    return h("div", { class: "fr-messages-group", id: id + "-messages", "aria-live": "polite" });
  }

  /* ---------- Outils des questions ---------- */

  // Nombre minimal et maximal de choix ; null quand aucune borne n'est réglée.
  function bornesChoix(el) {
    var b = Number(el.choixMin) > 0 ? Math.round(Number(el.choixMin)) : 0;
    var t = Number(el.choixMax) > 0 ? Math.round(Number(el.choixMax)) : 0;
    return (b || t) ? { min: b, max: t } : null;
  }

  function texteBornes(b) {
    var pluriel = function (n) { return n + " réponse" + (n > 1 ? "s" : ""); };
    if (b.min && b.max) { return b.min === b.max ? "Sélectionnez exactement " + pluriel(b.min) + "." : "Sélectionnez entre " + b.min + " et " + pluriel(b.max) + "."; }
    if (b.min) { return "Sélectionnez au moins " + pluriel(b.min) + "."; }
    return "Sélectionnez au plus " + pluriel(b.max) + ".";
  }

  function listeDefaut(el) {
    var d = el.defaut;
    if (Array.isArray(d)) { return d; }
    return String(d === undefined || d === null ? "" : d).split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* ---------- Classement par ordre ---------- */

  // Liste d'éléments à ordonner : boutons Monter et Descendre (clavier, tactile) et glisser-déposer à la souris.
  // La réponse est la liste ordonnée complète, enregistrée dans une seule cellule (liste de choix de Grist).
  function construireClassement(el, fam, id, choix, refValues, fieldset, q) {
    var elements = fam === "choix_multiple" ?
      choix.map(function (c) { return { valeur: c, texte: c }; }) :
      refValues.map(function (r) { return { valeur: r[0], texte: String(r[1]) }; });
    var touche = false;
    if (el.defaut) {
      var ordre = listeDefaut(el);
      elements.sort(function (a, b) {
        var i = ordre.indexOf(String(a.texte)), j = ordre.indexOf(String(b.texte));
        return (i < 0 ? 999 : i) - (j < 0 ? 999 : j);
      });
      touche = true;
    }
    var liste = h("ol", { class: "qd-classement", id: id + "-liste" });
    var statut = h("p", { class: "fr-sr-only", role: "status", "aria-live": "polite" });
    var garder = h("button", { type: "button", class: "fr-btn fr-btn--secondary fr-btn--sm qd-garder", text: "Garder cet ordre" });
    var noeud;

    function diffuser() { noeud.dispatchEvent(new Event("change", { bubbles: true })); }
    function numeroter() {
      var n = liste.children.length;
      Array.prototype.forEach.call(liste.children, function (li, i) {
        li.querySelector(".qd-rang").textContent = String(i + 1);
        li.querySelector("[data-sens=\"-1\"]").disabled = i === 0;
        li.querySelector("[data-sens=\"1\"]").disabled = i === n - 1;
      });
    }
    function marquer() { touche = true; garder.hidden = true; }
    function annoncer(li) {
      var rang = Array.prototype.indexOf.call(liste.children, li) + 1;
      statut.textContent = li.getAttribute("data-texte") + " : position " + rang + " sur " + liste.children.length + ".";
    }
    function deplacer(li, sens) {
      var ref = sens < 0 ? li.previousElementSibling : (li.nextElementSibling && li.nextElementSibling.nextElementSibling);
      if (sens < 0 && !ref) { return; }
      if (sens > 0 && !li.nextElementSibling) { return; }
      liste.insertBefore(li, ref);
      marquer(); numeroter(); annoncer(li);
      var bouton = li.querySelector("[data-sens=\"" + sens + "\"]");
      if (bouton.disabled) { bouton = li.querySelector("[data-sens=\"" + (-sens) + "\"]"); }
      bouton.focus();
      diffuser();
    }
    function bouton(sens, icone, texte, li) {
      return h("button", {
        type: "button", class: "fr-btn fr-btn--tertiary-no-outline fr-btn--sm " + icone,
        "data-sens": String(sens), title: texte, text: texte, onclick: function () { deplacer(li, sens); }
      });
    }
    elements.forEach(function (e) {
      var li = h("li", { class: "qd-classement__item", draggable: "true", "data-valeur": String(e.valeur), "data-texte": e.texte });
      [h("span", { class: "qd-rang", "aria-hidden": "true" }),
       h("span", { class: "qd-classement__texte", text: e.texte }),
       h("span", { class: "qd-classement__boutons" }, [
         bouton(-1, "fr-icon-arrow-up-line", "Monter « " + e.texte + " »", li),
         bouton(1, "fr-icon-arrow-down-line", "Descendre « " + e.texte + " »", li)])
      ].forEach(function (n) { li.appendChild(n); });
      liste.appendChild(li);
    });

    var glisse = null;
    liste.addEventListener("dragstart", function (ev) {
      var li = ev.target.closest && ev.target.closest("li");
      if (!li) { return; }
      glisse = li;
      li.classList.add("qd-glisse");
      if (ev.dataTransfer) { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", li.getAttribute("data-texte")); }
    });
    liste.addEventListener("dragover", function (ev) {
      if (!glisse) { return; }
      ev.preventDefault();
      var li = ev.target.closest && ev.target.closest("li");
      if (!li || li === glisse) { return; }
      var r = li.getBoundingClientRect();
      liste.insertBefore(glisse, ev.clientY > r.top + r.height / 2 ? li.nextElementSibling : li);
    });
    liste.addEventListener("drop", function (ev) { if (glisse) { ev.preventDefault(); } });
    liste.addEventListener("dragend", function () {
      if (!glisse) { return; }
      glisse.classList.remove("qd-glisse");
      var li = glisse; glisse = null;
      marquer(); numeroter(); annoncer(li); diffuser();
    });
    garder.addEventListener("click", function () { marquer(); statut.textContent = "Ordre conservé."; diffuser(); });
    if (touche) { garder.hidden = true; }

    var aide = h("p", { class: "fr-hint-text qd-classement__aide", text: "Classez du premier au dernier : déplacez les éléments avec la souris ou avec les boutons." });
    noeud = fieldset([aide, liste, garder, statut], false);
    numeroter();
    q.focus = function () { var b = liste.querySelector("button:not([disabled])"); if (b) { b.focus(); } };
    q.lire = function () {
      if (!touche) { return null; }
      return Array.prototype.map.call(liste.children, function (li) {
        var v = li.getAttribute("data-valeur");
        return fam === "ref_multiple" ? Number(v) : v;
      });
    };
    q.lirePourCondition = function () {
      if (!touche) { return null; }
      return Array.prototype.map.call(liste.children, function (li) { return li.getAttribute("data-texte"); });
    };
    return noeud;
  }

  /* ---------- Tableau de choix (matrice) ---------- */

  // Une ligne par sujet, une colonne par choix : une réponse par ligne, enregistrée dans une colonne Grist par ligne.
  function construireMatrice(el, options) {
    var id = "q-" + el.id;
    var lignes = el.lignes || [], colonnes = el.colonnesChoix || [];
    var mention = options.mentionObligatoire || "asterisque";
    var obligatoire = !!el.obligatoire;
    var enteteLegende = [el.libelle || "Tableau"];
    if (obligatoire && mention === "asterisque") { enteteLegende.push(h("span", { class: "qd-obligatoire", "aria-hidden": "true", text: " *" })); }
    if (!obligatoire && mention === "facultatif") { enteteLegende.push(" (facultatif)"); }
    if (el.aide) { enteteLegende.push(h("span", { class: "fr-hint-text", text: el.aide })); }

    var tete = h("tr", {}, [h("td", { class: "qd-matrice__coin" }, [h("span", { class: "fr-sr-only", text: "Sujet" })])]
      .concat(colonnes.map(function (c) { return h("th", { scope: "col", text: c }); })));
    var corps = lignes.map(function (l, i) {
      return h("tr", {}, [h("th", { scope: "row", text: l.libelle })].concat(colonnes.map(function (c, j) {
        var rid = id + "-" + i + "-" + j;
        return h("td", {}, [h("div", { class: "fr-radio-group fr-radio-group--sm qd-matrice__radio" }, [
          h("input", { type: "radio", id: rid, name: id + "-" + i, value: c }),
          h("label", { class: "fr-label", for: rid }, [h("span", { class: "fr-sr-only", text: l.libelle + " : " }), h("span", { class: "qd-matrice__choix", text: c })])
        ])]);
      })));
    });
    var tableau = h("div", { class: "qd-matrice-cadre" }, [
      h("table", { class: "qd-matrice" }, [
        h("caption", { class: "fr-sr-only", text: el.libelle || "Tableau" }),
        h("thead", {}, [tete]),
        h("tbody", {}, corps)
      ])
    ]);
    var fs = h("fieldset", { class: "fr-fieldset", id: id + "-groupe", "aria-labelledby": id + "-legende " + id + "-messages" }, [
      h("legend", { class: "fr-fieldset__legend fr-fieldset__legend--regular", id: id + "-legende" }, enteteLegende),
      h("div", { class: "fr-fieldset__element" }, [tableau]),
      messages(id)
    ]);
    if (obligatoire) { fs.setAttribute("aria-required", "true"); }

    function lireMatrice() {
      var res = {};
      lignes.forEach(function (l, i) {
        var c = fs.querySelector("input[name=\"" + id + "-" + i + "\"]:checked");
        if (c) { res[l.colonne || ("ligne" + i)] = c.value; }
      });
      return res;
    }
    // Colonne cochée de chaque ligne, par clé de ligne (pour les conditions).
    function lireLignes() {
      var res = {};
      lignes.forEach(function (l, i) {
        var c = fs.querySelector("input[name=\"" + id + "-" + i + "\"]:checked");
        res[M.cleLigne(l, i)] = c ? c.value : null;
      });
      return res;
    }
    var q = {
      element: el, famille: "matrice", id: id, conteneur: fs,
      lireMatrice: lireMatrice, lireLignes: lireLignes,
      lire: function () { var r = lireMatrice(); return Object.keys(r).length ? r : null; },
      lirePourCondition: function () { return null; },
      complet: function () { return Object.keys(lireMatrice()).length === lignes.length; },
      focus: function () { var i = fs.querySelector("input"); if (i) { i.focus(); } },
      afficherErreur: function (msg) {
        fs.classList.add("fr-fieldset--error");
        fs.querySelector(".fr-messages-group").innerHTML = "<p class=\"fr-message fr-message--error\">" + echapper(msg) + "</p>";
      },
      effacerErreur: function () {
        fs.classList.remove("fr-fieldset--error");
        fs.querySelector(".fr-messages-group").innerHTML = "";
      }
    };
    q.noeud = h("div", { class: "qd-element", "data-element": el.id }, [fs]);
    return q;
  }

  /* ---------- Recherche de lieux (adresse, établissement) ---------- */

  // Liste des pays en français, tirée du navigateur (codes ISO) : pas d'appel réseau.
  var PAYS = null;
  function listePays() {
    if (PAYS) { return PAYS; }
    PAYS = [];
    var ecarts = { EU: 1, UN: 1, EZ: 1, ZZ: 1, QO: 1, XA: 1, XB: 1, AC: 1, CP: 1, DG: 1, EA: 1, IC: 1, TA: 1, DD: 1, YD: 1, SU: 1, ZR: 1, CS: 1, YU: 1, NT: 1, BU: 1, TP: 1, VD: 1, FX: 1, AN: 1, QU: 1 };
    try {
      var noms = new Intl.DisplayNames(["fr"], { type: "region" });
      var A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      for (var i = 0; i < 26; i++) { for (var k = 0; k < 26; k++) {
        var code = A[i] + A[k], nom = ecarts[code] ? code : noms.of(code);
        if (nom && nom !== code && !ecarts[code] && !PAYS.some(function (p) { return p.nom === nom; })) { PAYS.push({ code: code, nom: nom }); }
      } }
      PAYS.sort(function (a, b) { return a.nom.localeCompare(b.nom, "fr"); });
    } catch (e) { PAYS = []; }
    return PAYS;
  }
  function sansAccent(t) { return String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

  var SOURCES_LIEUX = {
    commune: function (terme) {
      return fetch("https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,departement,region,epci&boost=population&limit=8&nom=" + encodeURIComponent(terme))
        .then(function (r) { if (!r.ok) { throw new Error("communes"); } return r.json(); })
        .then(function (l) {
          return l.map(function (c) {
            var cp = (c.codesPostaux || [])[0];
            return { texte: c.nom + (cp ? " (" + cp + ")" : "") + (c.departement ? " — " + c.departement.nom : ""), saisie: c.nom,
              valeurs: { codeinsee: c.code, codepostal: cp, departement: c.departement && c.departement.nom, region: c.region && c.region.nom, epci: c.epci && c.epci.nom } };
          });
        });
    },
    epci: function (terme) {
      return fetch("https://geo.api.gouv.fr/epcis?fields=nom,code&limit=8&nom=" + encodeURIComponent(terme))
        .then(function (r) { if (!r.ok) { throw new Error("epci"); } return r.json(); })
        .then(function (l) { return l.map(function (e) { return { texte: e.nom, valeurs: { codeepci: e.code } }; }); });
    },
    pays: function (terme) {
      var t = sansAccent(terme);
      return Promise.resolve(listePays().filter(function (p) { return sansAccent(p.nom).indexOf(t) >= 0; }).slice(0, 8)
        .map(function (p) { return { texte: p.nom, valeurs: { codepays: p.code } }; }));
    },
    adresse: function (terme) {
      return fetch("https://api-adresse.data.gouv.fr/search/?autocomplete=1&limit=6&q=" + encodeURIComponent(terme))
        .then(function (r) { if (!r.ok) { throw new Error("adresse"); } return r.json(); })
        .then(function (j) {
          return (j.features || []).map(function (f) {
            var p = f.properties || {}, ctx = String(p.context || "").split(",").map(function (x) { return x.trim(); });
            var xy = (f.geometry && f.geometry.coordinates) || [];
            return { texte: p.label, valeurs: { voie: p.name, codepostal: p.postcode, commune: p.city, codeinsee: p.citycode,
              departement: ctx[1], region: ctx[ctx.length - 1], latitude: xy[1], longitude: xy[0] } };
          });
        });
    },
    etablissement: function (terme) {
      // Un critère « search » par mot : « lycée jean jaurès reims » trouve le bon établissement (le paramètre q seul classe mal).
      var mots = String(terme).replace(/["\\]/g, " ").split(/\s+/).filter(Boolean).slice(0, 6);
      var cond = "etat=\"OUVERT\"" + mots.map(function (m) { return " AND search(\"" + m + "\")"; }).join("");
      var u = "https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-annuaire-education/records?limit=8&where=" +
        encodeURIComponent(cond);
      return fetch(u).then(function (r) { if (!r.ok) { throw new Error("annuaire"); } return r.json(); })
        .then(function (j) {
          return (j.results || []).map(function (e) {
            return { texte: e.nom_etablissement + " — " + e.nom_commune, saisie: e.nom_etablissement + " (" + e.nom_commune + ")",
              valeurs: { uai: e.identifiant_de_l_etablissement, nom: e.nom_etablissement, type: e.type_etablissement, adresse: e.adresse_1,
                codepostal: e.code_postal, commune: e.nom_commune, departement: e.libelle_departement, region: e.libelle_region,
                academie: e.libelle_academie, statut: e.statut_public_prive, courriel: e.mail, telephone: e.telephone } };
          });
        });
    }
  };

  // Champ de saisie avec suggestions : le choix d'un résultat garde ses valeurs pour remplir les colonnes liées.
  function brancherRecherche(controle, el, id, q) {
    var source = SOURCES_LIEUX[el.affichage];
    var liste = h("ul", { class: "qd-lieux", role: "listbox", id: id + "-lieux", hidden: true });
    var etat = h("p", { class: "fr-sr-only", role: "status", "aria-live": "polite" });
    controle.setAttribute("role", "combobox"); controle.setAttribute("aria-autocomplete", "list");
    controle.setAttribute("aria-expanded", "false"); controle.setAttribute("aria-controls", id + "-lieux");
    controle.setAttribute("autocomplete", "off");
    var resultats = [], actif = -1, minuterie = null, numero = 0;
    q.lieu = null;
    function fermer() { liste.hidden = true; controle.setAttribute("aria-expanded", "false"); actif = -1; }
    function marquer(i) {
      actif = i;
      Array.prototype.forEach.call(liste.children, function (li, k) { li.setAttribute("aria-selected", k === i ? "true" : "false"); });
    }
    function choisir(i) {
      var r = resultats[i]; if (!r) { return; }
      controle.value = r.saisie || r.texte; q.lieu = r.valeurs; fermer();
      var evt = document.createEvent("Event"); evt.initEvent("change", true, false); controle.dispatchEvent(evt);
    }
    function afficher(rs) {
      resultats = rs; liste.innerHTML = "";
      rs.forEach(function (r, i) {
        var li = h("li", { class: "qd-lieux__option", role: "option", "aria-selected": "false", text: r.texte });
        li.addEventListener("mousedown", function (e) { e.preventDefault(); choisir(i); });
        liste.appendChild(li);
      });
      liste.hidden = !rs.length; controle.setAttribute("aria-expanded", rs.length ? "true" : "false");
      etat.textContent = rs.length ? rs.length + " suggestion(s) disponibles" : "";
    }
    controle.addEventListener("input", function () {
      q.lieu = null;
      var terme = controle.value.trim();
      clearTimeout(minuterie);
      if (terme.length < (el.affichage === "pays" ? 2 : 3)) { afficher([]); return; }
      var mon = ++numero;
      minuterie = setTimeout(function () {
        source(terme).then(function (rs) { if (mon === numero) { afficher(rs); } })
          .catch(function () { if (mon === numero) { afficher([]); etat.textContent = "Recherche indisponible : saisissez à la main."; } });
      }, 250);
    });
    controle.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" && resultats.length) { e.preventDefault(); liste.hidden = false; marquer(Math.min(actif + 1, resultats.length - 1)); }
      else if (e.key === "ArrowUp" && resultats.length) { e.preventDefault(); marquer(Math.max(actif - 1, 0)); }
      else if (e.key === "Enter" && actif >= 0 && !liste.hidden) { e.preventDefault(); choisir(actif); }
      else if (e.key === "Escape") { fermer(); }
    });
    controle.addEventListener("blur", function () { setTimeout(fermer, 150); });
    return [liste, etat];
  }

  /* ---------- Bloc répétable (mêmes champs répétés, une colonne par champ et par répétition) ---------- */

  function construireRepetable(el, champs, options) {
    var id = "q-" + el.id;
    var mention = options.mentionObligatoire || "asterisque";
    var modeles = el.champs || [];
    var mini = Math.max(1, M.minRepetable(el)), maxi = M.maxRepetable(el);
    var etiquette = el.libelleItem || el.libelle || "Élément";
    var repetitions = [];   // { noeud, sous: [q] }

    var zone = h("div", { class: "qd-repetable__liste" });
    var btnAjout = h("button", { type: "button", class: "fr-btn fr-btn--secondary fr-icon-add-line fr-btn--icon-left qd-repetable__ajout",
      text: el.libelleAjout || ("Ajouter : " + etiquette.toLowerCase()) });
    var btnRetrait = h("button", { type: "button", class: "fr-btn fr-btn--tertiary fr-btn--sm fr-icon-delete-line fr-btn--icon-left qd-repetable__retrait",
      text: "Retirer la dernière" });
    var message = h("p", { class: "fr-hint-text qd-repetable__compteur", "aria-live": "polite" });

    function construireRepetition(k) {
      var sous = [];
      var noeuds = modeles.map(function (c) {
        var col = M.colonneRepetition(el, c, k);
        var sel = {};
        Object.keys(c).forEach(function (cle) { sel[cle] = c[cle]; });
        sel.genre = "question"; sel.id = el.id + "-" + k + "-" + c.id; sel.colonne = col || ("rep" + k + "_" + c.id);
        var champ = (champs || {})[col] || { type: c.type, choix: c.choix };
        var sq = construireQuestion(sel, champ, { mentionObligatoire: mention });
        sq.typeGrist = champ.type || c.type;
        // Les champs d'un bloc ne portent pas de condition propre : ils ne se masquent pas seuls.
        sq.noeud.classList.remove("qd-element"); sq.noeud.removeAttribute("data-element");
        sous.push(sq);
        return sq.noeud;
      });
      var fs = h("fieldset", { class: "fr-fieldset qd-repetable__item", "data-repetition": String(k) }, [
        h("legend", { class: "fr-fieldset__legend fr-h6", text: etiquette + " " + k })
      ].concat(noeuds.map(function (n) { return h("div", { class: "fr-fieldset__element" }, [n]); })));
      return { noeud: fs, sous: sous };
    }

    function maj() {
      btnAjout.hidden = repetitions.length >= maxi;
      btnRetrait.hidden = repetitions.length <= mini;
      message.textContent = repetitions.length + " sur " + maxi + " au plus" + (mini > 1 ? " (au moins " + mini + ")" : "");
    }
    function ajouter() {
      if (repetitions.length >= maxi) { return null; }
      var r = construireRepetition(repetitions.length + 1);
      repetitions.push(r); zone.appendChild(r.noeud); maj();
      return r;
    }
    function retirer() {
      if (repetitions.length <= mini) { return; }
      var r = repetitions.pop();
      if (r.noeud.parentNode) { r.noeud.parentNode.removeChild(r.noeud); }
      maj();
      var evt = document.createEvent("Event"); evt.initEvent("change", true, false); zone.dispatchEvent(evt);
    }
    btnAjout.addEventListener("click", function () {
      var r = ajouter();
      if (r && r.sous.length && r.sous[0].focus) { r.sous[0].focus(); }
      var evt = document.createEvent("Event"); evt.initEvent("change", true, false); zone.dispatchEvent(evt);
    });
    btnRetrait.addEventListener("click", retirer);
    for (var i = 0; i < mini; i++) { ajouter(); }

    var entete = [h("h3", { class: "fr-h5 qd-repetable__titre", text: el.libelle || "Bloc répétable" })];
    if (el.aide) { entete.push(h("p", { class: "fr-hint-text", text: el.aide })); }
    var noeud = h("div", { class: "qd-element qd-repetable", id: id, "data-element": el.id }, entete.concat([
      zone, message, h("div", { class: "qd-repetable__actions" }, [btnAjout, btnRetrait])
    ]));
    maj();

    function toutesSous() { return repetitions.reduce(function (a, r) { return a.concat(r.sous); }, []); }
    var q = {
      element: el, famille: "repetable", id: id, conteneur: noeud, noeud: noeud,
      sousQuestions: toutesSous,
      lire: function () { return null; },
      lirePourCondition: function () { return null; },
      focus: function () {
        var fautif = toutesSous().filter(function (sq) { return sq.noeud.querySelector(".fr-message--error"); })[0] || toutesSous()[0];
        if (fautif && fautif.focus) { fautif.focus(); }
      },
      afficherErreur: function () {},   // chaque champ affiche sa propre erreur (voir valider)
      effacerErreur: function () { toutesSous().forEach(function (sq) { sq.effacerErreur(); }); },
      // Corrige l'affichage au fil de la saisie : seuls les champs désormais valides perdent leur erreur.
      rafraichirErreurs: function () {
        toutesSous().forEach(function (sq) {
          if (sq.noeud.querySelector(".fr-message--error") && !valider(sq)) { sq.effacerErreur(); }
        });
      },
      nombre: function () { return repetitions.length; }
    };
    return q;
  }

  /* ---------- Média (image, audio, vidéo, PDF) ---------- */

  // L'adresse doit commencer par https:// ; sinon rien n'est affiché (sauf un avertissement dans l'aperçu).
  function construireMedia(el, options) {
    var url = M.adresseSure(el.adresse);
    var noeud = null;
    var transcription = el.transcription ? h("details", { class: "qd-transcription" }, [
      h("summary", { text: "Transcription" }),
      h("div", { html: formater(el.transcription) })
    ]) : null;
    var legende = el.titre ? h("p", { class: "fr-text--sm qd-media__legende", text: el.titre }) : null;
    if (!url) {
      if (options.apercu) {
        noeud = h("div", { class: "fr-alert fr-alert--warning fr-alert--sm" }, [h("p", { text: "Média non affiché : l'adresse doit commencer par https://." })]);
      }
    } else if (el.type === "image") {
      noeud = h("figure", { class: "fr-content-media qd-media" }, [
        h("div", { class: "fr-content-media__img" }, [h("img", { class: "fr-responsive-img", src: url, alt: el.description || "", loading: "lazy" })]),
        el.titre ? h("figcaption", { class: "fr-content-media__caption", text: el.titre }) : null
      ]);
    } else if (el.type === "audio") {
      noeud = h("div", { class: "qd-media" }, [legende, h("audio", { controls: true, preload: "none", src: url }), transcription]);
    } else if (el.type === "video") {
      noeud = h("div", { class: "qd-media" }, [legende, h("video", { controls: true, preload: "metadata", playsinline: true, src: url, class: "qd-video" }), transcription]);
    } else if (el.type === "pdf") {
      noeud = h("div", { class: "qd-media" }, [
        legende,
        el.affichagePdf === "lien" ? null : h("iframe", { class: "qd-pdf", src: url, title: el.titre || "Document PDF", loading: "lazy" }),
        h("a", { class: "fr-link fr-icon-download-line fr-link--icon-left", href: url, target: "_blank", rel: "noopener",
          text: "Ouvrir ou télécharger le document" + (el.titre ? " : " + el.titre : "") + " (nouvelle fenêtre)" })
      ]);
    }
    return noeud ? h("div", { class: "qd-element", "data-element": el.id }, [noeud]) : null;
  }

  /* ---------- Construction d'une question ---------- */

  // Préremplissage par l'adresse : ?pre_<Colonne>=valeur remplit la question liée à cette colonne Grist
  // (par exemple ?pre_Code=K7P2QX pour un lien de vote personnel). La personne peut encore modifier la valeur.
  function valeurPreremplie(colonne) {
    if (!colonne) { return null; }
    try {
      var params = new URLSearchParams(location.search);
      var h = location.hash.indexOf("?") >= 0 ? location.hash.slice(location.hash.indexOf("?") + 1) : "";
      var ph = new URLSearchParams(h);
      var v = params.get("pre_" + colonne);
      if (v === null) { v = ph.get("pre_" + colonne); }
      return v === null ? null : String(v).slice(0, 500);
    } catch (e) { return null; }
  }

  function valeurFiltre(colonne) {
    if (!colonne) { return null; }
    try {
      var params = new URLSearchParams(location.search);
      var h = location.hash.indexOf("?") >= 0 ? location.hash.slice(location.hash.indexOf("?") + 1) : "";
      var f = params.get("filtre_" + colonne);
      if (f === null) { f = new URLSearchParams(h).get("filtre_" + colonne); }
      if (f === null || f === "") { return null; }
      return String(f).slice(0, 5000).split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    } catch (e) { return null; }
  }

  function construireQuestion(el, champ, options, compteur) {
    var pre = valeurPreremplie(el.colonne);
    if (pre !== null) { el = Object.assign({}, el, { defaut: pre }); }
    var fam = M.famille(champ.type);
    var id = "q-" + el.id;
    var affichage = el.affichage || M.affichageParDefaut(fam, champ.type);
    var obligatoire = !!el.obligatoire;
    var mention = options.mentionObligatoire || "asterisque";
    var LIB_AUTRE = el.libelleAutre || M.LIBELLE_AUTRE;
    var avecAutre = !!el.autre && (fam === "choix" || fam === "choix_multiple");
    var choix = (champ.choix || el.choix || []).filter(function (c) { return !(avecAutre && c === LIB_AUTRE); });
    var refValues = champ.refValues || [];
    // Filtre par l'adresse : ?filtre_<Colonne>=1,2,3 limite la liste d'une question de référence à ces numéros de ligne
    // (par exemple les propositions d'une seule consultation). Sans filtre ou sans correspondance, la liste reste entière.
    var filtre = valeurFiltre(el.colonne);
    if (filtre && (fam === "ref" || fam === "ref_multiple")) {
      var gardees = refValues.filter(function (r) { return filtre.indexOf(String(r[0])) >= 0; });
      if (gardees.length) { refValues = gardees; }
    }
    var bornes = ((fam === "choix_multiple" || fam === "ref_multiple") && affichage !== "classement") ? bornesChoix(el) : null;
    if (el.aleatoire) { choix = M.melanger(choix); refValues = M.melanger(refValues); }
    var champAutre = null;
    // Places limitées (js/places.js) : { choix: { restantes, attente } }, seulement pour une question à un seul choix.
    var PL = global.PlacesLab, places = PL && options.places && options.places[el.id] && Object.keys(options.places[el.id]).length ? options.places[el.id] : null;
    function etatPlaces(c) { return places ? PL.etiquette(el, places[c]) : null; }

    function libelle(tag, attrs) {
      var enfants = [el.libelle || el.colonne];
      if (obligatoire && mention === "asterisque") {
        enfants.push(h("span", { class: "qd-obligatoire", "aria-hidden": "true", text: " *" }));
      }
      if (!obligatoire && mention === "facultatif") {
        enfants.push(" (facultatif)");
      }
      var aide = [el.aide, affichage === "format" && el.formatIndication, fam === "date" && M.joursAutorises(el).length && ("Jours possibles : " + M.joursAutorises(el).map(function (j) { return M.NOMS_JOURS[j]; }).join(", ") + "."), bornes && texteBornes(bornes)].filter(Boolean).join(" ");
      if (places) { aide = (aide ? aide + " " : "") + PL.phrase(el); }
      if (aide) { enfants.push(h("span", { class: "fr-hint-text", text: aide })); }
      return h(tag, attrs, enfants);
    }

    var q = {
      element: el, famille: fam, id: id, conteneur: null,
      lire: function () { return null; },          // valeur pour l'envoi
      lirePourCondition: null,                     // valeur pour les conditions
      afficherErreur: function () {},
      effacerErreur: function () {},
      focus: function () {}
    };

    function groupeSimple(classeGroupe, controle) {
      var groupe = h("div", { class: classeGroupe, id: id + "-groupe" }, [
        libelle("label", { class: "fr-label", for: id }),
        controle,
        messages(id)
      ]);
      controle.setAttribute("aria-describedby", id + "-messages");
      q.conteneur = groupe;
      q.focus = function () { controle.focus(); };
      q.afficherErreur = function (msg) {
        groupe.classList.add(classeGroupe + "--error");
        controle.classList.add(classeGroupe.replace("-group", "") + "--error");
        controle.setAttribute("aria-invalid", "true");
        groupe.querySelector(".fr-messages-group").innerHTML =
          "<p class=\"fr-message fr-message--error\">" + echapper(msg) + "</p>";
      };
      q.effacerErreur = function () {
        groupe.classList.remove(classeGroupe + "--error");
        controle.classList.remove(classeGroupe.replace("-group", "") + "--error");
        controle.removeAttribute("aria-invalid");
        groupe.querySelector(".fr-messages-group").innerHTML = "";
      };
      return groupe;
    }

    function fieldset(elements, inline) {
      var fs = h("fieldset", {
        class: "fr-fieldset", id: id + "-groupe",
        "aria-labelledby": id + "-legende " + id + "-messages"
      }, [libelle("legend", { class: "fr-fieldset__legend fr-fieldset__legend--regular", id: id + "-legende" })]
        .concat(elements.map(function (e) {
          return h("div", { class: "fr-fieldset__element" + (inline ? " fr-fieldset__element--inline" : "") }, [e]);
        }))
        .concat([messages(id)]));
      if (obligatoire) { fs.setAttribute("aria-required", "true"); }
      q.conteneur = fs;
      q.focus = function () { var i = fs.querySelector("input"); if (i) { i.focus(); } };
      q.afficherErreur = function (msg) {
        fs.classList.add("fr-fieldset--error");
        fs.querySelector(".fr-messages-group").innerHTML =
          "<p class=\"fr-message fr-message--error\">" + echapper(msg) + "</p>";
      };
      q.effacerErreur = function () {
        fs.classList.remove("fr-fieldset--error");
        fs.querySelector(".fr-messages-group").innerHTML = "";
      };
      return fs;
    }

    function bornesEchelle(e) {
      var b = Number(e.min), t = Number(e.max);
      if (e.min === undefined || e.min === "" || isNaN(b)) { b = 1; }
      if (e.max === undefined || e.max === "" || isNaN(t)) { t = 5; }
      b = Math.round(b); t = Math.round(t);
      if (t < b) { t = b; }
      if (t - b > 10) { t = b + 10; }
      return [b, t];
    }

    function radio(nom, valeur, texte, i) {
      var rid = id + "-" + i;
      return h("div", { class: "fr-radio-group" }, [
        h("input", { type: "radio", id: rid, name: nom, value: valeur }),
        h("label", { class: "fr-label", for: rid, text: texte })
      ]);
    }

    function caseACocher(nom, valeur, texte, i) {
      var cid = id + "-" + i;
      return h("div", { class: "fr-checkbox-group" }, [
        h("input", { type: "checkbox", id: cid, name: nom, value: valeur }),
        h("label", { class: "fr-label", for: cid, text: texte })
      ]);
    }

    q.affichage = affichage;

    // Option « Autre » : un champ de précision qui apparaît quand elle est choisie.
    function zoneAutre(estChoisi) {
      champAutre = h("input", { class: "fr-input", type: "text", id: id + "-precision", name: id + "-precision", maxlength: "200", autocomplete: "off" });
      var groupe = h("div", { class: "fr-input-group qd-autre", hidden: true }, [
        h("label", { class: "fr-label", for: id + "-precision", text: "Précisez" }), champAutre
      ]);
      var maj = function () { if (estChoisi()) { groupe.removeAttribute("hidden"); } else { groupe.setAttribute("hidden", ""); } };
      q.autreChoisi = estChoisi;
      q.lireAutre = function () { var v = champAutre.value.trim(); return v || null; };
      return { groupe: groupe, maj: maj };
    }
    function brancherAutre(za, noeudCible, evenementSur) {
      noeudCible.insertBefore(za.groupe, noeudCible.querySelector(".fr-messages-group"));
      evenementSur.addEventListener("change", za.maj);
      za.maj();
    }

    var noeud;

    if (fam === "nombre" && affichage === "echelle") {
      var bas = bornesEchelle(el)[0], haut = bornesEchelle(el)[1], notes = [];
      for (var n = bas; n <= haut; n += 1) {
        var texteNote = String(n);
        if (n === bas && el.libelleMin) { texteNote += " – " + el.libelleMin; }
        if (n === haut && el.libelleMax) { texteNote += " – " + el.libelleMax; }
        if (el.libelleCentre && (haut - bas) % 2 === 0 && haut > bas && n === bas + (haut - bas) / 2) { texteNote += " – " + el.libelleCentre; }
        notes.push(radio(id, String(n), texteNote, n - bas));
      }
      noeud = fieldset(notes, true);
      noeud.classList.add("q-echelle");
      if (el.defaut !== undefined && el.defaut !== null && el.defaut !== "") {
        Array.prototype.forEach.call(noeud.querySelectorAll("input"), function (i) { if (i.value === String(el.defaut)) { i.checked = true; } });
      }
      q.lire = function () {
        var c = noeud.querySelector("input:checked");
        return c ? Number(c.value) : null;
      };
    }

    else if (fam === "texte" || fam === "nombre" || fam === "date") {
      var controle;
      if (fam === "texte" && affichage === "long") {
        controle = h("textarea", { class: "fr-input", id: id, name: id, rows: "5" });
      } else {
        var type = "text", extra = {};
        if (fam === "nombre") { type = "text"; extra.inputmode = champ.type === "Int" ? "numeric" : "decimal"; }
        if (fam === "date") { type = affichage === "datetime" ? "datetime-local" : "date"; }
        if (affichage === "lien") { type = "url"; extra.autocomplete = "url"; extra.spellcheck = "false"; extra.inputmode = "url"; }
        if (affichage === "heure") { type = "time"; }
        if (affichage === "courriel") { type = "email"; extra.autocomplete = "email"; extra.spellcheck = "false"; }
        if (affichage === "telephone") { type = "tel"; extra.autocomplete = "tel"; }
        controle = h("input", Object.assign({ class: "fr-input", type: type, id: id, name: id }, extra));
      }
      if (el.indication) { controle.setAttribute("placeholder", el.indication); }
      if (el.defaut !== undefined && el.defaut !== null && el.defaut !== "") { controle.value = String(el.defaut); }
      if (fam === "texte" && el.longueurMax) { controle.setAttribute("maxlength", String(el.longueurMax)); }
      if (fam === "date" && el.contrainteDate) {
        var bd = M.bornesDate(el, affichage === "datetime");
        if (bd.min) { controle.setAttribute("min", bd.min); }
        if (bd.max) { controle.setAttribute("max", bd.max); }
      }
      if (obligatoire) { controle.setAttribute("aria-required", "true"); }
      noeud = groupeSimple("fr-input-group", controle);
      if (fam === "texte" && SOURCES_LIEUX[affichage]) {
        var extras = brancherRecherche(controle, el, id, q);
        controle.parentNode.insertBefore(extras[1], controle.nextSibling);
        controle.parentNode.insertBefore(extras[0], controle.nextSibling);
        controle.parentNode.classList.add("qd-lieux-groupe");
      }
      q.lire = function () {
        var v = controle.value.trim();
        if (v === "") { return null; }
        if (fam === "nombre") {
          var n = Number(v.replace(/\s/g, "").replace(",", "."));
          return isNaN(n) ? v : n;
        }
        return v;
      };
      if (fam === "date" && affichage === "datetime") {
        q.lirePourCondition = function () { var v = q.lire(); return v ? String(v).slice(0, 10) : null; };
      }
    }

    else if ((fam === "choix" || fam === "ref") && (affichage === "liste" || (fam === "choix" && el.liee))) {
      var select = h("select", { class: "fr-select", id: id, name: id },
        [h("option", { value: "", selected: true, text: "Sélectionner une option" })]
          .concat(fam === "choix" ?
            choix.concat(avecAutre ? [LIB_AUTRE] : []).map(function (c) { var e = etatPlaces(c); return h("option", { value: c, text: c + (e ? " (" + e.texte.charAt(0).toLowerCase() + e.texte.slice(1).replace(" (", ", ").replace(")", "") + ")" : ""), disabled: places && PL.ferme(el, places[c]) ? "" : null }); }) :
            refValues.map(function (r) { return h("option", { value: String(r[0]), text: String(r[1]) }); })));
      if (obligatoire) { select.setAttribute("aria-required", "true"); }
      if (fam === "choix" && el.defaut) { select.value = String(el.defaut); if (select.value !== String(el.defaut)) { select.value = ""; } }
      // Référence : la valeur par défaut (ou préremplie) est l'identifiant de la ligne ou son libellé affiché.
      if (fam === "ref" && el.defaut) {
        Array.prototype.forEach.call(select.options, function (o) { if (o.value && (o.value === String(el.defaut) || o.text === String(el.defaut))) { select.value = o.value; } });
      }
      noeud = groupeSimple("fr-select-group", select);
      // Liste dépendante : les choix suivent la valeur d'une autre question.
      if (fam === "choix" && el.liee && el.liee.question) {
        q.majLiee = function (valeurs) {
          var parent = valeurs[el.liee.question];
          var parentTexte = Array.isArray(parent) ? parent[0] : parent;
          var liste = M.choixLies(el, parentTexte);
          var cle = parentTexte === null || parentTexte === undefined ? "" : String(parentTexte);
          if (select.getAttribute("data-parent") === cle && select.options.length === liste.length + 1) { return; }
          var avant = select.value;
          select.setAttribute("data-parent", cle);
          select.innerHTML = "";
          select.appendChild(h("option", { value: "", text: cle ? "Sélectionner une option" : "Choisissez d'abord la réponse précédente" }));
          liste.forEach(function (c) { select.appendChild(h("option", { value: c, text: c })); });
          select.value = liste.indexOf(avant) >= 0 ? avant : "";
          select.disabled = !liste.length;
        };
        q.majLiee({});
      }
      if (avecAutre) { brancherAutre(zoneAutre(function () { return select.value === LIB_AUTRE; }), noeud, select); }
      q.lire = function () {
        if (!select.value) { return null; }
        return fam === "ref" ? Number(select.value) : select.value;
      };
      if (fam === "ref") {
        q.lirePourCondition = function () {
          return select.value ? select.options[select.selectedIndex].text : null;
        };
      }
    }

    else if (fam === "choix" || fam === "ref") {
      var items = fam === "choix" ?
        choix.map(function (c, i) {
          var r = radio(id, c, c, i), e = etatPlaces(c);
          if (e) {
            r.querySelector("label").appendChild(h("span", { class: "qd-places" }, [h("span", { class: "fr-badge fr-badge--sm fr-badge--no-icon" + (e.type ? " fr-badge--" + e.type : ""), text: e.texte })]));
            if (PL.ferme(el, places[c])) { r.querySelector("input").disabled = true; }
          }
          return r;
        }) :
        refValues.map(function (r, i) { return radio(id, String(r[0]), String(r[1]), i); });
      if (avecAutre) { items.push(radio(id, LIB_AUTRE, LIB_AUTRE, "autre")); }
      noeud = fieldset(items, false);
      if (fam === "choix" && el.defaut) {
        Array.prototype.forEach.call(noeud.querySelectorAll("input"), function (i) { if (i.value === String(el.defaut) && !i.disabled) { i.checked = true; } });
      }
      if (fam === "ref" && el.defaut) {
        Array.prototype.forEach.call(noeud.querySelectorAll("input"), function (i) {
          var lab = noeud.querySelector("label[for=\"" + i.id + "\"]");
          if (i.value === String(el.defaut) || (lab && lab.textContent === String(el.defaut))) { i.checked = true; }
        });
      }
      if (avecAutre) {
        brancherAutre(zoneAutre(function () { var c = noeud.querySelector("input:checked"); return !!c && c.value === LIB_AUTRE; }), noeud, noeud);
      }
      q.lire = function () {
        var c = noeud.querySelector("input:checked");
        if (!c) { return null; }
        return fam === "ref" ? Number(c.value) : c.value;
      };
      if (fam === "ref") {
        q.lirePourCondition = function () {
          var c = noeud.querySelector("input:checked");
          return c ? noeud.querySelector("label[for=\"" + c.id + "\"]").textContent : null;
        };
      }
    }

    else if ((fam === "choix_multiple" || fam === "ref_multiple") && affichage === "classement") {
      noeud = construireClassement(el, fam, id, choix, refValues, fieldset, q);
    }

    else if (fam === "choix_multiple" || fam === "ref_multiple") {
      var cases = fam === "choix_multiple" ?
        choix.map(function (c, i) { return caseACocher(id, c, c, i); }) :
        refValues.map(function (r, i) { return caseACocher(id, String(r[0]), String(r[1]), i); });
      if (avecAutre) { cases.push(caseACocher(id, LIB_AUTRE, LIB_AUTRE, "autre")); }
      noeud = fieldset(cases, false);
      if (fam === "choix_multiple" && el.defaut) {
        var parDefaut = listeDefaut(el);
        Array.prototype.forEach.call(noeud.querySelectorAll("input"), function (i) { if (parDefaut.indexOf(i.value) >= 0) { i.checked = true; } });
      }
      if (avecAutre) {
        brancherAutre(zoneAutre(function () {
          return Array.prototype.some.call(noeud.querySelectorAll("input:checked"), function (c) { return c.value === LIB_AUTRE; });
        }), noeud, noeud);
      }
      // Choix exclusif (par exemple « Aucun ») : le cocher décoche les autres, cocher un autre le décoche.
      if (fam === "choix_multiple" && el.exclusif) {
        noeud.addEventListener("change", function (ev) {
          var c = ev.target;
          if (!c || c.type !== "checkbox" || !c.checked) { return; }
          Array.prototype.forEach.call(noeud.querySelectorAll("input[type=checkbox]"), function (x) {
            if (x !== c && ((c.value === el.exclusif) || (x.value === el.exclusif))) { x.checked = false; }
          });
          Array.prototype.forEach.call(noeud.querySelectorAll("input[type=checkbox]"), function (x) { x.dispatchEvent(new Event("change", { bubbles: false })); });
        });
      }
      q.lire = function () {
        var vals = Array.prototype.map.call(noeud.querySelectorAll("input:checked"), function (c) {
          return fam === "ref_multiple" ? Number(c.value) : c.value;
        });
        return vals.length ? vals : null;
      };
      if (fam === "ref_multiple") {
        q.lirePourCondition = function () {
          return Array.prototype.map.call(noeud.querySelectorAll("input:checked"), function (c) {
            return noeud.querySelector("label[for=\"" + c.id + "\"]").textContent;
          });
        };
      }
    }

    else if (fam === "booleen" && affichage === "ouinon") {
      noeud = fieldset([radio(id, "oui", "Oui", "oui"), radio(id, "non", "Non", "non")], true);
      if (el.defaut === true) { noeud.querySelector("input[value=oui]").checked = true; }
      q.lire = function () {
        var c = noeud.querySelector("input:checked");
        return c ? c.value === "oui" : null;
      };
    }

    else if (fam === "booleen" && affichage === "interrupteur") {
      var inter = h("input", { type: "checkbox", class: "fr-toggle__input", id: id, name: id, "aria-describedby": id + "-messages" });
      if (el.defaut === true) { inter.checked = true; }
      noeud = h("div", { class: "fr-toggle", id: id + "-groupe" }, [
        inter,
        libelle("label", { class: "fr-toggle__label", for: id, "data-fr-checked-label": "Oui", "data-fr-unchecked-label": "Non" }),
        messages(id)
      ]);
      q.conteneur = noeud;
      q.focus = function () { inter.focus(); };
      q.lire = function () { return inter.checked; };
      q.afficherErreur = function (msg) {
        noeud.querySelector(".fr-messages-group").innerHTML = "<p class=\"fr-message fr-message--error\">" + echapper(msg) + "</p>";
      };
      q.effacerErreur = function () { noeud.querySelector(".fr-messages-group").innerHTML = ""; };
    }

    else if (fam === "booleen") {
      var coche = h("input", { type: "checkbox", id: id, name: id, "aria-describedby": id + "-messages" });
      if (el.defaut === true) { coche.checked = true; }
      if (obligatoire) { coche.setAttribute("aria-required", "true"); }
      noeud = h("div", { class: "fr-checkbox-group", id: id + "-groupe" }, [
        coche,
        libelle("label", { class: "fr-label", for: id }),
        messages(id)
      ]);
      q.conteneur = noeud;
      q.focus = function () { coche.focus(); };
      q.lire = function () { return coche.checked; };
      q.afficherErreur = function (msg) {
        noeud.classList.add("fr-checkbox-group--error");
        noeud.querySelector(".fr-messages-group").innerHTML = "<p class=\"fr-message fr-message--error\">" + echapper(msg) + "</p>";
      };
      q.effacerErreur = function () {
        noeud.classList.remove("fr-checkbox-group--error");
        noeud.querySelector(".fr-messages-group").innerHTML = "";
      };
    }

    else if (fam === "fichier") {
      var fichier = h("input", { class: "fr-upload", type: "file", id: id, name: id, multiple: true });
      noeud = h("div", { class: "fr-upload-group", id: id + "-groupe" }, [
        libelle("label", { class: "fr-label", for: id }),
        fichier,
        messages(id)
      ]);
      fichier.setAttribute("aria-describedby", id + "-messages");
      q.conteneur = noeud;
      q.focus = function () { fichier.focus(); };
      q.lire = function () { return fichier.files && fichier.files.length ? Array.prototype.slice.call(fichier.files) : null; };
      q.lirePourCondition = function () { return fichier.files && fichier.files.length ? ["fichier"] : null; };
      q.afficherErreur = function (msg) {
        noeud.classList.add("fr-upload-group--error");
        noeud.querySelector(".fr-messages-group").innerHTML = "<p class=\"fr-message fr-message--error\">" + echapper(msg) + "</p>";
      };
      q.effacerErreur = function () {
        noeud.classList.remove("fr-upload-group--error");
        noeud.querySelector(".fr-messages-group").innerHTML = "";
      };
    }

    if (!q.lirePourCondition) { q.lirePourCondition = q.lire; }
    q.noeud = h("div", { class: "qd-element", "data-element": el.id }, [noeud]);
    // Réponse préremplie par l'adresse : modifiable (par défaut), affichée sans modification, ou masquée.
    // Seulement si la valeur a bien été reconnue : sinon la question reste ordinaire.
    if (pre !== null && (el.prerempli === "fige" || el.prerempli === "masquee")) {
      var lue = q.lire();
      if (lue !== null && lue !== "" && !(Array.isArray(lue) && !lue.length)) {
        if (el.prerempli === "masquee") {
          q.noeud.classList.add("qd-prerempli-masque");
        } else {
          Array.prototype.forEach.call(q.noeud.querySelectorAll("input, select, textarea"), function (c) { c.disabled = true; });
          q.noeud.classList.add("qd-prerempli-fige");
          var groupe = q.noeud.querySelector(".fr-messages-group");
          if (groupe && groupe.parentNode) { groupe.parentNode.insertBefore(h("p", { class: "fr-hint-text qd-prerempli-note", text: "Réponse fixée par le lien que vous avez reçu." }), groupe); }
        }
      }
    }
    return q;
  }

  // Réponse d'une question simple, rangée sous le nom de sa colonne Grist.
  function reponseVersGrist(q, champsGrist, fichiers) {
    var v = q.lire();
    if (M.estVide(v)) { return; }
    if (q.famille === "booleen" && v === false && q.element.affichage !== "ouinon") { return; }
    if (q.famille === "fichier") { fichiers[q.element.colonne] = v; return; }
    champsGrist[q.element.colonne] = versGrist(q, v, q.typeGrist);
    if (q.lieu && q.element.remplit) {
      Object.keys(q.element.remplit).forEach(function (cle) {
        var col = q.element.remplit[cle], val = q.lieu[cle];
        if (col && val !== undefined && val !== null && val !== "") { champsGrist[col] = val; }
      });
    }
    if (q.autreChoisi && q.autreChoisi() && q.element.colonneAutre) {
      var precision = q.lireAutre();
      if (precision) { champsGrist[q.element.colonneAutre] = precision; }
    }
  }

  /* ---------- Validation ---------- */

  var RE_COURRIEL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function valider(q, passerObligatoires) {
    var el = q.element;
    var v = q.lire();
    var fam = q.famille;
    if (fam === "matrice") {
      return el.obligatoire && !passerObligatoires && !q.complet() ? "Répondez à chaque ligne du tableau." : null;
    }
    if (fam === "repetable") {
      // Chaque champ du bloc affiche sa propre erreur ; le résumé de la page renvoie vers le premier.
      var fautes = 0;
      q.sousQuestions().forEach(function (sq) {
        var m = valider(sq, passerObligatoires);
        if (m) { fautes++; sq.afficherErreur(m); } else { sq.effacerErreur(); }
      });
      return fautes ? (fautes > 1 ? fautes + " champs à corriger dans ce bloc." : "Un champ à corriger dans ce bloc.") : null;
    }
    if (el.obligatoire && !passerObligatoires) {
      if (fam === "booleen" && el.affichage !== "ouinon") {
        if (v !== true) { return "Cochez la case pour continuer."; }
      } else if (M.estVide(v)) {
        if (fam === "choix" || fam === "ref" || fam === "booleen") { return "Sélectionnez une réponse."; }
        if (el.affichage === "classement") { return "Classez les éléments : déplacez-en un ou cliquez sur « Garder cet ordre »."; }
        if (fam === "choix_multiple" || fam === "ref_multiple") { return "Sélectionnez au moins une réponse."; }
        if (fam === "fichier") { return "Ajoutez au moins un fichier."; }
        if (fam === "date") { return "Saisissez une date."; }
        return "Ce champ est obligatoire. Saisissez une réponse.";
      }
    }
    if (M.estVide(v)) { return null; }
    if (q.autreChoisi && q.autreChoisi() && !q.lireAutre()) { return "Précisez votre réponse dans le champ « Précisez »."; }
    if ((fam === "choix_multiple" || fam === "ref_multiple") && el.affichage !== "classement" && Array.isArray(v)) {
      var bn = bornesChoix(el);
      if (bn && ((bn.min && v.length < bn.min) || (bn.max && v.length > bn.max))) { return texteBornes(bn); }
    }
    var erreurPropre = fam === "texte" ? M.erreurFormatTexte(el, v) :
      fam === "date" ? M.erreurDate(el, v, q.affichage === "datetime") :
      fam === "nombre" ? M.erreurNombre(el, v) : null;
    if (erreurPropre) { return erreurPropre; }
    if (fam === "texte" && el.affichage === "lien" && !/^https?:\/\/\S+\.\S+$/i.test(v)) {
      return "Saisissez une adresse web complète, par exemple : https://exemple.fr";
    }
    if (fam === "texte" && el.affichage === "courriel" && !RE_COURRIEL.test(v)) {
      return "Saisissez une adresse électronique valide, par exemple : nom@domaine.fr";
    }
    if (fam === "nombre") {
      if (typeof v !== "number") { return "Saisissez un nombre, par exemple : 12"; }
      if (el.min !== undefined && el.min !== null && el.min !== "" && v < Number(el.min)) { return "Saisissez un nombre supérieur ou égal à " + el.min + "."; }
      if (el.max !== undefined && el.max !== null && el.max !== "" && v > Number(el.max)) { return "Saisissez un nombre inférieur ou égal à " + el.max + "."; }
    }
    if (fam === "texte" && el.longueurMax && String(v).length > Number(el.longueurMax)) {
      return "Votre réponse dépasse " + el.longueurMax + " caractères.";
    }
    return null;
  }

  /* ---------- Conversion vers Grist ---------- */

  function versGrist(q, v, typeGrist) {
    var fam = q.famille;
    if (fam === "date" && q.affichage === "datetime") {
      var instant = Date.parse(String(v));
      return isNaN(instant) ? v : Math.round(instant / 1000);
    }
    if (fam === "date") {
      var p = String(v).split("-");
      return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 1000;
    }
    if (fam === "nombre" && String(typeGrist).indexOf("Int") === 0) { return Math.round(v); }
    if (fam === "choix_multiple" || fam === "ref_multiple") { return ["L"].concat(v); }
    return v;
  }

  /* ---------- Montage ---------- */

  // Date locale saisie dans l'éditeur (« 2026-12-20T18:00 ») ; vide ou illisible : pas de limite.
  function lireDateLocale(v) {
    var m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59) : null;
  }
  function dateLisible(d) {
    var j = d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    return j + " à " + String(d.getHours()).padStart(2, "0") + " h " + String(d.getMinutes()).padStart(2, "0");
  }
  function periodeReponse(o, maintenant) {
    if (!o) { return null; }
    var debut = lireDateLocale(o.debut), fin = lireDateLocale(o.fin);
    if (debut && maintenant < debut) {
      return { titre: "Ce questionnaire n'est pas encore ouvert", texte: o.messageAvant || ("Les réponses seront acceptées à partir du " + dateLisible(debut) + ".") };
    }
    if (fin && maintenant > fin) {
      return { titre: "Ce questionnaire est clos", texte: o.messageApres || ("Les réponses étaient acceptées jusqu'au " + dateLisible(fin) + ".") };
    }
    return null;
  }

  // Un élément du questionnaire (question, tableau, média ou texte) rendu au DSFR.
  // Renvoie { noeud, question } (question : pour les questions et les tableaux), ou null.
  // Utilisé par le formulaire et par le mode Construction de l'éditeur.
  function construireElement(el, champs, options) {
    options = options || {};
    if (el.genre === "question") {
      var champ = (champs || {})[el.colonne] || { type: el.type, choix: el.choix };
      var q = construireQuestion(el, champ, { mentionObligatoire: options.mentionObligatoire, places: options.places });
      q.typeGrist = champ.type || el.type;
      return { noeud: q.noeud, question: q };
    }
    if (el.genre === "repetable") {
      var qr = construireRepetable(el, champs, { mentionObligatoire: options.mentionObligatoire });
      return { noeud: qr.noeud, question: qr };
    }
    if (el.genre === "matrice") {
      var qm = construireMatrice(el, { mentionObligatoire: options.mentionObligatoire });
      return { noeud: qm.noeud, question: qm };
    }
    if (el.genre === "media") {
      var blocMedia = construireMedia(el, { apercu: !!options.apercu });
      return blocMedia ? { noeud: blocMedia } : null;
    }
    if (el.genre === "texte") {
      var bloc;
      if (el.style === "encadre") {
        bloc = h("div", { class: "fr-callout" }, [
          el.titre ? h("h3", { class: "fr-callout__title", text: el.titre }) : null,
          h("div", { class: "fr-callout__text", html: formater(el.texte) })
        ]);
      } else if (el.style === "information") {
        bloc = h("div", { class: "fr-alert fr-alert--info" + (el.titre ? "" : " fr-alert--sm") }, [
          el.titre ? h("h3", { class: "fr-alert__title", text: el.titre }) : null,
          h("div", { html: formater(el.texte) })
        ]);
      } else if (el.style === "intertitre") {
        bloc = h("h3", { class: "fr-h5 qd-intertitre", text: el.titre || el.texte || "" });
      } else {
        bloc = h("div", { class: "qd-paragraphe" }, [
          el.titre ? h("h3", { class: "fr-h6", text: el.titre }) : null,
          h("div", { html: formater(el.texte) })
        ]);
      }
      return { noeud: h("div", { class: "qd-element", "data-element": el.id }, [bloc]) };
    }
    return null;
  }

  function monter(conteneur, options) {
    var config = options.config || {};
    var champs = options.champs || {};
    var mention = config.mentionObligatoire || "asterisque";
    var questions = {};
    var etapes = config.etapes || [];
    var etapeCourante = null;
    var envoiEnCours = false;

    conteneur.innerHTML = "";
    conteneur.classList.add("qd-questionnaire");

    // Période de réponse (facultative) : avant l'ouverture ou après la clôture, le formulaire n'est pas affiché.
    // Contrôle fait dans le navigateur : il guide les personnes, il n'empêche pas un envoi fabriqué à la main.
    var periode = periodeReponse(config.ouverture, new Date());
    if (periode && !options.apercu) {
      conteneur.appendChild(h("h1", { class: "qd-titre", text: config.titre || "Questionnaire" }));
      conteneur.appendChild(h("div", { class: "fr-alert fr-alert--info qd-ferme", role: "status" }, [
        h("h2", { class: "fr-alert__title", text: periode.titre }),
        h("p", { text: periode.texte })
      ]));
      return { rafraichir: function () {}, allerA: function () {}, ferme: true };
    }

    var titre = h("h1", { class: "qd-titre", text: config.titre || "Questionnaire" });
    var intro = config.introduction ? h("div", { class: "fr-text--lead qd-intro", html: formater(config.introduction) }) : null;
    var phraseObligatoire = null;
    var auMoinsUnObligatoire = M.elementsOrdonnes(config).some(function (o) { var g = o.element.genre; return ((g === "question" || g === "matrice") && o.element.obligatoire) || (g === "repetable" && (o.element.champs || []).some(function (c) { return c.obligatoire; })); });
    if (mention === "asterisque" && auMoinsUnObligatoire) {
      phraseObligatoire = h("p", { class: "fr-text--sm qd-mention", text: "Les champs marqués d'un astérisque (*) sont obligatoires." });
    } else if (mention === "facultatif") {
      phraseObligatoire = h("p", { class: "fr-text--sm qd-mention", text: "Sauf mention contraire, tous les champs sont obligatoires." });
    }

    var zoneAlerte = h("div", { class: "qd-alerte", tabindex: "-1" });
    var stepper = h("div", { class: "fr-stepper qd-stepper" });
    var formulaire = h("form", { class: "qd-form", novalidate: true });
    var piege = h("div", { class: "qd-piege", "aria-hidden": "true" }, [
      h("label", { for: "qd-site", text: "Ne pas remplir" }),
      h("input", { type: "text", id: "qd-site", name: "site_web", tabindex: "-1", autocomplete: "off" })
    ]);
    formulaire.appendChild(piege);

    var sections = {};
    etapes.forEach(function (etape) {
      var section = h("section", { class: "qd-etape", "data-etape": etape.id, hidden: true });
      if (etape.description) { section.appendChild(h("div", { class: "qd-etape-description", html: formater(etape.description) })); }
      (etape.elements || []).forEach(function (el) {
        var r = construireElement(el, champs, { mentionObligatoire: mention, apercu: !!options.apercu, places: options.places });
        if (!r) { return; }
        if (r.question) { questions[el.id] = r.question; }
        section.appendChild(r.noeud);
      });
      sections[etape.id] = section;
      formulaire.appendChild(section);
    });
    // Relecture avant l'envoi (Réglages › Textes, à partir de deux étapes) : une dernière étape ajoutée au parcours.
    var RELIRE = "__relire", retourRelire = false;
    var avecRelecture = !!(config.envoi && config.envoi.relire) && etapes.length > 1;
    if (avecRelecture) {
      sections[RELIRE] = h("section", { class: "qd-etape qd-relire", "data-etape": RELIRE, hidden: true });
      formulaire.appendChild(sections[RELIRE]);
    }

    var boutonPrecedent = h("button", { type: "button", class: "fr-btn fr-btn--secondary", text: "Précédent" });
    var boutonSuivant = h("button", { type: "submit", class: "fr-btn", text: "Suivant" });
    var actions = h("ul", { class: "fr-btns-group fr-btns-group--inline-md fr-btns-group--right qd-actions" }, [
      h("li", {}, [boutonPrecedent]),
      h("li", {}, [boutonSuivant])
    ]);
    var indiceEtapes = h("p", { class: "fr-hint-text qd-indice-etapes", text: "Les étapes qui ne correspondent pas à vos réponses ne sont pas affichées." });
    indiceEtapes.setAttribute("hidden", "");
    formulaire.appendChild(indiceEtapes);
    formulaire.appendChild(actions);

    var mentions = config.mentionsDonnees ? h("div", { class: "fr-text--xs qd-mentions-donnees", html: formater(config.mentionsDonnees) }) : null;

    [titre, intro, phraseObligatoire, zoneAlerte, stepper, formulaire, mentions].forEach(function (n) {
      if (n) { conteneur.appendChild(n); }
    });

    /* --- Logique --- */

    function valeursSaisies() {
      var v = {};
      Object.keys(questions).forEach(function (id) {
        var q = questions[id];
        v[id] = q.lirePourCondition();
        // Tableau : une valeur par ligne (la colonne cochée), visée par « tableau#ligne ».
        if (q.famille === "matrice") {
          var rep = q.lireLignes();
          Object.keys(rep).forEach(function (k) { v[id + "#" + k] = rep[k]; });
        }
      });
      return v;
    }

    var visibilite = { etapes: {}, elements: {} };

    function etapesVisibles() {
      var l = etapes.filter(function (e) { return visibilite.etapes[e.id]; });
      return avecRelecture && l.length ? l.concat([{ id: RELIRE, titre: "Vérifier et envoyer" }]) : l;
    }

    // Réponse en clair, telle que la personne l'a choisie (libellés, dates, noms des fichiers).
    function texteReponse(q) {
      if (q.famille === "matrice") {
        var rep = q.lireLignes(), lg = (q.element.lignes || []).map(function (l, i) { var c = rep[M.cleLigne(l, i)]; return c ? l.libelle + " : " + c : ""; }).filter(Boolean);
        return lg.join("\n");
      }
      if (q.famille === "fichier") { return (q.lire() || []).map(function (x) { return x.name; }).join(", "); }
      var v = q.lirePourCondition();
      if (v === null || v === undefined || v === "") { return ""; }
      if (typeof v === "boolean") { return v ? "Oui" : "Non"; }
      if (q.famille === "date") {
        var brut = String(q.lire() || ""), d = new Date(brut.length > 10 ? brut : brut + "T12:00:00");
        return isNaN(d) ? brut : d.toLocaleString("fr-FR", brut.length > 10 ? { dateStyle: "long", timeStyle: "short" } : { dateStyle: "long" });
      }
      var t = Array.isArray(v) ? v.map(String).join(", ") : typeof v === "number" ? v.toLocaleString("fr-FR") : String(v);
      var autre = q.autreChoisi && q.autreChoisi() && q.lireAutre();
      return autre ? t + " (" + autre + ")" : t;
    }
    function construireRelecture() {
      var z = sections[RELIRE];
      z.innerHTML = "";
      z.appendChild(h("p", { text: "Relisez vos réponses avant de les envoyer." }));
      etapesVisibles().forEach(function (e, i) {
        if (e.id === RELIRE) { return; }
        var dl = h("dl", { class: "qd-relire__liste" }), nom = e.titre || "Étape " + (i + 1);
        var ajouter = function (q, prefixe) {
          if (q.noeud && q.noeud.classList.contains("qd-prerempli-masque")) { return; }
          var t = texteReponse(q);
          dl.appendChild(h("div", {}, [h("dt", { text: (prefixe || "") + (q.element.libelle || q.element.colonne || "Question") }), h("dd", { class: t ? null : "qd-relire__vide", text: t || "Non renseigné" })]));
        };
        questionsDeLEtape(e.id).forEach(function (q) {
          if (q.famille !== "repetable") { ajouter(q); return; }
          var parBloc = (q.element.champs || []).length || 1, n = q.nombre();
          q.sousQuestions().forEach(function (sq, k) { ajouter(sq, n > 1 ? (q.element.libelle || "Bloc") + " " + (Math.floor(k / parBloc) + 1) + ", " : ""); });
        });
        if (!dl.children.length) { return; }
        z.appendChild(h("div", { class: "qd-relire__etape" }, [
          h("h3", { class: "fr-h6", text: nom }),
          h("button", { type: "button", class: "fr-link", "aria-label": "Modifier : " + nom, text: "Modifier", onclick: function () { zoneAlerte.innerHTML = ""; retourRelire = true; etapeCourante = e.id; afficherEtape(true); } })
        ]));
        z.appendChild(dl);
      });
    }

    function appliquerVisibilite() {
      var saisies = valeursSaisies();
      Object.keys(questions).forEach(function (id) { if (questions[id].majLiee) { questions[id].majLiee(saisies); } });
      visibilite = M.calculerVisibilite(config, valeursSaisies());
      Array.prototype.forEach.call(formulaire.querySelectorAll(".qd-element"), function (n) {
        var vis = visibilite.elements[n.getAttribute("data-element")] !== false;
        if (vis) { n.removeAttribute("hidden"); } else { n.setAttribute("hidden", ""); }
      });
      var visibles = etapesVisibles();
      if (!etapeCourante || (etapeCourante !== RELIRE && !visibilite.etapes[etapeCourante])) {
        etapeCourante = visibles.length ? visibles[0].id : null;
      }
      afficherEtape(false);
    }

    function afficherEtape(deplacerFocus) {
      if (etapeCourante === RELIRE) { construireRelecture(); retourRelire = false; }
      var visibles = etapesVisibles();
      var index = visibles.findIndex(function (e) { return e.id === etapeCourante; });
      Object.keys(sections).forEach(function (id) {
        if (id === etapeCourante) { sections[id].removeAttribute("hidden"); }
        else { sections[id].setAttribute("hidden", ""); }
      });
      var etape = visibles[index];
      var total = visibles.length;

      // Indicateur d'étapes DSFR (uniquement s'il y a plusieurs étapes).
      stepper.innerHTML = "";
      if (total > 1 && etape) {
        stepper.removeAttribute("hidden");
        stepper.className = "fr-stepper qd-stepper";
        var titreEtape = etape.titre || ("Étape " + (index + 1));
        stepper.appendChild(h("h2", { class: "fr-stepper__title", tabindex: "-1" }, [
          titreEtape + " ",
          h("span", { class: "fr-stepper__state", text: "Étape " + (index + 1) + " sur " + total })
        ]));
        stepper.appendChild(h("div", { class: "fr-stepper__steps", "data-fr-current-step": String(index + 1), "data-fr-steps": String(total) }));
        if (index < total - 1) {
          stepper.appendChild(h("p", { class: "fr-stepper__details" }, [
            h("span", { class: "fr-text--bold", text: "Étape suivante : " }),
            visibles[index + 1].titre || ("Étape " + (index + 2))
          ]));
        }
      } else if (etape && etape.titre && etapes.length === 1) {
        stepper.removeAttribute("hidden");
        stepper.className = "qd-titre-etape-unique";
        stepper.appendChild(h("h2", { class: "fr-h4", tabindex: "-1", text: etape.titre }));
      } else {
        stepper.setAttribute("hidden", "");
      }

      if (intro) { intro.hidden = index > 0; }
      boutonPrecedent.parentNode.hidden = index <= 0;
      var derniere = index === total - 1;
      boutonSuivant.textContent = derniere ? (config.envoi && config.envoi.bouton || "Envoyer") : retourRelire ? "Revenir à la vérification" : "Suivant";

      // Indice : à la dernière étape visible, signaler que d'autres étapes existent mais sont masquées
      // par leurs conditions (réglable : config.envoi.indiceEtapes = false pour le retirer).
      var masqueesApres = false;
      if (derniere && etape && !(config.envoi && config.envoi.indiceEtapes === false)) {
        var posCourante = etapes.findIndex(function (e) { return e.id === etape.id; });
        if (etape.id === RELIRE) { posCourante = etapes.length; }
        masqueesApres = etapes.some(function (e, i) { return i > posCourante && !visibilite.etapes[e.id]; });
      }
      if (masqueesApres) { indiceEtapes.removeAttribute("hidden"); } else { indiceEtapes.setAttribute("hidden", ""); }

      if (options.titrePage && etape) {
        document.title = (total > 1 ? (etape.titre || "Étape " + (index + 1)) + " – Étape " + (index + 1) + " sur " + total + " – " : "") +
          (config.titre || "Questionnaire");
      }
      if (deplacerFocus) {
        var cible = stepper.querySelector("h2") || titre;
        if (!cible.hasAttribute("tabindex")) { cible.setAttribute("tabindex", "-1"); }
        cible.focus();
        if (cible.scrollIntoView) { cible.scrollIntoView({ block: "start" }); }
      }
    }

    function questionsDeLEtape(idEtape) {
      var etape = etapes.find(function (e) { return e.id === idEtape; });
      return (etape && etape.elements || []).filter(function (el) {
        return (el.genre === "question" || el.genre === "matrice" || el.genre === "repetable") && visibilite.elements[el.id];
      }).map(function (el) { return questions[el.id]; });
    }

    function afficherResumeErreurs(erreurs) {
      zoneAlerte.innerHTML = "";
      if (!erreurs.length) { return; }
      var liste = h("ul", {}, erreurs.map(function (e) {
        return h("li", {}, [h("a", {
          href: "#" + e.q.id, text: (e.q.element.libelle || e.q.element.colonne) + " : " + e.message,
          onclick: function (ev) { ev.preventDefault(); e.q.focus(); }
        })]);
      }));
      zoneAlerte.appendChild(h("div", { class: "fr-alert fr-alert--error fr-mb-4w", role: "alert" }, [
        h("h2", { class: "fr-alert__title", text: erreurs.length > 1 ?
          "Le formulaire contient " + erreurs.length + " erreurs" : "Le formulaire contient une erreur" }),
        liste
      ]));
    }

    function validerEtape(idEtape) {
      var erreurs = [];
      questionsDeLEtape(idEtape).forEach(function (q) {
        var msg = valider(q, !!(options.apercu && options.passerObligatoires));
        if (msg) { q.afficherErreur(msg); erreurs.push({ q: q, message: msg }); }
        else { q.effacerErreur(); }
      });
      afficherResumeErreurs(erreurs);
      if (erreurs.length) {
        zoneAlerte.focus();
        if (zoneAlerte.scrollIntoView) { zoneAlerte.scrollIntoView({ block: "start" }); }
      }
      return erreurs.length === 0;
    }

    function donneesAEnvoyer() {
      var champsGrist = {};
      var fichiers = {};
      Object.keys(questions).forEach(function (id) {
        if (!visibilite.elements[id]) { return; }
        var q = questions[id];
        if (q.famille === "matrice") {
          var rep = q.lireMatrice();
          Object.keys(rep).forEach(function (c) { champsGrist[c] = rep[c]; });
          return;
        }
        if (q.famille === "repetable") {
          q.sousQuestions().forEach(function (sq) { reponseVersGrist(sq, champsGrist, fichiers); });
          return;
        }
        reponseVersGrist(q, champsGrist, fichiers);
      });
      var sc = scoreCourant();
      if (sc && config.score.colonne) { champsGrist[config.score.colonne] = sc.score; }
      return { champs: champsGrist, fichiers: fichiers };
    }

    // Score (Réglages › Textes) : calculé sur les questions affichées, envoyé dans sa colonne, montré si demandé.
    function scoreCourant() {
      if (!config.score || !config.score.actif) { return null; }
      var v = {};
      Object.keys(questions).forEach(function (id) { if (questions[id].famille !== "matrice") { v[id] = questions[id].lire(); } });
      var s = M.calculerScore(config, v, visibilite.elements);
      return s.questions ? s : null;
    }
    var scoreEnvoye = null;
    var accuse = null;
    // Places limitées : ce que Grist a décidé pour cette réponse, lu juste après l'envoi.
    var inscriptions = [];
    async function lireInscriptions(rep) {
      var PL = global.PlacesLab;
      if (!PL || !options.places) { return []; }
      var choisis = PL.limitees(config).filter(function (el) { return questions[el.id] && visibilite.elements[el.id] && options.places[el.id]; })
        .map(function (el) { return { el: el, choix: questions[el.id].lire() }; }).filter(function (x) { return x.choix && options.places[x.el.id][x.choix]; });
      if (!choisis.length) { return []; }
      var etat = null;
      try { etat = options.lirePlaces ? await options.lirePlaces() : null; } catch (e) { etat = null; }
      if (etat) { options.places = etat; }
      return choisis.map(function (x) { return { question: x.el.libelle || "Votre choix", choix: x.choix, confirmee: etat ? global.PlacesLab.confirmee((etat[x.el.id] || {})[x.choix], idDepot(rep)) : null }; });
    }
    function blocInscriptions() {
      return inscriptions.map(function (i) {
        var t = i.confirmee === true ? ["success", "Votre place est confirmée", "Votre choix : "] : i.confirmee === false ? ["info", "Vous êtes en liste d'attente", "Ce choix est complet : "] : ["info", "Votre inscription est enregistrée", "Votre choix : "];
        return h("div", { class: "fr-alert fr-alert--" + t[0] + " fr-mb-4w qd-inscription" }, [h("h2", { class: "fr-alert__title", text: t[1] }),
          h("p", { text: t[2] + i.choix + "." + (i.confirmee === false ? " Si une place se libère, elle revient à la première personne de la liste." : i.confirmee === null ? " L'organisateur vous dira si une place vous est attribuée." : "") })]);
      });
    }

    // Numéro de ligne rendu par Grist à la création : il sert de numéro de dépôt (même formule que la colonne Depot_numero).
    function idDepot(rep) {
      var id = rep && rep.records && rep.records[0] && rep.records[0].id;
      return typeof id === "number" ? id : null;
    }
    function numeroDepot(id) {
      var pre = String((config.depot && config.depot.prefixe) || "D").replace(/[^A-Za-z0-9-]/g, "").slice(0, 10) || "D";
      return pre + "-" + ("00000" + id).slice(-Math.max(5, String(id).length));
    }

    // Récapitulatif des réponses affichées, relevé avant l'envoi (les tableaux de choix et blocs répétables ne sont pas détaillés).
    function construireRecapitulatif() {
      var lignes = [];
      Object.keys(questions).forEach(function (id) {
        var q = questions[id];
        if (!visibilite.elements[id] || q.famille === "matrice" || q.famille === "repetable" || !q.element) { return; }
        var v = q.lire(), t;
        if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) { t = "—"; }
        else if (typeof v === "boolean") { t = v ? "Oui" : "Non"; }
        else if (Array.isArray(v)) { t = v.map(String).join(", "); }
        else { t = String(v); }
        lignes.push([q.element.libelle || "Question", t]);
      });
      return lignes;
    }

    function blocAccuse() {
      var a = accuse;
      var quand = a.le.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
      var enfants = [h("h2", { class: "fr-h5", text: "Accusé de réception" })];
      enfants.push(h("p", { class: "fr-text--bold", text: a.id !== null ? "Numéro de dépôt : " + numeroDepot(a.id) : "Numéro de dépôt : indisponible" }));
      enfants.push(h("p", { class: "fr-text--sm", text: "Réponse envoyée le " + quand + " (heure de votre appareil)." }));
      if (a.id === null) { enfants.push(h("p", { class: "fr-text--sm", text: "Grist n'a pas renvoyé de numéro pour cet envoi : conservez cette page si vous en avez besoin." })); }
      if (a.recap && a.recap.length) {
        var dl = h("dl", { class: "qd-accuse__recap" }, []);
        a.recap.forEach(function (l) { dl.appendChild(h("dt", { text: l[0] })); dl.appendChild(h("dd", { text: l[1] })); });
        enfants.push(h("details", { class: "qd-accuse__details", open: "" }, [h("summary", { text: "Récapitulatif de vos réponses" }), dl]));
      }
      enfants.push(h("button", { type: "button", class: "fr-btn fr-btn--secondary fr-icon-printer-line fr-btn--icon-left qd-accuse__imprimer", text: "Imprimer ou enregistrer en PDF", onclick: function () { window.print(); } }));
      return h("div", { class: "fr-callout fr-mb-4w qd-accuse" }, enfants);
    }

    function afficherSucces() {
      var env = config.envoi || {};
      conteneur.innerHTML = "";
      var enfants = [
        h("h1", { class: "qd-titre", text: config.titre || "Questionnaire" }),
        h("div", { class: "fr-alert fr-alert--success fr-mb-4w", role: "status", tabindex: "-1" }, [
          h("h2", { class: "fr-alert__title", text: env.titreConfirmation || "Votre réponse a bien été envoyée" }),
          env.messageConfirmation ? h("div", { html: formater(env.messageConfirmation) }) : h("p", { text: "Merci pour votre participation." })
        ])
      ];
      if (scoreEnvoye && config.score.afficher) {
        var msg = (config.score.message || "Votre score : {score} sur {max}.").replace(/\{score\}/g, String(scoreEnvoye.score).replace(".", ",")).replace(/\{max\}/g, String(scoreEnvoye.max).replace(".", ","));
        enfants.push(h("div", { class: "fr-callout fr-mb-4w qd-score" }, [h("p", { class: "fr-callout__text", html: formater(msg) })]));
      }
      blocInscriptions().forEach(function (n) { enfants.push(n); });
      if (accuse) { enfants.push(blocAccuse()); }
      if (env.autreReponse) {
        enfants.push(h("button", {
          type: "button", class: "fr-btn fr-btn--secondary", text: "Envoyer une autre réponse",
          onclick: function () { monter(conteneur, options); }
        }));
      }
      enfants.forEach(function (n) { conteneur.appendChild(n); });
      var alerte = conteneur.querySelector(".fr-alert");
      alerte.focus();
      if (options.titrePage) { document.title = (env.titreConfirmation || "Réponse envoyée") + " – " + (config.titre || "Questionnaire"); }
    }

    function afficherErreurEnvoi(message) {
      zoneAlerte.innerHTML = "";
      zoneAlerte.appendChild(h("div", { class: "fr-alert fr-alert--error fr-mb-4w", role: "alert" }, [
        h("h2", { class: "fr-alert__title", text: "Votre réponse n'a pas pu être envoyée" }),
        h("p", { text: message || "Une erreur est survenue. Vérifiez votre connexion puis réessayez." })
      ]));
      zoneAlerte.focus();
    }

    async function envoyer() {
      if (envoiEnCours) { return; }
      var piegeRempli = formulaire.querySelector("#qd-site").value !== "";
      var donnees = donneesAEnvoyer();
      if (options.apercu) {
        zoneAlerte.innerHTML = "";
        zoneAlerte.appendChild(h("div", { class: "fr-alert fr-alert--info fr-mb-4w", role: "status" }, [
          h("h2", { class: "fr-alert__title", text: "Aperçu : rien n'a été enregistré" }),
          h("p", { text: "Données qui seraient envoyées à Grist :" }),
          h("pre", { class: "qd-apercu-donnees", text: JSON.stringify(donnees.champs, null, 2) +
            (Object.keys(donnees.fichiers).length ? "\n+ fichiers : " + Object.keys(donnees.fichiers).join(", ") : "") })
        ]));
        zoneAlerte.focus();
        return;
      }
      if (piegeRempli) { afficherSucces(); return; }
      var fermeEntreTemps = periodeReponse(config.ouverture, new Date());
      if (fermeEntreTemps && !options.apercu) {
        zoneAlerte.innerHTML = "";
        zoneAlerte.appendChild(h("div", { class: "fr-alert fr-alert--error", role: "alert" }, [h("h2", { class: "fr-alert__title", text: fermeEntreTemps.titre }), h("p", { text: "Votre réponse n'a pas été envoyée. " + fermeEntreTemps.texte })]));
        zoneAlerte.focus();
        return;
      }
      envoiEnCours = true;
      boutonSuivant.disabled = true;
      boutonSuivant.textContent = "Envoi en cours…";
      try {
        var recap = config.depot && config.depot.actif && config.depot.recapitulatif !== false ? construireRecapitulatif() : null;
        var reponseServeur = await options.envoyer(donnees.champs, donnees.fichiers);
        if (brouillon) { brouillon.effacer(); }
        accuse = config.depot && config.depot.actif ? { id: idDepot(reponseServeur), le: new Date(), recap: recap } : null;
        scoreEnvoye = scoreCourant();
        inscriptions = await lireInscriptions(reponseServeur);
        afficherSucces();
      } catch (e) {
        envoiEnCours = false;
        boutonSuivant.disabled = false;
        afficherEtape(false);
        afficherErreurEnvoi(e && e.message);
      }
    }

    formulaire.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!validerEtape(etapeCourante)) { return; }
      var visibles = etapesVisibles();
      var index = visibles.findIndex(function (e) { return e.id === etapeCourante; });
      if (index < visibles.length - 1) {
        etapeCourante = visibles[index + 1].id;
        if (retourRelire) {
          // Une correction peut avoir fait apparaître une question obligatoire plus loin : on y conduit, sinon retour à la vérification.
          var incomplete = visibles.filter(function (e) { return e.id !== RELIRE && questionsDeLEtape(e.id).some(function (q) { return valider(q, !!(options.apercu && options.passerObligatoires)); }); })[0];
          if (incomplete) { etapeCourante = incomplete.id; } else { etapeCourante = RELIRE; }
        }
        afficherEtape(true);
      } else {
        envoyer();
      }
    });

    boutonPrecedent.addEventListener("click", function () {
      var visibles = etapesVisibles();
      var index = visibles.findIndex(function (e) { return e.id === etapeCourante; });
      if (index > 0) {
        retourRelire = false;
        zoneAlerte.innerHTML = "";
        etapeCourante = visibles[index - 1].id;
        afficherEtape(true);
      }
    });

    function surChangement(ev) {
      var n = ev.target.closest && ev.target.closest(".qd-element");
      if (n) {
        var q = questions[n.getAttribute("data-element")];
        if (q && q.rafraichirErreurs) { q.rafraichirErreurs(); }
        else if (q && n.querySelector(".fr-message--error") && !valider(q)) { q.effacerErreur(); }
      }
      appliquerVisibilite();
    }
    formulaire.addEventListener("input", surChangement);
    formulaire.addEventListener("change", surChangement);

    // Reprise de saisie : la saisie est gardée dans l'onglet (sessionStorage) pour survivre à un rechargement de la page.
    // Elle disparaît à la fermeture de l'onglet (poste partagé) et après l'envoi. Désactivable (Réglages › Textes).
    var brouillon = null;
    if (!options.apercu && !(config.envoi && config.envoi.brouillon === false)) {
      brouillon = (function () {
        var cle = "qd-brouillon:" + location.pathname + "|" + (config.majLe || config.titre || "");
        var minuterie = null;
        function stock() { try { return window.sessionStorage; } catch (e) { return null; } }
        function champsSaisis() {
          return Array.prototype.filter.call(formulaire.querySelectorAll("input, select, textarea"), function (e) {
            return e.id !== "qd-site" && ["file", "password", "button", "submit", "reset", "hidden"].indexOf(e.type) < 0;
          });
        }
        function cleChamp(e, i) { return e.id || ("n" + i); }
        function enregistrer() {
          var st = stock(); if (!st) { return; }
          var vals = {};
          champsSaisis().forEach(function (e, i) { vals[cleChamp(e, i)] = (e.type === "checkbox" || e.type === "radio") ? (e.checked ? 1 : 0) : e.value; });
          try { st.setItem(cle, JSON.stringify({ etape: etapeCourante, vals: vals })); } catch (e) { /* stockage plein ou refusé */ }
        }
        function planifier() { clearTimeout(minuterie); minuterie = setTimeout(enregistrer, 300); }
        formulaire.addEventListener("input", planifier);
        formulaire.addEventListener("change", planifier);
        function effacer() { clearTimeout(minuterie); var st = stock(); if (st) { try { st.removeItem(cle); } catch (e) { /* rien */ } } }
        function restaurer() {
          var st = stock(), brut = null, d = null;
          if (!st) { return false; }
          try { brut = st.getItem(cle); d = brut ? JSON.parse(brut) : null; } catch (e) { d = null; }
          if (!d || !d.vals) { return false; }
          var touche = false;
          champsSaisis().forEach(function (e, i) {
            var k = cleChamp(e, i);
            if (!Object.prototype.hasOwnProperty.call(d.vals, k)) { return; }
            var v = d.vals[k];
            if (e.type === "checkbox" || e.type === "radio") { if (e.checked !== !!v) { e.checked = !!v; touche = true; } }
            else if (e.value !== v) { e.value = v; touche = true; }
            else { return; }
            e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true }));
          });
          if (!touche) { return false; }
          appliquerVisibilite();
          if (d.etape && (visibilite.etapes[d.etape] || (avecRelecture && d.etape === RELIRE))) { etapeCourante = d.etape; afficherEtape(false); }
          return true;
        }
        return { effacer: effacer, restaurer: restaurer };
      })();
    }

    if (!etapes.length) {
      formulaire.hidden = true;
      conteneur.appendChild(h("p", { text: "Ce questionnaire ne contient encore aucune étape." }));
    }
    appliquerVisibilite();
    if (brouillon && etapes.length && brouillon.restaurer()) {
      var infoReprise = h("div", { class: "fr-alert fr-alert--info fr-alert--sm fr-mb-3w qd-reprise", role: "status" }, [
        h("p", { text: "Votre saisie précédente a été retrouvée sur cet appareil. Elle est gardée jusqu'à l'envoi ou la fermeture de l'onglet." }),
        h("button", { type: "button", class: "fr-btn fr-btn--tertiary fr-btn--sm fr-mt-1w", text: "Effacer et recommencer", onclick: function () { brouillon.effacer(); monter(conteneur, options); } })
      ]);
      conteneur.insertBefore(infoReprise, conteneur.firstChild);
    }

    return {
      rafraichir: appliquerVisibilite,
      allerA: function (idEtape) {
        if (visibilite.etapes[idEtape]) { etapeCourante = idEtape; afficherEtape(false); }
      }
    };
  }

  global.QuestionnaireRendu = {
    monter: monter,
    element: construireElement,
    periodeReponse: periodeReponse,
    formater: formater,
    echapper: echapper,
    h: h
  };
})(typeof window !== "undefined" ? window : globalThis);
