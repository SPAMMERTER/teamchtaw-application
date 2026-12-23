# Team Chtaw ? d?veloppement local

Ce dossier contient le site vitrine (racine), la PWA Next.js (`chtaw-team-pwa/`) et son API NestJS/PostgreSQL (`chtaw-team-backend/`). Aucune cl?, base de donn?es ou configuration de production n'est fournie.

## Pr?requis

- Node.js 22.13+ ou 24 LTS et npm ;
- Docker Desktop avec le moteur Linux, pour PostgreSQL 17 ;
- trois terminaux. Les ports locaux utilis?s sont 5434 (PostgreSQL), 3002 (API), 3001 (PWA) et 3000 (site).

Les commandes ci-dessous sont pour PowerShell sous Windows. Sur macOS/Linux, utiliser `npm` ? la place de `npm.cmd` et `cp` ? la place de `Copy-Item`. Toujours employer `127.0.0.1` pour la PWA et l'API afin que les cookies de session fonctionnent.

## Lancement sur Windows

Apr?s avoir d?marr? Docker Desktop, double-cliquer sur `lancer-team-chtaw.bat`. Le premier lancement installe les d?pendances, cr?e des secrets **locaux** dans le `.env` du backend, ouvre ce fichier pour renseigner vos propres identifiants administrateur, applique les migrations, puis ouvre le site et la PWA. Le lanceur ne contient aucun identifiant et n?utilise aucun fichier priv? ext?rieur ? ce dossier. Les commandes manuelles ci-dessous restent disponibles.

## 1. Installer et lancer le backend

```powershell
cd chtaw-team-backend
npm.cmd ci
node scripts/setup-local.mjs
npm.cmd run prisma:generate
docker compose -p team-chtaw-partage-local up -d --wait postgres
npm.cmd run db:migrate
```

`setup-local.mjs` cr?e un `.env` priv? ? partir de `.env.example`, avec un mot de passe PostgreSQL et deux secrets JWT al?atoires. Il ne remplace pas un `.env` existant. Renseigner ensuite dans ce `.env` `SEED_ADMIN_EMAIL` et `SEED_ADMIN_PASSWORD` (16 ? 128 caract?res) avec ses propres identifiants, puis :

```powershell
npm.cmd run db:seed
npm.cmd run dev
```

API : `http://127.0.0.1:3002/api/v1` ; documentation locale : `http://127.0.0.1:3002/docs`. Le seed est destin? au premier lancement et ne r?initialise pas un admin existant.

## 2. Installer et lancer la PWA

Dans un deuxi?me terminal, depuis la racine de ce dossier :

```powershell
cd chtaw-team-pwa
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Ouvrir `http://127.0.0.1:3001`. Les URL d'API et de Socket.IO sont dans `chtaw-team-pwa/.env.example`. Pour une installation autonome, le backend et la PWA utilisent tous deux `legacy` comme fournisseur d'authentification. Pour utiliser Firebase, cr?er son propre projet, passer **les deux** `AUTH_PROVIDER` ? `firebase` et renseigner les variables Firebase indiqu?es dans les deux exemples. La cl? Firebase Admin reste uniquement dans le `.env` priv? du backend ; elle ne doit jamais ?tre plac?e dans une variable `NEXT_PUBLIC_*`.

## 3. Installer et lancer le site vitrine

Dans un troisi?me terminal, depuis la racine de ce dossier :

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev -- --host 127.0.0.1
```

Ouvrir l'URL locale affich?e par Vite, normalement `http://127.0.0.1:3000`. `VITE_PWA_URL` pointe vers la PWA. Le formulaire de contact utilise `VITE_CONTACT_API_URL` et le backend local ; `VITE_CONTACT_EMAIL` est facultatif. Les variables `VITE_*` sont publiques dans le navigateur : n'y mettre aucun secret.

## V?rification et arr?t

Dans le site et le backend, `npm.cmd run build` v?rifie la compilation. Pour construire la PWA avec ses URL HTTP locales, utiliser `$env:CHTAW_LOCAL_BUILD="1"; npm.cmd run build` dans `chtaw-team-pwa/` ; conserver ce m?me indicateur pour `npm.cmd start` en local. Sans cet indicateur, une construction de production exige HTTPS. Le backend propose aussi `npm.cmd run typecheck`, la PWA `npm.cmd run typecheck`, et le site `npm.cmd test`. Arr?ter chaque serveur avec `Ctrl+C`. Pour arr?ter PostgreSQL sans supprimer ses donn?es :

```powershell
cd chtaw-team-backend
docker compose -p team-chtaw-partage-local stop postgres
```

Les fichiers `.env` et `.env.local` cr??s pendant le d?veloppement doivent rester priv?s et ne font pas partie de ce dossier de partage.
