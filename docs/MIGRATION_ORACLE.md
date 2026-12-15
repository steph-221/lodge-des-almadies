# Migration : Vercel → VM Oracle (derrière Caddy)

Décision de la réunion du 28/11 : héberger le site sur une machine Oracle. Le 15/12, STEPH a demandé de le mettre sur **sa VM Oracle existante** (celle de Dolibarr NetLogik, 129.151.235.204).

**Principe : rien ne bascule d'un coup.** Le site Vercel et l'ancien site PHP restent en ligne jusqu'à ce que la VM ait été testée sur une adresse provisoire. Le domaine `lodgedesalmadies.com` ne change qu'à la toute fin, sur l'accord de STEPH.

## Architecture retenue

```
Visiteur → Caddy de la VM (HTTPS Let's Encrypt, déjà là pour Dolibarr) → conteneur « lodge-site » (Astro / Node)
Base : Neon (inchangée)   Contenu /admin et photos : Vercel Blob (inchangé)   E-mails : Resend (inchangé)
```

Choix tranchés le 15/12 (par rapport à la première version de cette PR, qui prévoyait Cloudflare Tunnel) :
- **Caddy déjà en place plutôt que Cloudflare Tunnel** : pas de compte Cloudflare à créer ni de déménagement du DNS ; le HTTPS est géré par Caddy comme pour Dolibarr. Le jour de la bascule, il suffit de diriger le domaine vers l'IP de la VM chez Hostinger.
- **Le script ne modifie que son propre bloc** du Caddyfile, balisé `# >>> lodge-des-almadies` / `# <<< lodge-des-almadies`. Il sauvegarde le fichier, valide la nouvelle configuration avant de recharger Caddy et remet l'ancienne en cas d'échec. Caddy en service système ou en conteneur Docker : les deux sont reconnus. Dolibarr n'est pas touché.
- **Image légère (Node Alpine, ≈ 400 Mo)**, contrôle de 3 Go libres avant construction, nettoyage du cache de construction après. Mémoire du conteneur limitée à 768 Mo pour laisser de la place à Dolibarr. Port local seulement (127.0.0.1), aucun port ouvert en plus.
- **Neon et Blob gardés** : aucune donnée à migrer, le site lit exactement les mêmes données que Vercel. Retour arrière possible à tout moment.
- **`setup-vm.sh` de la première version supprimé** : il activait un pare-feu ne laissant passer que SSH, ce qui aurait coupé Dolibarr.
- Le courrier (Google Workspace) est indépendant de l'hébergement : voir `docs/COURRIER_GOOGLE_WORKSPACE.md`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `deploy/oracle/install.sh` | Installation **et** mise à jour, idempotent (options : `--help`) |
| `deploy/oracle/.env.example` | Noms des variables (jamais de valeurs dans Git) |
| `deploy/oracle/cron-daily.sh` | Remplace Vercel Cron à la bascule (`install.sh --cron`) |
| `Dockerfile`, `docker-compose.yml` | Image et service `site` |
| `astro.config.mjs` | Adaptateur Node quand `DEPLOY_TARGET=node` ; Vercel reste le défaut (production actuelle inchangée) |

## 1. Installation sur une adresse de test

Depuis le PC (dossier local du site, Vercel CLI déjà lié au projet), `<vm>` étant la connexion SSH habituelle à la VM :

```bash
git fetch origin main && git archive --format=tar.gz -o lodge.tgz origin/main
vercel env pull .env.vm --environment=production --yes
scp lodge.tgz .env.vm <vm>:/tmp/
ssh <vm> "rm -rf /tmp/lodge-src && mkdir /tmp/lodge-src && tar xzf /tmp/lodge.tgz -C /tmp/lodge-src && bash /tmp/lodge-src/deploy/oracle/install.sh --env-from /tmp/.env.vm --hosts lodge-129-151-235-204.sslip.io; rm -f /tmp/.env.vm /tmp/lodge.tgz"
rm lodge.tgz .env.vm
```

