# Expedit ToolManager sur mobile

## Architecture et phases

1. **Interface.** Un seul point d’entrée (`index.html`) et les mêmes vues, formulaires, autorisations et composants. À 720 px ou moins, ou sur un petit écran tactile en paysage, la barre du bas expose Accueil (dont les tâches personnelles), Chat, Actions, Pièces et Moules. Le menu Plus donne notamment accès aux Projets, Pannes et Achats. Les tableaux simples deviennent des fiches ; la frise conserve le défilement horizontal. Sur les écrans plus grands, le menu et la mise en page historiques restent en place.
2. **Installation.** Même site HTTPS et même base Supabase. Le manifeste ouvre la PWA en mode autonome (sans la barre d’adresse ; les barres système peuvent rester visibles). Android : menu de Chrome → Installer l’application. iOS : Safari → Partager → Sur l’écran d’accueil → Ajouter ; activer « Ouvrir comme app web » si proposé. La web-app peut demander une nouvelle connexion sur iOS selon le navigateur et la version. Une ouverture locale par `file:` permet de voir la mise en page, pas d’installer la PWA.
3. **Photos.** Les formulaires compatibles proposent une caméra arrière en plus du sélecteur. Les photos volumineuses ou au format décodable non pris en charge sont converties localement en JPEG avant d’être transmises au contrôle de fichier et à l’envoi existants. Si l’appareil ne peut pas décoder le format, utilisez un fichier JPEG, PNG ou WebP.
4. **Données.** Aucun abonnement, stockage métier hors ligne, CacheStorage ou synchronisation en arrière-plan n’est ajouté. Sur mobile, l’état et les brouillons de synchronisation sont en mémoire ; gardez la page ouverte tant que la synchronisation n’est pas confirmée. L’export de récupération existant reste une action manuelle réservée aux administrateurs : il contient des données métier, à conserver uniquement dans un emplacement autorisé. Les requêtes API et les lectures Supabase contrôlées par le service worker demandent explicitement de ne pas utiliser le cache HTTP. Le stockage de session et les comportements desktop existants ne sont pas modifiés. Les copies historiques du stockage de bureau et les téléchargements explicites ne sont pas purgés.

## Mises à jour de la PWA

- À l’ouverture et au retour au premier plan, l’application vérifie la version publiée sans utiliser le cache HTTP. Elle vérifie aussi périodiquement tant qu’elle reste au premier plan. Aucune notification push n’est requise.
- Le menu **Plus → Paramètres** affiche la version chargée. Une nouvelle version est proposée lorsque la saisie et la synchronisation sont terminées. Après confirmation, l’application valide la version du document distant puis charge le nouveau frontend. L’identité de la PWA et le stockage de session restent inchangés : pas de réinstallation. Une session déjà expirée peut toujours nécessiter une connexion.
- Seuls les caches d’interface réservés à ToolManager (`toolmanager-pwa-shell-*`) sont nettoyés ; les caches d’autres applications et les données de session ne sont pas effacés. Aucun cache de données métier ou écran hors ligne n’est créé.
- Pour chaque publication, incrémenter ensemble la version dans `index.html` et dans `pwa-version.json` (format `AAAA.MM.JJ.N`). Publier les fichiers dans le même déploiement. Le fichier `_headers` impose la revalidation HTTP aux fichiers statiques de Cloudflare Pages.

## Vérification avant mise en production

- Test automatisé isolé : `node tests/pwa-smoke.cjs` avec Playwright disponible côté développement et Edge installé. Le test démarre un serveur local avec des réponses Supabase fictives ; il ne charge ni n’écrit de données de production. Playwright n’est pas une dépendance de l’application.
- Tester sur une URL HTTPS de recette, avec un administrateur et un lecteur ; aucun changement de configuration Supabase ni migration de base n’est nécessaire.
- Installer et rouvrir l’application sur un Android et un iPhone réels ; vérifier connexion, navigation, rotation, appareil photo, galerie et miniatures avec des fichiers de test.
- Sur chacun, laisser une ancienne version ouverte avec une saisie non enregistrée, publier une version de recette, puis revenir dans l’application. Terminer la saisie, accepter la mise à jour et vérifier le numéro dans **Paramètres** ainsi que la session.
- En recette, vérifier une modification en mode connecté, sa présence depuis le bureau, puis la perte de connexion pendant une modification. La PWA ne doit pas montrer « Synchronisé » tant que le serveur n’a pas confirmé.
- Vérifier que le compte lecteur n’acquiert aucune action d’écriture et que le bureau conserve sa disposition, les autres modules et les exports.
