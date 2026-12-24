# Règles du projet « Toque&Tonic »

## Le projet

- Petite web app installable (PWA) pour garder ses **recettes** et ses
  **cocktails** (fiches avec photos, ingrédients, étapes), avec des notes.
  Son nom affiché est **Toque&Tonic**.
- Elle est née le 15/11/2026 d'une copie de **Wodo** (v1.30), l'app sœur
  pour les films, séries, jeux et livres
  (dossier `..\wodo`, https://womack82.github.io/wodo/).
  Une correction faite dans le code commun (fiches, photos, notes,
  sauvegarde, IA) n'est pas reportée automatiquement dans l'autre app.
- Publiée sur GitHub Pages : https://womack82.github.io/toque-tonic/
  (dépôt github.com/Womack82/toque-tonic).
- Les deux apps sont sur le **même site** (womack82.github.io) : elles
  partagent la mémoire du navigateur (hors icônes de l'écran d'accueil de
  l'iPhone). Tous les noms techniques commencent donc par « toque-tonic » :
  clés de la mémoire (localStorage), base des photos (IndexedDB
  « toque-tonic-photos »), format des sauvegardes (`format: "toque-tonic"`),
  nom du cache (« toque-tonic-v… »). Ne pas les changer : on perdrait les
  données enregistrées. Le nettoyage du cache (`service-worker.js`) ne doit
  effacer que les caches « toque-tonic-… ».
- Depuis la v1.13, l'import n'accepte que les sauvegardes de Toque&Tonic
  (`format: "toque-tonic"`) ; celles de Wodo sont refusées avec un message.
- Le relais Cloudflare (import de recettes depuis un lien) est celui de
  Wodo : son code et son mode d'emploi sont dans `../wodo/relais/`.
- Utilisée surtout sur iPhone.
- Les améliorations à faire et déjà faites sont suivies dans `TODO.md`.

## Foody, la version de Chloé (depuis le 24/12/2026)

- **Foody** est une copie de Toque&Tonic (v1.28) pour Chloé, la fille de
  l'utilisateur, dans le dossier `foody/` de ce dépôt :
  https://womack82.github.io/toque-tonic/foody/
- Différences voulues : **pas de cocktails** (recettes seulement), et une
  **liste de courses** (bouton « Ajouter à ma liste » sur une recette, doses
  additionnées, envoi par texto, « Vider la liste »).
- Tous ses noms techniques commencent par **« foody »** (localStorage,
  IndexedDB « foody-photos », cache « foody-v… », sauvegardes
  `format: "foody"`). Ne pas les changer. Son `service-worker.js` n'efface que
  les caches « foody-… » ; celui de Toque&Tonic n'efface que les « toque-tonic-… ».
- Foody n'accepte que ses propres sauvegardes (ni Toque&Tonic, ni Wodo).
- Foody a sa **propre numérotation** (v1.0, v1.1…) : `VERSION` dans
  `foody/app.js` et `NOM_CACHE` dans `foody/service-worker.js`, à changer à
  chaque modification de Foody, comme pour Toque&Tonic.
- **Page d'ajout de recette** (demande du 24/12/2026) : tout changement du
  calque « Ajouter une recette » et de ce qu'il ouvre (import depuis un lien,
  Instagram / Facebook avec Apify, « Photos et texte (IA) », consignes de
  l'IA dans `ia.js`) s'applique **toujours aux deux apps**, Toque&Tonic et
  Foody, chacune avec son numéro de version. Pour le reste, une correction
  faite dans une app n'est pas reportée dans l'autre.
- Ses améliorations sont suivies dans `TODO.md`, section « Foody ».

## Façon de travailler

- L'utilisateur débute en programmation : explique brièvement ce que tu fais
  et pourquoi, avec des mots simples.
- Avant de coder, signale tout point qui pose problème (limite technique,
  risque, effet secondaire) et attends sa réponse.
- Fais un commit Git par étape, avec un message clair qui dit ce qui change.
- Après chaque commit, fais `git push` automatiquement, sans demander
  l'accord de l'utilisateur (demande faite le 15/11/2026). Le site GitHub
  Pages se met alors à jour tout seul.
- **Pas de branche** (demande du 29/11/2026) : travaille, commite et pousse directement sur `main`, même si la session propose une branche `claude/…`. Ne crée ni branche ni pull request, sauf demande explicite.
- **Données sur l'iPhone** (leçon du 24/12/2026, recettes perdues) : une app
  ajoutée à l'écran d'accueil a sa **propre mémoire**, séparée de Safari ;
  supprimer l'icône **efface toutes ses données**. Ne jamais conseiller de
  supprimer, réinstaller ou « remettre » l'app sans avoir d'abord fait
  confirmer à l'utilisateur qu'une sauvegarde exportée (fichier
  `toque-tonic-….json` ou `foody-….json` dans Fichiers) existe et est récente.
  Une nouvelle icône ne s'affiche qu'après réinstallation : le dire avec cet
  avertissement.
- Ne mets jamais une clé API dans un fichier suivi par Git sans le dire
  clairement à l'utilisateur. Aujourd'hui, la clé Gemini, la clé Apify
  (import Instagram / Facebook, depuis v1.24) et l'adresse du relais sont
  gardées uniquement dans la mémoire de l'appareil (localStorage).

## Version et cache

- À chaque modification, change la version du cache (`NOM_CACHE`) dans
  `service-worker.js`. Sinon, le téléphone continue d'utiliser l'ancienne copie.
- Change en même temps `VERSION` en haut de `app.js` : c'est le numéro affiché
  en haut des Réglages, et il doit rester identique à celui du cache.
- **Mise à jour immédiate** (demande du 15/12/2026) : une nouvelle version doit
  être visible dès que l'app est relancée. Ne pas retirer `cache: "reload"`
  (`service-worker.js`) ni le rechargement automatique à la fin de `app.js`
  (`controllerchange`, jamais pendant une saisie).
- Numérotation : première version **v1.0**. Chaque changement, quel qu'il
  soit (nouvelle demande ou retouche), ajoute 1 au second numéro :
  v1.0 → v1.1 → v1.2…

## Apparence

- Mobile d'abord : boutons et zones à toucher d'au moins 44 px, texte lisible
  sans zoomer.
- Direction artistique « Warm Editorial Gastronomy » (depuis v1.3) : carnet
  de cuisine ancien, papier crème, encre chaude ; ni ombres dures, ni
  dégradés, ni transparence floue. Interface en français, au tutoiement,
  sans emoji.
- **Tous les réglages visuels sont dans `theme.css`** (couleurs, polices,
  tailles de texte, espacements, rayons, ombres). Ne jamais écrire une
  couleur en dur ailleurs : utiliser `var(--…)`.
- Couleurs principales :

  | Rôle                                   | Token                         | Valeur    |
  |----------------------------------------|-------------------------------|-----------|
  | Fond (parchemin)                       | `--background`                | `#FFF8F3` |
  | Blocs, encarts, champs                 | `--surface-low/surface/-high` | `#FAF2EB` / `#F4EDE6` / `#E9E1DA` |
  | Cartes                                 | `--card`                      | `#FFFFFF` |
  | Texte principal / secondaire           | `--ink` / `--ink-muted`       | `#1E1B17` / `#57423B` |
  | Terracotta (actions, onglet actif)     | `--primary` (texte blanc)     | `#9F3C16` |
  | Sauge (RECETTE, boutons secondaires)   | `--sage`                      | `#506354` |
  | Ambre (COCKTAIL, métadonnées, minuteur)| `--amber`                     | `#8D4B00` |
  | Erreur                                 | `--error`                     | `#BA1A1A` |

- Polices (fichiers dans `fonts/`, gardés hors ligne) : **Newsreader** pour
  les titres et le texte, **Hanken Grotesk** pour les libellés, boutons,
  quantités et chiffres. Contraste du texte d'au moins 4.5:1.
- Animations légères, de 150 à 280 ms, et désactivées quand l'option
  « réduire les animations » est activée sur l'appareil
  (`@media (prefers-reduced-motion: reduce)`).
- Quand l'utilisateur demande un changement d'apparence, ne modifie que
  l'apparence (CSS, présentation) : ne touche à aucune fonction.
