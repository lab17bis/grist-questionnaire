# grist-questionnaire

> **Widget de mise en page pour Grist, clé en main.** Il transforme une table Grist en questionnaire en ligne au Système de design de l'État (DSFR), avec logique conditionnelle et plusieurs étapes. Les réponses arrivent dans la table Grist.

Tout se règle dans Grist, sans toucher au code : questions, étapes, conditions, textes, en-tête et pied de page. Le dépôt ne contient que le code : aucune donnée, aucune réponse.

## À quoi ça sert

Le formulaire natif de [Grist](https://lasuite.numerique.gouv.fr/produits/grist) ne gère ni la logique conditionnelle, ni les questionnaires en plusieurs étapes, et son apparence n'est pas celle des sites de l'État. Ce widget comble ces manques, dans l'esprit d'outils comme Tally, en restant dans l'écosystème de l'État (Grist de La Suite numérique, DSFR).

| Page | Pour qui | Rôle |
| --- | --- | --- |
| `editeur.html` | La personne qui conçoit le questionnaire | Widget à placer dans un document Grist : étapes, questions, textes, conditions, en-tête et pied de page, aperçu, publication |
| `formulaire.html` | Les personnes qui répondent | Page web autonome au DSFR, en pleine page, accessible par un lien public ou intégrable dans un autre site |

Usages possibles : inscription à un événement, demande d'accompagnement, appel à projets, enquête, recueil de besoins, candidature…

## Ce que le widget sait faire

- **Logique conditionnelle** : une étape, une question ou un bloc de texte s'affiche seulement si les réponses précédentes le justifient.
  - Règles combinées par ET ou par OU.
  - Opérateurs adaptés au type de question : est / n'est pas, contient, supérieur / inférieur, avant / après, coché / non coché, renseigné / non renseigné.
  - Conditions en cascade : une question masquée compte comme vide.
  - Indice automatique (désactivable) quand la dernière étape affichée n'est pas la dernière du questionnaire, pour ne pas faire croire à une fin prématurée.
  - Une étape masquée est sautée, et les réponses aux questions masquées ne sont pas envoyées.
- **Plusieurs étapes**, avec l'indicateur d'étapes du DSFR.
- **Notes sur une échelle** réglable (de 1 à 5, de 0 à 10…), avec le sens des notes extrêmes, pour les enquêtes de satisfaction.
- **Types de réponse** : texte court ou long, adresse électronique, téléphone, adresse web (lien), nombre, note sur une échelle, date, heure, date et heure, choix unique, choix multiples, oui / non, case d'accord, références vers une autre table.
- **Options de réponse** (toutes facultatives, réglées question par question) :
  - nombre minimal et maximal de choix pour les choix multiples ;
  - choix « Autre » avec champ de précision, enregistré dans une colonne dédiée (créée quand on enregistre la question) ;
  - choix exclusif : cocher un choix (par exemple « Aucun ») décoche les autres, et inversement ;
  - réponse par défaut ;
  - réponse préremplie par l'adresse : `?pre_<Colonne>=valeur` remplit la question liée à cette colonne (par exemple `?pre_Code=K7P2QX`, utilisé par les liens de vote personnels de grist-consultation). Pour une référence, la valeur est l'identifiant de la ligne ou son libellé affiché (`?pre_Consultation=4`). Par défaut la personne peut encore la modifier ; chaque question peut aussi l'afficher sans modification possible, ou la masquer (la valeur est quand même envoyée). Si la valeur n'est pas reconnue, la question reste ordinaire. Le paramètre est lu aussi après un `#`. Pour une question de référence, `?filtre_<Colonne>=1,2,3` limite la liste aux lignes de ces numéros (par exemple les propositions d'une seule consultation) ; sans correspondance, la liste reste entière.
  - période de réponse (onglet *Textes*) : dates d'ouverture et de clôture ; en dehors, la page n'affiche qu'un message et n'envoie rien, y compris si la clôture arrive pendant la saisie. Ce contrôle se fait dans le navigateur : il n'empêche pas un envoi fabriqué à la main. Pour une limite stricte, dépubliez le formulaire Grist à la clôture, ou utilisez un outil qui contrôle les dates dans Grist (grist-consultation le fait pour les votes).
  - ordre aléatoire des choix, pour ne pas favoriser le premier ;
  - libellés des notes extrêmes et du milieu sur une échelle.
- **Numéro de dépôt et date de réception** (onglet *Textes*, facultatif) : Grist attribue à chaque réponse un numéro unique (`Depot_numero`, par exemple `D-00042`, début réglable) et note la date de réception à son horloge (`Recu_le`, que la personne ne peut pas modifier). Avec une période de réponse, la colonne `Dans_periode` dit si la réponse est arrivée dans la période (heure de Paris). Grist ne sait pas refuser une réponse selon la date : une réponse tardive est enregistrée et marquée, c'est à l'exploitation de ne compter que les réponses dans la période. Les colonnes sont créées à l'enregistrement et jamais proposées comme questions.
- **Accusé de réception** : avec le numéro de dépôt, la page de confirmation affiche le numéro, la date d'envoi et, au choix, le récapitulatif des réponses, avec un bouton pour imprimer ou enregistrer en PDF (seul l'accusé s'imprime). Les tableaux de choix et les blocs répétables ne sont pas détaillés dans le récapitulatif. Si Grist ne renvoie pas le numéro, l'accusé le dit.
- **Reprise de saisie** (activée par défaut, désactivable) : la saisie est gardée dans l'onglet de la personne et retrouvée si la page se recharge (étape, réponses, conditions rejouées). Elle disparaît à l'envoi et à la fermeture de l'onglet, et reste sur l'appareil (jamais envoyée à Grist avant l'envoi). Les fichiers et l'ordre d'un classement ne sont pas repris.
- **Classement par ordre** : la personne range les éléments avec la souris (glisser-déposer) ou avec les boutons Monter et Descendre. La réponse tient dans une seule cellule, une liste de choix ordonnée.
- **Tableau de choix** (matrice) : une ligne par sujet, une colonne par réponse possible. Chaque ligne est enregistrée dans sa propre colonne de choix. Chaque ligne peut aussi servir de condition : une question placée après le tableau peut s'afficher seulement si la case « Oui » (ou toute autre colonne) est cochée sur telle ligne.
- **Bloc répétable** : un groupe de champs que la personne répète de 1 à 10 fois (par exemple « Responsable légal 1, 2, 3 »), avec un minimum et un maximum. Chaque champ du bloc est enregistré dans une colonne par répétition (« Responsable 1 - Nom », « Responsable 2 - Nom »…), créée à l'enregistrement. Pas de condition à l'intérieur du bloc.
- **Contrôles de saisie** : texte formaté (mode simple : chiffres, lettres, caractères spéciaux, longueur ; mode avancé : expression régulière avec indication de format, message d'erreur et exemple valide pour tester), nombre positif ou à décimales limitées, date de naissance, passé seulement, futur seulement ou entre deux dates, civilité, deux listes déroulantes liées (le choix de la première filtre la seconde).
- **Recherche de commune, d'EPCI et de pays** : même principe (geo.api.gouv.fr pour les communes et les intercommunalités, liste locale des pays). Choisir une commune peut remplir le code INSEE, le département, la région et l'intercommunalité ; un pays remplit son code ISO. La réponse reste libre.
- **Alertes de logique** : l'éditeur signale tout de suite, sur l'élément et en tête de page, une condition qui vise une question placée après (ou elle-même) et une liste liée mal ordonnée. Rien n'est verrouillé : l'alerte disparaît quand l'ordre est rétabli.
- **Jours de la semaine acceptés** (dates et date-heure) : en plus des bornes, l'éditeur permet de ne retenir que certains jours (par exemple un samedi, ou du lundi au vendredi).
- **Recherche d'adresse et d'établissement** : le champ propose des suggestions (Base adresse nationale ; annuaire de l'éducation, données ouvertes de l'Éducation nationale). La réponse reste libre. Une fois un résultat choisi, le widget remplit les colonnes cochées dans l'éditeur (adresse : voie, code postal, commune, code INSEE, département, région, latitude, longitude ; établissement : UAI, nom, type, adresse, code postal, commune, département, région, académie, public ou privé, courriel, téléphone). Les personnes qui répondent envoient leur saisie à ces deux services publics.
- **Médias dans la page** : image (avec texte alternatif), son et vidéo (avec transcription), document PDF affiché dans la page ou proposé en téléchargement. Les adresses doivent commencer par `https://`.
- **Éditeur** : éléments déplaçables à la souris ou avec les boutons, d'une étape à l'autre.
- **Composants DSFR** : champs de saisie, boutons radio, cases à cocher, listes déroulantes, interrupteurs, encadrés, alertes.
- **Messages d'erreur DSFR**, avec un récapitulatif cliquable en haut de page.
- **En-tête et pied de page** configurables : bloc-marque, logo, titre, sous-titre, boutons, liens et logos de pied de page, mention d'accessibilité.
- **Message de confirmation** et **mentions sur les données personnelles** personnalisables.
- **Intégration** dans un autre site (iframe, sans en-tête ni pied de page).
- **Export et import** des réglages, pour réutiliser un questionnaire dans un autre document : les colonnes absentes de la table sont créées à l'enregistrement, avec leur type et leurs choix.

## Le brancher en 5 minutes

1. **Ajouter l'éditeur** : dans un document Grist, même vide, ajoutez une page *Personnalisé* sur la table qui recevra les réponses, avec l'adresse `https://lab17bis.github.io/grist-questionnaire/v1/editeur.html`, et accordez l'**accès complet**.
2. **Démarrer** : l'éditeur prépare un questionnaire à partir des colonnes de la table, ou propose *Partir du questionnaire d'exemple* (inscription à un atelier, avec une condition). Les colonnes nécessaires sont créées pour vous.
3. **Construire** le questionnaire dans l'éditeur, puis cliquer sur *Enregistrer*.
4. **Publier le formulaire Grist** de la même table (une seule fois) : bouton *Créer et publier le formulaire Grist* de l'onglet *Publication* (ou à la main dans Grist), puis copier son lien de partage (*Partager › Copier le lien* ; Grist ne le donne pas aux widgets).
5. **Diffuser** : dans l'onglet *Publication* de l'éditeur, collez ce lien et cliquez sur *Vérifier et connecter*. L'éditeur donne le lien DSFR à diffuser :
   `https://lab17bis.github.io/grist-questionnaire/v1/formulaire.html?grist=<lien du formulaire publié>`

Ne diffusez pas le lien du formulaire Grist natif : il ignore la logique conditionnelle.

Le modèle [`modele/modele-grist-questionnaire.grist`](modele/modele-grist-questionnaire.grist) reste disponible pour qui préfère importer un document tout prêt.

## Le régler

| Onglet de l'éditeur | Ce qu'on y règle |
| --- | --- |
| Réglages › Questions | En vue Liste ou Construction : étapes, champs (un seul menu « Insérer un nouveau champ », classé par fonction comme dans Démarche Numérique : structure du formulaire, texte et nombres, dates et heures, choix, identification, localisation, bloc de champs), options de réponse, conditions d'affichage, déplacement par glisser-déposer. Un panneau signale les colonnes de la table qui ne sont pas des questions : on peut les ajouter au questionnaire ou supprimer celles qui ne servent plus |
| Réglages › Textes | Titre, introduction, bouton d'envoi, message de confirmation, période de réponse, mentions sur les données |
| Réglages › Export et import | Configuration en JSON, à copier ou à reprendre dans un autre document (aucune réponse) |
| En-tête et pied | Logo, bloc-marque, titre, sous-titre, boutons, pied de page, mention d'accessibilité |
| Aperçu | Le questionnaire tel qu'il s'affichera, conditions comprises. La case « Passer les champs obligatoires » permet d'avancer sans rien renseigner ; décochée, elle teste les messages d'erreur |
| Publication | Connexion au formulaire publié, lien à diffuser, code d'intégration |
| Statistiques | Visites des pages du document : par jour, par heure, par page (voir « Statistiques de visite ») |

**Deux façons de construire les questions.** En haut de *Réglages › Questions*, une bascule choisit l'affichage :

- **Liste** : la vue condensée de chaque étape (type, obligatoire, conditions), pratique pour un long questionnaire ;
- **Construction** : le questionnaire tel qu'il s'affichera, au DSFR, en pleine largeur et sans volet latéral, à la manière de l'éditeur de Démarche Numérique. Chaque élément est une fiche : on clique un intitulé ou une proposition pour les renommer sur place, on coche *Obligatoire* (en haut à droite de la fiche), on glisse la fiche par sa poignée, ou on utilise le pied de fiche (numéro, ↑ ↓, *Déplacer après…*, supprimer). Un clic sur la fiche ouvre ses réglages dedans (sans redite : intitulé, propositions et étape se modifient directement dans la fiche ; les options rares sont rangées dans « Options avancées », repliées tant qu'aucune n'est réglée) ; la *logique conditionnelle* se trouve sous la question concernée (question visée, condition, valeur, avec les mêmes contrôles pour tous les types de question ; les valeurs d'une question à choix se cochent dans un menu déroulant). Le bouton *+* entre deux fiches insère une question, un texte, un tableau ou un média.
  - **Propositions** : sur une question à choix, chaque proposition se renomme sur place, se retire (croix) et une nouvelle s'ajoute au bout. Une proposition renommée ou retirée est répercutée dans les règles, la réponse par défaut, le choix exclusif et les points.
  - **Logique conditionnelle** : sous chaque question (et sous le titre de chaque étape) une section avec une bascule. Activée, elle affiche une ligne par règle : *Afficher si* puis *Et* / *Ou*, la question visée, la condition et la valeur ; *Ajouter une condition* ajoute une ligne. Elle n'apparaît pas sous la première question, que rien ne précède.
  - Les autres réglages (aide, présentation, valeur par défaut…) restent dans le panneau de droite, qui suit la saisie.

Le choix de l'affichage est gardé par le navigateur. L'onglet *Aperçu* reste le questionnaire à essayer, sans rien modifier.

Les réglages sont enregistrés en JSON dans la **description de la colonne `Config_questionnaire`** de la table. Ne supprimez pas cette colonne.

## Le reprendre et l'adapter

- **L'utiliser tel quel** : pointez vos documents Grist vers les adresses ci-dessus. Aucune installation n'est nécessaire.
- **L'héberger chez vous** : copiez le dépôt (*Fork*), activez GitHub Pages ou déposez les fichiers sur n'importe quel serveur web statique. Aucune compilation n'est nécessaire.
- **Réutiliser un questionnaire** : exportez ses réglages en JSON (*Réglages*, sous-onglet *Export et import*), puis importez-les dans un autre document. `exemples/inscription-atelier.json` en donne un exemple.
- **Modifier le code** :

| Fichier | Rôle |
| --- | --- |
| `index.html` | Page de présentation |
| `editeur.html`, `js/editeur.js`, `css/editeur.css` | Éditeur (widget Grist) |
| `formulaire.html` | Page publique du questionnaire |
| `js/moteur.js` | Modèle de configuration et évaluation des conditions, sans accès réseau |
| `js/rendu.js` | Construction du questionnaire en composants DSFR, validation, étapes |
| `js/page-dsfr.js`, `js/page-editeur.js`, `css/page.css` | En-tête et pied de page configurables, communs aux outils `grist-*` |
| `css/commun.css` | Compléments au DSFR |
| `exemples/` | Réglages d'exemple, sans aucune donnée |
| `modele/` | Modèle de document Grist sans données, à importer |

Le DSFR (version 1.15.4) est embarqué dans `vendor/dsfr/` : la page ne charge rien depuis un site tiers.

## Fonctionnement et sécurité

```
Personne qui répond ──> page DSFR (ce dépôt, GitHub Pages)
                    ──> Grist : questions et réglages (lecture)
                    ──> Grist : réponse enregistrée dans la table (écriture)
```

- La page passe par l'API de partage du formulaire Grist publié : `/api/s/<clé>/forms/<section>` pour lire, `/api/s/<clé>/tables/<table>/records` pour écrire.
- Ce lien permet d'**ajouter** une réponse. Il ne permet **pas** de lire les réponses existantes, ni les autres tables, ni les autres documents. Les réponses ne passent jamais par GitHub.
- Le lien permet d'écrire dans **toutes** les colonnes de la table, même celles absentes du questionnaire. Utilisez une **table dédiée aux réponses**, sans colonne qui déclenche une action (case de validation, par exemple).
- Les questions, les conditions et les textes sont **publics** : n'y mettez rien de confidentiel.
- Une question liée à une autre table (référence) rend la liste de cette table lisible.
- La logique conditionnelle et les champs obligatoires s'appliquent **dans le navigateur**. Ils guident la saisie, sans contrôle côté serveur. La protection contre les envois automatisés se limite à un champ piège.

## Places limitées

Pour une inscription (atelier, créneau, session), une question à choix unique peut avoir un nombre de places par choix : *Limiter le nombre de places*, dans les propriétés de la question.

- **Ce que voit la personne** : « 4 places restantes », « Plus que 1 place », « Complet : liste d'attente (3 personnes) ». Selon votre réglage, un choix complet accepte une liste d'attente ou n'est plus proposé.
- **Qui décide** : Grist, dans l'ordre d'arrivée des réponses. La colonne calculée `Inscription` dit *Confirmée* ou *En attente* pour chaque réponse. Après l'envoi, la page dit laquelle des deux. Supprimer une réponse libère sa place : la première personne en attente passe *Confirmée*. Prévenez-la : le widget n'envoie pas de courriel.
- **Ce qui est créé** à l'enregistrement : la table `Places` (table des réponses, colonne, choix, nombre de places) et, dans la table des réponses, `Inscription` et `Places_dispo` (technique).
- **Confidentialité** : le document n'a pas besoin d'être public. Le formulaire publié transmet trois nombres par choix, sans nom ni intitulé.

Le nombre de places se change dans l'éditeur ou dans la table `Places`, qui fait foi. Renommer la colonne de la question dans Grist demande d'enregistrer de nouveau le questionnaire.

## Statistiques de visite

L'onglet *Statistiques* de l'éditeur compte les affichages des pages du document : pages publiques et vues dans Grist. Il donne le nombre de visites par jour (ou par mois), les heures les plus fréquentées, le détail par page, et permet de filtrer par page et par type d'affichage.

- **Mise en route, une fois par document** : *Créer le compteur de visites* ajoute une table `Visites` (moment, outil, page, contexte) et une page « Formulaire des visites », publiée ; il reste à copier le lien de ce formulaire (bouton *Copier le lien* de la page) et à le coller dans l'onglet. Tous les widgets du document partagent ensuite ce compteur.
- **Rien d'identifiant** : ni adresse IP, ni cookie, ni identifiant, rien n'est gardé dans le navigateur. Le moment de la visite est posé par Grist à l'arrivée de la ligne. Chaque affichage passe par le formulaire publié (droit d'ajout seul) : il n'apparaît pas dans l'historique d'annulation des personnes connectées, et une personne en lecture seule est comptée.
- **Ce qui n'est pas compté** : les robots qui se déclarent, les navigateurs pilotés par un programme, les pages jamais affichées à l'écran (onglet en arrière-plan, préchargement) et celles restées moins de 3 secondes sans aucune action. Une page compte une fois par chargement ; une personne qui revient trois fois compte trois fois.
- **Détail par élément (facultatif)** : pour un document dont la table `Visites` existe déjà, le bouton *Activer le suivi détaillé* de l'onglet ajoute deux colonnes, `Action` et `Element`, à la table et au formulaire des visites (rien d'existant n'est modifié ; un document créé ensuite les a d'emblée). L'outil compte alors, élément par élément, les consultations (une fois par chargement de la page), les téléchargements et les clics sur un lien, et l'onglet affiche un classement « Par élément ». Rien d'identifiant, comme pour les pages. Une case règle le détail pour chaque outil du document : cochée par défaut pour grist-catalogue, grist-consultation et grist-portail, décochée pour les autres. Ce qui est compté dépend de l'outil : fiches et téléchargements du catalogue, consultations et propositions, pages du portail.
- **Réglages** : compter ou non les vues dans Grist ; effacer les visites de plus de 13 mois.
- **Questionnaire publié** : la page publique n'a pas accès au document ; enregistrez le questionnaire une fois après la mise en route du compteur, pour que son lien voyage avec la configuration.
- C'est un indicateur, pas une mesure exacte : un robot qui imite un navigateur peut être compté, et une ligne peut être ajoutée à la main par le lien du formulaire. Le code est commun à tous les widgets (`commun/visites.js`).

## Limites

- Le questionnaire dépend du formulaire Grist publié : s'il est dépublié, le lien DSFR ne fonctionne plus.
- Les médias viennent d'une adresse `https://`. Une pièce jointe Grist ne se lit publiquement que si le document est lisible par tout le monde ; sinon, hébergez le fichier ailleurs. Un site peut aussi interdire l'affichage d'un PDF dans une page : le lien de téléchargement reste proposé.
- Les recherches d'adresse et d'établissement dépendent de api-adresse.data.gouv.fr et de data.education.gouv.fr : si l'un est indisponible, la saisie reste libre sans suggestion.
- Pas de dépôt de fichiers : Grist refuse l'enregistrement d'un fichier déposé par une personne anonyme (vérifié le 26 novembre 2026 sur grist.numerique.gouv.fr : « Cannot access attachment »). L'éditeur ne propose donc pas ce type de question et signale une question fichier déjà présente. Pour récupérer un document, demandez son adresse (réponse de type lien).
- Le minimum de choix ne s'applique qu'aux questions renseignées : pour exiger une réponse, cochez aussi « Réponse obligatoire ».
- Renommer une ligne de tableau garde sa colonne ; la supprimer du questionnaire conserve la colonne et ses données dans Grist.
- Retirer une question du questionnaire ne supprime jamais sa colonne. La suppression passe par le panneau « Colonnes de la table qui ne sont pas des questions » : colonnes cochées une à une, nombre de réponses perdues affiché, confirmation explicite, et refus tant que la version enregistrée du questionnaire utilise encore la colonne. Le widget mémorise dans sa configuration (`colonnesCreees`) les colonnes qu'il a créées, pour les distinguer de celles qui existaient déjà.
- Pas de calculs libres ni de redirection selon les réponses (un calcul se fait dans Grist, par une colonne formule de la table des réponses). Pas de jauge par option : le lien du formulaire publié permet seulement d'ajouter une réponse, pas de lire celles déjà reçues. Pour des inscriptions avec places et liste d'attente, ou pour répartir des ateliers en rotation à partir d'un classement des vœux, [espace-evenement](https://github.com/lab17bis/espace-evenement) les calcule dans Grist. Le pré-remplissage par l'adresse existe (`?pre_<Colonne>=`, voir plus haut).
- Aucun audit RGAA n'a été mené.

## Version stable et version en cours

Dans Grist, utilisez l'adresse de la **version stable** : `https://lab17bis.github.io/grist-questionnaire/v1/`. Elle ne change que pour corriger un défaut, sans toucher aux tables ni aux réglages. Une évolution qui les modifie paraît sous une nouvelle adresse (`v2/`) : les documents déjà en service restent sur `v1/` tant que vous ne changez pas l'adresse du widget.

### Annoncer une nouvelle version

Le fichier `versions.json`, à la racine du dépôt, permet d'annoncer une future version (`v2/`) aux documents en service. Tant que `proposer` vaut `false`, rien ne s'affiche. Une fois à `true`, les propriétaires d'un document voient un bandeau dans l'éditeur du widget : ils lisent les nouveautés, puis changent de version d'un clic, pour ce widget ou pour tous ceux du document. Seule l'adresse du widget change dans les vues ; les données, les tables, les réglages et les règles d'accès restent en place, et le retour en arrière est possible. Le format du fichier est décrit au début de `commun/migration.js`.

L'adresse sans numéro (`https://lab17bis.github.io/grist-questionnaire/`) suit la version en cours de développement. Elle sert à essayer les nouveautés ; ne l'utilisez pas pour un document en service.

Pour publier une nouvelle version stable : essayez d'abord à l'adresse sans numéro, puis lancez `sh outils/publier-version.sh 1` (ou `2` pour une version qui change les tables). Le script contrôle les pages, copie la version, pose une étiquette et publie. En cas de problème, `sh outils/revenir-version.sh <étiquette>` (ou `<commit> 1`) remet la version stable dans un état antérieur.

## Données partagées avec les autres outils

Plusieurs outils de la même famille peuvent travailler dans un même document Grist. Ils suivent une règle commune pour ne pas dupliquer les données :

- **Une seule table `Personnes`** par document. Colonne commune : `Nom`. Colonnes facultatives reconnues par tous : `Email` et `Structure` (référence à `Structures`). Un outil lit cette table si elle existe et la crée seulement si elle manque. Il n'y ajoute que ses propres colonnes.
- **Une seule table `Structures`** pour les équipes, services ou établissements : `Nom`, `Sigle`, `Type`, `Parent` (structure de rattachement).
- **Aucun outil ne supprime ni ne renomme** une table ou une colonne qu'il n'a pas créée.
- **Seul ou relié** : chaque outil fonctionne seul. Quand les tables d'un autre outil sont présentes dans le document, il propose des liens facultatifs (colonnes `…_fiche` calculées par Grist, passerelles d'un outil à l'autre) ; rien n'est ajouté sans un clic d'un propriétaire, et retirer un lien ne perd aucune donnée.
- **Les autres tables portent des noms propres à chaque outil**, pour éviter les collisions (par exemple `Actions` pour grist-projet, `Actions_reunion` pour grist-reunion). Les réglages sont rangés dans la description d'une colonne technique propre à l'outil (`Config_…`).
- **Identifier la personne connectée** : un widget ne connaît pas l'adresse de la personne connectée. Les colonnes « créé par » utilisent une formule `user.Email` calculée à la création. Seul un outil qui doit relier la personne connectée à sa fiche crée la table `Comptes`.

Ce que fait cet outil : Il ne crée aucune table de personnes : les réponses vont dans la table que vous choisissez.

## Espaces clés en main

Ce widget est déjà assemblé, avec d'autres, dans des **espaces** : des documents Grist complets à importer en une fois, vides ou avec un exemple fictif.

- [espace-accompagnement](https://github.com/lab17bis/espace-accompagnement) : suivre les sollicitations : offre de service, fiches contact, satisfaction et indicateurs.
- [espace-sondage](https://github.com/lab17bis/espace-sondage) : mener une enquête : questionnaire, suivi des répondants et indicateurs.
- [espace-communaute](https://github.com/lab17bis/espace-communaute) : animer une communauté de pratique ou un réseau : membres, groupes, rencontres et présences, ressources partagées (proposées aussi par formulaire public), retours et indicateurs.
- [espace-contributions](https://github.com/lab17bis/espace-contributions) : faire participer : boîte à idées, valorisation des réalisations des équipes, votes et suites données.
- [espace-evenement](https://github.com/lab17bis/espace-evenement) : organiser un événement : programme, inscriptions avec places et liste d'attente, émargement, ressources, satisfaction et bilan.
- [espace-referentiel](https://github.com/lab17bis/espace-referentiel) : recenser des démarches, applications ou textes de référence, leurs responsables et leurs dates de révision.

## Autres outils de la même famille

- [grist-catalogue](https://github.com/lab17bis/grist-catalogue) : catalogue public de fiches au DSFR.
- [grist-graphique](https://github.com/lab17bis/grist-graphique) : tableaux de bord et graphiques au DSFR.
- [grist-projet](https://github.com/lab17bis/grist-projet) : espace d'équipe pour gérer des projets.
- [grist-reunion](https://github.com/lab17bis/grist-reunion) : réunions : ordre du jour, séance, compte rendu et suivi des actions.
- [grist-management](https://github.com/lab17bis/grist-management) : écran de management visuel d'équipe.
- [grist-consultation](https://github.com/lab17bis/grist-consultation) : consultations : boîte à idées, valorisation des réalisations, votes et suites données.
- [grist-annuaire](https://github.com/lab17bis/grist-annuaire) : annuaire des personnes et des structures d'un document : recherche, fiches, doublons, import, protection des données.
- [grist-carte](https://github.com/lab17bis/grist-carte) : carte interactive des lignes d'une table, au fond de l'IGN.
- [grist-graphe](https://github.com/lab17bis/grist-graphe) : cartographie des acteurs et de leurs liens.

Les widgets qui ont un en-tête et un pied de page partagent les mêmes réglages.

## Écosystème

- **[Grist](https://grist.numerique.gouv.fr)** : tableur-base de données libre ([gristlabs/grist-core](https://github.com/gristlabs/grist-core)), proposé aux agents publics par la [DINUM](https://www.numerique.gouv.fr/) dans [La Suite numérique](https://lasuite.numerique.gouv.fr/).
- **[Système de design de l'État (DSFR)](https://www.systeme-de-design.gouv.fr/)** ([GouvernementFR/dsfr](https://github.com/GouvernementFR/dsfr)). Son usage est réservé aux sites des services de l'État : voir les [conditions d'utilisation](https://www.systeme-de-design.gouv.fr/utilisation-et-organisation/perimetre-d-application).
- **[Communauté Grist francophone](https://forum.grist.libre.sh/)**.

## Mots-clés

Grist, widget Grist, widget de mise en page, formulaire, questionnaire, enquête, inscription, logique conditionnelle, formulaire conditionnel, formulaire multi-étapes, DSFR, Système de design de l'État, La Suite numérique, DINUM, service public, administration, alternative à Tally, clé en main, logiciel libre.

## Licence

Code sous licence MIT (voir `LICENSE`). Réutilisation, adaptation et contributions bienvenues.

Conçu par le Lab 17 bis, laboratoire d'innovation publique de l'académie de Reims. Contact : <lab17bis@ac-reims.fr>

Widget conçu par le Lab 17 bis, le laboratoire d'innovation publique de l'académie de Reims.
