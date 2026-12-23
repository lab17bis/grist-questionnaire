# Journal des modifications

Les fichiers publiés ne sont jamais retirés : chaque version ajoute ou corrige, sans casser l'existant.

## Version 2, 2026-12-23

- Version 2 : une nouvelle adresse, `v2/`. La version 1 reste en service, inchangée. Pour changer, remplacez `v1` par `v2` dans l'adresse du widget ; tables et réglages sont repris tels quels.
- Places limitées par choix : nombre de places restantes affiché, liste d'attente ou choix fermé, confirmation après l'envoi.
- Grist attribue les places dans l'ordre d'arrivée (colonne calculée `Inscription`) : supprimer une réponse libère sa place.
- Le document reste fermé au public : les visiteurs reçoivent seulement des nombres.
- Bandeau de chiffres des statistiques harmonisé dans tous les widgets : même présentation, mêmes repères au téléphone et en thème sombre.

## 2026-12-23

- Tableau plus large que l'écran : il défile aussi au clavier dans Safari.
- Relire ses réponses avant l'envoi et corriger une étape (réglage, désactivé dans les questionnaires existants).
- Démonstration sans Grist : `formulaire.html?demo`.
- Un champ obligatoire vide ou mal rempli est signalé sous le champ, et le curseur s'y place.
- Clavier et lecteurs d'écran : à chaque changement d'écran, le titre reçoit le focus ; il est repris dans le titre de l'onglet du navigateur. Seuls les messages courts sont annoncés, pas la page entière.
- Thème clair, sombre ou automatique : un seul choix dans le pied de page, commun à tous les widgets.
- Éditeur : dupliquer une question, un tableau, un texte ou un média ; la copie d'une question a sa propre colonne.
- Pied de page : liens obligatoires (mentions légales, données personnelles, cookies) et déclaration d'accessibilité à renseigner dans « En-tête et pied » ; la déclaration suit le modèle officiel et s'affiche depuis la mention du pied de page. L'onglet Publication signale ce qui manque pour une page publique.
- Volets dépliants : présentation de l'accordéon du DSFR.
- Éditeur : la barre et ses rubriques suivent le DSFR (navigation principale, puis onglets posés sur le panneau) ; « Enregistrer » est centré dans sa ligne ; sur un écran étroit, la navigation passe dessous et défile.
- Tableau de choix : sur ordinateur, les pastilles sont centrées sous leur colonne ; sur téléphone, chaque ligne devient une question avec ses réponses en dessous.

## 2026-12-22 (corrections issues de l'audit)
- Téléphone : les sous-rubriques des réglages s'affichent sous les onglets, et non plus au-dessus ; plus de débordement en largeur.
- Pages publiques : un bandeau prévient quand le document affiché est hébergé sur un serveur qui n'est pas reconnu comme un serveur de l'administration (`commun/instances.js`). Rien n'est bloqué. Copie hébergée ailleurs : ajoutez votre serveur à la liste.
- La page ne charge plus rien depuis jsDelivr : styles et icônes du DSFR sont dans `vendor/dsfr/`.
- Publication : contrôle rapide des pages (`tests/test_fumee.py`), étiquette à chaque version stable (`outils/publier-version.sh`) et retour arrière (`outils/revenir-version.sh`).

