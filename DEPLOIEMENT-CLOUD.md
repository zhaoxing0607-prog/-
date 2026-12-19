# Mise en ligne de MoldFlow

## 1. Créer la base de données

- Créez un projet gratuit sur Supabase.
- Ouvrez **SQL Editor**.
- Copiez tout le contenu de `supabase-schema.sql`, puis cliquez sur **Run**.
- Dans **Authentication > Providers > Email**, activez la connexion par e-mail.

## 2. Relier MoldFlow à Supabase

Ouvrez `config.js` et renseignez :

```js
window.MOLDFLOW_CONFIG = {
  supabaseUrl: 'https://VOTRE-PROJET.supabase.co',
  supabaseKey: 'VOTRE_CLE_PUBLIQUE'
};
```

Utilisez exclusivement la clé publique `publishable` ou `anon`, jamais la clé secrète `service_role`.

## 3. Publier le site

Déposez les fichiers du dossier sur un hébergement statique HTTPS. Aucune compilation n'est nécessaire. La page d'accueil doit être `index.html`.

Après publication, ouvrez l'adresse du site depuis l'ordinateur de l'entreprise et le portable personnel. Créez un compte avec **Créer un compte**, puis utilisez le même compte sur les deux appareils.

## Conversations privées

Sur un projet Supabase existant, exécutez `toolmanager-messages.sql` dans **SQL Editor**, puis publiez les fichiers de l'application. Sur un nouveau projet, exécutez d'abord `supabase-schema.sql`. La migration conserve les messages existants.

Vérifiez avec deux comptes actifs : ouvrez **Conversations** sur les deux comptes, envoyez un message et vérifiez sa réception sans actualiser la page. Un troisième compte ne doit pas voir l'échange. Les comptes en lecture seule peuvent discuter sans pouvoir modifier les fiches métier.

L'indicateur **En direct** signale une connexion Realtime. Si Realtime ou le script CDN n'est pas disponible, la page active récupère les messages automatiquement toutes les 20 secondes. Seul un signal d'actualisation passe par Realtime ; le texte reste dans la table privée.

Pour activer l'envoi de photos, exécutez ensuite `toolmanager-chat-photos.sql` avant de publier le client. Le script crée un stockage privé réservé aux photos JPG, PNG ou WebP de 5 Mo maximum. Testez le chargement avec les deux participants et l'impossibilité d'obtenir un lien pour un troisième compte. Les liens signés expirent après cinq minutes.

## Commandes de production par référence

Exécutez `weekly-reference-orders.sql` dans le **SQL Editor** Supabase avant de mettre en service la fonction. Chaque référence peut avoir une quantité commandée, une date de livraison et des exigences propres. Le chef du projet et les administrateurs peuvent les modifier ; les autres membres actifs peuvent les consulter. La migration n’altère ni les objectifs existants, ni les budgets enregistrés, ni les relevés de production.

Le test `node tests/weekly-reference-orders.cjs` utilise `@electric-sql/pglite` (dépendance de test uniquement) pour vérifier la migration et les droits dans une base locale jetable.

## Fonctionnement des sauvegardes

- Chaque modification est d'abord enregistrée dans le navigateur.
- Si l'utilisateur est connecté, les données sont ensuite envoyées au cloud.
- À la connexion depuis un autre ordinateur, la dernière version cloud est chargée.
- En cas de coupure réseau, la copie locale reste disponible.
