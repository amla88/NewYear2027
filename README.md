# Réveillon 2027 — Application Angular 22 + Supabase

Prérequis : **Node.js `22.22.3+` ou `24.15.0+`** (recommandé pour Angular 22).

Application web mobile-first (Android & iOS) pour la soirée du Nouvel An :
- **Accueil** : sélection du joueur via liste déroulante (mémorisé sur le téléphone via `localStorage`), affichage de son équipe et de ses coéquipiers.
- **Mini-jeux** : pages d'explication + formulaires courts dynamiques (`short_text`, `long_text`, `choice`, `number`). Deux modes : **Équipe** (réponse et points partagés entre tous les joueurs de l'équipe) ou **Individuel** (les points s'ajoutent aussi au classement de l'équipe).
- **Infos & Programme** : compte à rebours en direct vers le 1er janvier 2027 + règles et programme.
- **Administration (`/admin`)** : code PIN léger (`2027` par défaut), filtres sur les réponses (jeu/équipe/joueur), notation en direct, export CSV, **double classement** (joueurs + équipes), ouverture/fermeture et mode équipe/solo des jeux, gestion des **équipes** et des **joueurs** (affectation rapide d'équipe).

> Remarque : comme demandé pour une soirée privée à usage unique, la sécurité Supabase (RLS ouvert pour `anon`) et le PIN admin sont volontairement légers.

---

## 1. Lancer en local

```bash
npm install
npm start
```

Ouvrir ensuite [http://localhost:4200](http://localhost:4200).  
Tant que `supabaseUrl` et `supabaseAnonKey` sont vides dans `src/environments/environment.ts`, l'application fonctionne en **mode démo local** (`localStorage`).

---

## 2. Configurer Supabase

1. Ouvrir votre projet Supabase > **SQL Editor** > **New query**.
2. Copier tout le contenu de [supabase/schema.sql](supabase/schema.sql) et cliquer sur **Run**.
3. Récupérer **Project URL** et **anon public key** dans **Project Settings > API** (ou *API Keys*).
4. Les coller dans `src/environments/environment.ts` (pour le dev local) — et dans les **GitHub Secrets** (pour la prod).

Pour ajouter un nouveau mini-jeu (ex. Blind Test, Quiz, Défi), il suffit d'ajouter une ligne dans `games` et ses champs dans `game_questions` depuis le **Table Editor** de Supabase (aucun rebuild nécessaire !).

---

## 3. Déploiement automatique GitHub → Ionos

Le workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) compile Angular en production et envoie `dist/new-year-2027/browser/` (avec [public/.htaccess](public/.htaccess) pour le routing SPA) vers Ionos en **SFTP (port 22)** à chaque `push` sur `main`.

### Secrets à ajouter dans GitHub (`Settings > Secrets and variables > Actions`)

| Secret | Exemple | Description |
| --- | --- | --- |
| `SUPABASE_URL` | `https://xxxx.supabase.co` | URL de votre projet Supabase |
| `SUPABASE_ANON_KEY` | `eyJ...` | Clé publique `anon` Supabase |
| `ADMIN_PIN` | `2027` | Code PIN de `/admin` (optionnel, défaut `2027`) |
| `APP_NAME` | `Réveillon 2027` | Titre affiché sur l'accueil (optionnel) |
| `PARTY_TARGET_DATE` | `2027-01-01T00:00:00+01:00` | Date du compte à rebours (optionnel) |
| `FTP_SERVER` | `home123456.1and1-data.host` | Serveur FTP/FTPS fourni par Ionos |
| `FTP_USERNAME` | `u123456789` | Utilisateur FTP Ionos |
| `FTP_PASSWORD` | `••••••` | Mot de passe FTP Ionos |
| `FTP_REMOTE_DIR` | `/newyear2027/` ou `/` | Dossier cible sur Ionos (**avec `/` final !**) |

> **Astuce sous-dossier** : si l'app est hébergée sur `https://votre-domaine.fr/newyear2027/` (plutôt qu'à la racine d'un sous-domaine comme `https://2027.votre-domaine.fr/`), adaptez `--base-href=/newyear2027/` dans le workflow et `RewriteBase /newyear2027/` dans `public/.htaccess`. Un **sous-domaine** pointant vers le dossier est souvent le plus simple !

### SFTP au lieu de FTPS ?
Dans Ionos, si vous utilisez SFTP (port 22) au lieu de FTPS (port 21), remplacez l'action FTP par une action SFTP (ex. `wlixcc/SFTP-Deploy-Action@v1.2.4`).