## 2026-12-18 (détail du compteur de visites)
- Compteur de visites : `commun/visites.js` recopié (nouvel appel facultatif `VisitesLab.evenement()` pour compter une action sur un élément ; colonnes `Action` et `Element` de la table `Visites`, ajoutées par le bouton *Activer le suivi détaillé* de l'onglet Statistiques ; un document sans ces colonnes continue de fonctionner tel quel). Cet outil ne compte aucun élément : rien ne change pour lui ; la case du détail se règle dans l'onglet Statistiques quand il en a un.

## 2026-12-16 (dépôt, accusé, reprise de saisie)
- **Numéro de dépôt et date de réception** : colonnes `Depot_numero` (numéro de ligne Grist, début réglable), `Recu_le` (NOW() à la création) et `Dans_periode` (réponse arrivée dans la période de réponse, heure de Paris), créées à l'enregistrement quand l'option est cochée (*Textes*). Les réponses hors période sont marquées, pas refusées.
- **Accusé de réception** à la confirmation : numéro, date, récapitulatif des réponses (facultatif), impression ou PDF.
- **Reprise de saisie** : la saisie survit à un rechargement de la page (onglet seulement, effacée à l'envoi) ; désactivable. Rien ne change pour les questionnaires existants : les trois options sont neutres tant qu'elles ne sont pas réglées, sauf la reprise de saisie, active par défaut.

## 2026-12-15 (Recherche établissement)
- Recherche d'établissement : un critère de recherche par mot (« lycée jean jaurès reims » trouve le bon établissement en premier)

## 2026-12-15 (Alertes de logique)
- Éditeur : alerte immédiate (sur l'élément et en tête) quand une condition vise une question placée après ou elle-même, sans rien verrouiller

## 2026-12-15 (Champs et démo)
- Bloc répétable : champs empilés dans l'éditeur ; jours de la semaine acceptés pour les dates ; champs commune, EPCI et pays (avec colonnes remplies) ; menu d'insertion classé par fonction comme Démarche Numérique ; démo « Séjour à Édimbourg » (exemples/sejour-edimbourg.json) montrant tous les champs

## 2026-12-15 (démo complète)
- L'exemple `exemples/questionnaire-demo-complet.json` gagne une étape « Contrôles de saisie et lieux » : texte formaté, nombre positif, date de naissance, civilité, listes liées, bloc répétable, adresse et établissement (colonnes à ajouter à la table de démonstration).

## 2026-12-15 (adresse et établissement)
- Nouveaux champs **Adresse postale** (Base adresse nationale) et **Établissement scolaire** (annuaire de l'éducation) : suggestions pendant la saisie, réponse toujours libre, colonnes liées (commune, département, région, UAI…) cochées dans l'éditeur et créées à l'enregistrement. Rien ne change pour les questionnaires existants.

## 2026-12-15 (bloc répétable, champs contrôlés)
- Nouveau **bloc répétable** (menu *Insérer un nouveau champ*) : des champs répétés de 1 à 10 fois, avec minimum et maximum, une colonne par champ et par répétition (« Responsable 1 - Nom »…) créée à l'enregistrement ; chaque champ du bloc se règle (intitulé, type, choix, obligatoire). Nouveaux contrôles de saisie : **texte formaté** (mode simple ou expression régulière avec indication, message d'erreur et exemple de test), nombre positif et décimales limitées, dates (naissance, passé, futur, bornes), **civilité**, **deux listes déroulantes liées**. Les styles de texte s'appellent désormais *Titre de section* et *Explication (encadré à liseré bleu)*. Rien ne change pour les questionnaires existants.

## 2026-12-15 (menu unique, tableaux, aperçu, colonnes libres)
- Un seul menu **Insérer un nouveau champ** (colonne existante, nouvelle question, bloc de texte, tableau de choix, média) dans la vue Liste et dans le « + » de la vue Construction. **Conditions sur les cases d'un tableau** : chaque ligne devient une cible possible d'une règle (la colonne cochée ouvre ou masque la suite) ; les lignes ont un identifiant stable et suivent leur renommage. **Aperçu** : case *Passer les champs obligatoires* (cochée par défaut). **Colonnes de la table qui ne sont pas des questions** : panneau avec compteur, *Ajouter comme question*, et suppression des colonnes inutiles (cochées une à une, nombre de réponses affiché, confirmation, refus si la version enregistrée les utilise encore) ; la configuration mémorise les colonnes créées par le widget (colonnesCreees).

## 2026-12-15 (alignement des réglages)
- Construction : les champs des réglages (et des options avancées) sont alignés d'une colonne à l'autre, même quand un libellé passe sur deux lignes (étiquette, champ et aide sur des lignes communes).

## 2026-12-15 (mode Construction, réglages allégés)
- Construction : les **valeurs d'une condition** sur une question à choix se choisissent dans un menu déroulant (même apparence que *Condition*) qui résume la sélection, reste ouvert pendant la coche et se referme d'un clic ailleurs. Les **réglages** d'une fiche ne répètent plus ce qui se modifie dans la fiche (intitulé, propositions, étape) ; les options rares (préremplissage, exemple de saisie, longueur, bornes, choix exclusif, ordre aléatoire, réponse par défaut, points) sont rangées dans *Options avancées*, repliées sauf si l'une est déjà réglée. Correction : un clic sur un bouton juste après une saisie dans un réglage n'est plus perdu par le redessin. La vue Liste est inchangée.

## 2026-12-15 (mode Construction pleine page)
- Mode Construction **pleine largeur, sans volet de droite**, façon éditeur de Démarche Numérique : une fiche par élément (barre du type et *Obligatoire* en haut, rendu DSFR, réglages ouverts dans la fiche choisie, logique conditionnelle, pied avec numéro, ↑ ↓, *Déplacer après…* et suppression). Libellés en capitales, champs gris. Logique refaite : mêmes trois cellules (question visée, condition, valeur) pour tous les types de question, valeurs d'une question à choix en cases dans un cadre, mise en page qui se replie sur deux lignes quand la fiche est étroite. La vue Liste est inchangée.

## 2026-12-15 (mode Construction, suite)
- Mode Construction : **propositions modifiables sur place** (renommer, retirer, ajouter ; les règles, la réponse par défaut, le choix exclusif et les points suivent) ; **logique conditionnelle sous chaque question et sous chaque étape**, à la manière de l'éditeur de Démarche Numérique (bascule, lignes *Afficher si* / *Et* / *Ou*, question, condition, valeur, *Ajouter une condition*) ; case *Obligatoire* alignée à droite de la barre du bloc. La vue Liste garde la logique dans le panneau de droite ; en Construction, le panneau renvoie à la section placée sous la question.

## 2026-12-15 (mode Construction)
- *Réglages › Questions* : bascule **Liste / Construction**. Le mode Construction montre le questionnaire tel qu'il s'affichera, au DSFR : intitulé modifiable sur place, case *Obligatoire* sur chaque bloc, glisser-déposer (y compris d'une étape à l'autre), bouton *+* pour insérer un élément entre deux blocs. Le panneau des propriétés reste à droite et le questionnaire suit la saisie. La vue Liste et l'onglet Aperçu sont inchangés ; le choix de l'affichage est gardé par le navigateur.
- Rendu : un élément du questionnaire peut être rendu seul (`QuestionnaireRendu.element`), utilisé par le formulaire et par le mode Construction. Aucun changement pour les personnes qui répondent.

## 2026-12-15 (modèle)
- Modèle `.grist` : les widgets pointent vers l'adresse stable `…/v1/` (au lieu de la version en cours à la racine du dépôt).

## 2026-12-09 (mise en page, score)
- Mise en page, suite : un volet repliable (`<details>`) ne fait plus déborder les champs de 2 rem ; le fichier partagé `commun/espacement.css` règle l'espace entre cases à cocher, champs et boutons dans tout le widget.
- Correction : des cases à cocher, des champs ou des boutons qui se suivaient se touchaient (par exemple « Proposer d'envoyer une autre réponse » et « Prévenir quand des étapes sont masquées » dans l'onglet *Textes* ; les boutons Monter et Descendre d'un classement). L'espacement est désormais le même dans tous les onglets de l'éditeur.
- Le score n'est plus proposé dans l'éditeur. Un questionnaire qui l'a déjà activé continue de calculer son score et garde ses réglages.

## 2026-12-08 (colonnes vides, exemple complet)
- Amélioration : une étape dont tous les éléments sont masqués par leurs conditions est sautée au lieu de s'afficher vide. Le bouton « Envoyer » apparaît donc à la vraie dernière étape visible.
- Correction : la phrase « Les étapes qui ne correspondent pas à vos réponses ne sont pas affichées » s'affichait à toutes les étapes sur la page publique (le style du DSFR annulait l'attribut `hidden`). Elle n'apparaît de nouveau qu'à la dernière étape, quand des étapes sont masquées par leurs conditions.
- Correction : une colonne ajoutée sans formule (ce que Grist crée à l'ajout d'une colonne, y compris par *Nouvelle colonne* dans l'éditeur) est une colonne « vide » pour Grist. L'éditeur la traitait comme une formule et l'écartait du formulaire publié : champs et listes liées manquants. Elle est désormais traitée comme une colonne de données ; les nouvelles colonnes sont créées comme telles. Les documents déjà en service en profitent sans rien changer. Nouveau test `tests/test_colonnes_vides.py`.
- Nouvel exemple `exemples/questionnaire-demo-complet.json` : tous les types de blocs, de médias et de questions, avec étape et éléments conditionnels (médias de démonstration dans `exemples/media/`), et `tests/test_demo_complet.py` qui vérifie chaque champ.

## 2026-12-08 (étapes masquées signalées, configuration illisible signalée)
- Dernière étape visible : quand d'autres étapes existent après elle mais sont masquées par leurs conditions, la page affiche « Les étapes qui ne correspondent pas à vos réponses ne sont pas affichées. » au-dessus du bouton d'envoi. Réglable dans Textes › Envoi (case *Prévenir quand des étapes sont masquées par leurs conditions*, activée par défaut). Sans étape masquée, rien ne change.
- Configuration illisible (JSON invalide ou sans étapes) : la page affiche un avertissement au lieu de basculer sans rien dire sur un formulaire simplifié. Une table jamais configurée reste sans avertissement.
- Nouveaux tests `tests/test_indice_etapes.py` et `tests/test_config_illisible.py` ; empreinte de sécurité de `formulaire.html` mise à jour.

## 2026-12-03 (formulaire Grist créé depuis l'éditeur)
- Exemple de score renommé `exemples/questionnaire-avec-score.json` (intitulé neutre, sans mention d’« autodiagnostic ») ; le mot est aussi retiré des textes du widget. L’ancien fichier reste dans `v1/`.
- Onglet Publication : le bouton *Créer et publier le formulaire Grist* crée le formulaire sur la table du questionnaire (champs du questionnaire et colonne de configuration), le publie, puis demande de coller son lien une seule fois (Grist ne le donne pas aux widgets). La marche à la main reste disponible. Un formulaire déjà présent est complété, jamais recréé.

## 2026-12-03 (filtre des listes par l'adresse)
- Question de référence : `?filtre_<Colonne>=1,2,3` limite la liste aux lignes de ces numéros (les propositions d'une seule consultation, par exemple). Sans le paramètre, rien ne change.

## 2026-12-03 (statistiques de visite)
- Exemple `exemples/questionnaire-avec-score.json` (score sur 10, une question conditionnelle) ; le document de démonstration contient ce questionnaire, publié et connecté.
- Correction : le formulaire public restait sur « Chargement du questionnaire… » (empreinte de sécurité de la page non mise à jour après l'ajout du compteur, entre 13 h 04 et 13 h 30 le 3 décembre). Nouveau test `tests/test_csp.py`.
- Onglet *Statistiques* dans l'éditeur : visites des pages du document (pages publiques et vues dans Grist) par jour ou par mois, par heure et par page. Compteur commun à tous les widgets (`commun/visites.js`) : une table `Visites` et un formulaire publié (droit d'ajout seul), créés d'un clic ; rien qui identifie une personne (ni adresse, ni cookie) ; robots déclarés, navigateurs pilotés et pages restées moins de 3 secondes sans action non comptés. Facultatif : sans mise en route, rien ne change. Le formulaire technique créé porte un titre explicite (« Compteur de visites », à ne pas remplir).
- Le lien du compteur de visites est copié dans la configuration à l'enregistrement : la page publique du questionnaire compte ses visites.

## 2026-12-03 (score)
- Score facultatif, pour un quiz ou une évaluation (*Réglages › Textes › Score*) : des points par réponse pour les questions de choix unique, de choix multiples et oui / non (négatifs et décimales acceptés), et la note d'une échelle si on coche « Compter la note dans le score ». Seules les questions affichées comptent. Le score est envoyé dans une colonne numérique (créée à l'enregistrement si elle manque) et peut être montré à la personne après l'envoi (« Votre score : {score} sur {max}. »). Sans réglage, rien ne change.

## 2026-12-02 (passerelles entre outils)
- README : limites mises à jour (le pré-remplissage par l'adresse existe ; score et jauge par option non disponibles) ; principe « seul ou relié » dans les données partagées.

## 2026-12-01 (import JSON)
- Correction : l'import d'une configuration JSON ne créait pas les colonnes absentes de la table, et l'éditeur affichait « Enregistré » alors que les réponses n'auraient pas été gardées. Les colonnes manquantes (questions, précision de « Autre », lignes de tableau) sont maintenant listées à l'import puis créées à l'enregistrement, sous le nom du JSON, avec leur type et leurs choix.
- Une question qui pointe vers une colonne absente n'est plus enregistrée en silence : message d'erreur, statut « Non enregistré ».
- Onglet Publication : toutes les colonnes du questionnaire sont ajoutées au formulaire Grist publié à la connexion, et celles qui en manquent sont signalées.
## 2026-12-01 (Autre et choix exclusif)
- Correction : la case « Autre » et le champ « Précisez » avaient le même identifiant HTML ; cliquer sur « Précisez » cochait ou décochait « Autre ». Chacun a maintenant son identifiant.
- Nouveau réglage « Choix exclusif » pour une question à choix multiples : cocher ce choix (par exemple « Aucun ») décoche les autres, et cocher un autre le décoche.

## 2026-11-28 (période de réponse, réponses préremplies figées)
- **Période de réponse** (onglet *Textes*) : dates d'ouverture et de clôture, message après la clôture. En dehors de la période, la page affiche un message au lieu du formulaire ; une réponse envoyée après la clôture (page restée ouverte) est refusée. Contrôle fait dans le navigateur.
- Réglage par question « Si la réponse est préremplie par l'adresse » : modifiable (par défaut), affichée sans modification, ou masquée. Sans effet si la valeur n'est pas reconnue.

## 2026-11-28 (références préremplies, connexion)
- Préremplissage par l'adresse étendu aux questions à référence (liste déroulante ou boutons) : `?pre_<Colonne>=` accepte l'identifiant de la ligne ou son libellé affiché (par exemple `?pre_Consultation=4` dans le lien de vote de grist-consultation).
- Publication : un lien refusé par Grist (erreur 404) n'est plus gardé comme lien à diffuser ; le message indique de copier le lien donné par le bouton « Partager » de la page du formulaire publié.

## 2026-11-28 (préremplissage par l'adresse)
- Une question peut être préremplie par l'adresse : `?pre_<Colonne>=valeur` (lu aussi après `#`). Utilisé par les liens de vote personnels de grist-consultation (`?pre_Code=…`). La valeur reste modifiable.
- Nouveau test `tests/test_preremplissage.py`.

## 2026-11-27 (accès au document)
- Barre de l'éditeur : le nom du widget et son statut restent sur une ligne ; la barre ne change plus de hauteur quand le statut passe à « non enregistré ».
- Dans Grist, quand le widget ne peut pas lire le document (accès complet non accordé, ou compte sans droit de lecture), un message le dit et indique quoi faire, au lieu d'un outil vide ou d'un écran d'installation. Contrôle commun, dans `commun/barre.js`.

## 2026-11-27 (export et import dans Réglages)
- L'export et l'import des réglages en JSON quittent l'onglet Publication : ils forment le sous-onglet « Export et import » de Réglages. Le contenu et le fonctionnement ne changent pas.

## 2026-11-27 (barre commune de l'éditeur)
- Barre commune à tous les widgets (fichier partagé `commun/barre.js` et `commun/barre.css`) : nom du widget et statut à gauche, onglets Réglages, En-tête et pied, Aperçu, Publication au centre, Enregistrer à droite ; barre collante en haut de l'écran.
- Les rubriques propres à l'éditeur deviennent des sous-onglets de Réglages.

## 2026-11-27 (publication réservée)

### Ajouté

- Onglet Publication : rappel de la différence entre page publique et accès réservé aux personnes invitées, avec un lien réservé à copier pour le catalogue.

## 2026-11-26 (vérifications)

### Vérifié
- Envoi anonyme depuis une page d'un autre domaine : texte, choix multiples avec « Autre », date et heure, heure, lien, classement, tableau, courriel, y compris dans les colonnes ajoutées au formulaire après sa publication.
- Écriture de la configuration depuis une page Grist en pleine page (`?style=light`).

### Modifié
- Le dépôt de fichiers n'est plus proposé : Grist refuse l'enregistrement d'un fichier déposé par une personne anonyme (« Cannot access attachment »). L'éditeur ne propose plus le type « Fichiers joints » ni les colonnes fichier existantes, et signale une question fichier déjà présente dans une configuration. Pour récupérer un document, utiliser une question de type adresse web.

## 2026-11-26

### Ajouté
- Nouveaux types de réponse : adresse web (lien), heure, date et heure (colonne Grist avec fuseau Europe/Paris, valeur enregistrée en secondes comme Grist l'attend).
- Options facultatives par question : nombre minimal et maximal de choix, choix « Autre » avec précision (colonne dédiée créée à l'enregistrement), réponse par défaut, ordre aléatoire des choix, libellé du milieu sur une échelle.
- Classement par ordre : glisser-déposer et boutons Monter / Descendre, annonce vocale de la position, réponse dans une seule cellule (liste de choix ordonnée).
- Tableau de choix (matrice) : une colonne de choix par ligne, créée à l'enregistrement ; réponse exigée par ligne si le tableau est obligatoire.
- Médias dans la page : image (texte alternatif réclamé), son et vidéo (transcription réclamée), PDF intégré ou en lien. Adresses `https://` uniquement.
- Éditeur : éléments déplaçables par glisser-déposer, d'une étape à l'autre, en plus des boutons.
- Les colonnes créées par le questionnaire (précision « Autre », lignes de tableau) sont ajoutées automatiquement au formulaire publié à la connexion.
- Politique de sécurité : `media-src` ouvert aux adresses `https:` pour lire son et vidéo.
- Tests automatiques du rendu public et de l'éditeur (`tests/`).

### Corrigé
- Éditeur : un clic sur un bouton juste après une saisie de texte pouvait être perdu, car la liste de gauche était reconstruite pendant le clic. Seul l'intitulé est maintenant mis à jour sur place.

## 2026-11-25 (mention de conception)

### Ajouté
- Mention discrète en pied de page, sur l'outil comme sur ses pages publiques : « Widget conçu par le Lab 17 bis, le laboratoire d'innovation publique de l'académie de Reims ».

## 2026-11-25 (audit de sécurité)

### Sécurité
- Les liens venant des données ou des réglages sont vérifiés par le navigateur lui-même : une adresse déguisée (« java⇥script: » avec tabulation, retour à la ligne ou caractère de contrôle) n'est plus acceptée. Elle permettait, sur le portail, d'exécuter du script au clic depuis une adresse fabriquée.
- Politique de sécurité de contenu stricte : seuls les scripts du site, l'API Grist et les scripts de la page connus par leur empreinte peuvent s'exécuter. L'évaluation de texte (« unsafe-eval ») reste permise : l'API officielle de Grist en a besoin (sans elle, les widgets restaient bloqués sur « Chargement… » dans Grist le 25/11 au matin). Un script injecté (lien javascript:, attribut onerror…) est bloqué même si un filtre le laissait passer.
- Feuilles de style du DSFR chargées depuis le CDN : empreinte d'intégrité (SRI), le navigateur refuse un fichier modifié.
- Code d'intégration (iframe) : le titre est échappé, un guillemet ne casse plus le code collé sur un autre site.

## 2026-11-24 (durcissement)

### Sécurité
- Les pages ajoutent une politique de sécurité de contenu minimale (pas d'objets embarqués, pas de balise base).

## 2026-11-24

### Modifié
- Documentation : l'outil de consultation s'appelle désormais `grist-consultation` (ancien nom `grist-decision`).