- `lodge-129-151-235-204.sslip.io` est un nom public gratuit qui pointe déjà vers la VM : aucun DNS à toucher pour tester. Si Let's Encrypt refuse ce nom, prendre un sous-domaine de test (ex. `preview.lodgedesalmadies.com`, enregistrement A vers la VM), avec l'accord de STEPH.
- Les variables marquées « Sensitive » dans Vercel ne sortent pas avec `vercel env pull` : le script s'arrête en listant celles qui manquent. Les recopier dans `~/lodge-des-almadies/deploy/oracle/.env` sur la VM (format `NOM='valeur'`, droits 600), puis relancer `bash ~/lodge-des-almadies/deploy/oracle/install.sh`.
- Garder les **mêmes** `SESSION_SECRET`, `STAFF_PEPPER` et `ADMIN_PASSWORD` que Vercel (sinon sessions et codes du personnel changent).
- `PUBLIC_APP_ORIGIN` reste celui de Vercel pendant le test (liens des e-mails et QR codes) ; il passe à `https://lodgedesalmadies.com` à la bascule.
- Les migrations Neon sont lancées à chaque installation : sans effet si déjà appliquées (même code que `main`).
- La tâche du matin n'est **pas** installée pendant le test : Vercel continue de l'appeler.

Tests sur l'adresse provisoire : pages FR/EN/ES, tarifs, chambres, `/admin/` (connexion, modification d'un texte, envoi d'une photo), back-office hôtel `/admin/hotel/`, sur téléphone et ordinateur. Le formulaire de contact échouera tant que le nom de test n'est pas ajouté aux domaines du widget Turnstile : c'est attendu.

## 2. Mise à jour du code

Même commande qu'au §1 sans `--env-from` ni `--hosts` (les réglages restent dans `deploy/oracle/.env`).

## 3. Bascule du domaine (sur l'accord de STEPH, prévue janvier 2027)

1. Veille : sauvegarde Neon (https://console.neon.tech/app/projects/quiet-haze-05424490), TTL du DNS à 5 min chez Hostinger.
2. Sur la VM :
   ```bash
   bash ~/lodge-des-almadies/deploy/oracle/install.sh --hosts lodgedesalmadies.com,www.lodgedesalmadies.com --cron
   ```
   Le script met `PUBLIC_APP_ORIGIN=https://lodgedesalmadies.com`, reconstruit l'image, ajoute la redirection `www` → domaine et installe la tâche de 5 h.
3. Hostinger (https://hpanel.hostinger.com → Domaines → DNS) : `A @` et `A www` → `129.151.235.204` ; supprimer les AAAA de `@`/`www` s'il y en a. **Ne toucher ni aux MX ni aux TXT** (courrier).
4. Caddy obtient les certificats dès que le DNS répond (quelques minutes). Vérifier le site, `/robots.txt`, le plan du site, `/llms.txt`.
5. Vercel : retirer le cron pour qu'un seul serveur appelle la tâche du matin. Garder le projet 2 semaines comme retour arrière : https://vercel.com/cabinet-cardio-mesnana/lodge-des-almadies
6. Turnstile : ajouter `lodgedesalmadies.com` et `www` aux domaines du widget. UptimeRobot : nouvelle adresse surveillée.
7. Mettre à jour `PROJET.md` et `AVANCEMENT.md`.

**Retour arrière** : remettre les anciens enregistrements chez Hostinger (ou pointer vers Vercel) et réactiver le cron Vercel. Neon et Blob n'ayant pas bougé, aucune donnée à restaurer.

## 4. Exploitation courante (sur la VM, dans `~/lodge-des-almadies`)

| Action | Commande |
|---|---|
| Journaux | `sudo docker compose logs --tail=100 -f site` |
| Redémarrer | `sudo docker compose restart site` |
| État | `sudo docker compose ps` |
| Tâche du matin à la main | `bash deploy/oracle/cron-daily.sh` |

## 5. Plus tard (facultatif)

- Sortir de Vercel Blob (contenu /admin et photos) : à développer (stockage local servi par le site ou Cloudflare R2), avec export préalable.
- Quitter Neon pour un PostgreSQL sur la VM : changer `src/lib/db.ts` et migrer les données. Neon reste le choix prudent (sauvegardes gérées), surtout sur une VM qui a peu de place.
- Déploiement automatique à chaque fusion dans `main` (GitHub Actions + clé SSH dédiée).
