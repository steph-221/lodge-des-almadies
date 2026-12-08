# Migration : Vercel → Oracle Cloud + Cloudflare

Décision de la réunion du 28/11 : héberger le site sur une machine Oracle derrière Cloudflare, récupérer le nom de domaine chez Hostinger, passer le courrier sur Google Workspace.

**Principe : rien ne bascule d'un coup.** Le site actuel (Vercel) et l'ancien site PHP (Hostinger) restent en ligne jusqu'à ce que le nouveau serveur ait été testé sur une adresse provisoire. Chaque étape marquée 🔑 demande un compte (Oracle, Cloudflare, Hostinger, Google, Vercel) : elle est faite par STEPH ou la personne qui détient le compte.

## Architecture retenue

```
Visiteur → Cloudflare (DNS, HTTPS, cache, protection) → Cloudflare Tunnel → VM Oracle
                                                          ├─ conteneur « site » (Astro / Node, port 4321 local)
                                                          └─ conteneur « tunnel » (cloudflared, connexion sortante)
Base de données : Neon (inchangée)     Photos et contenu /admin : Vercel Blob (inchangé au début)
Courrier : Google Workspace (hors serveur)     E-mails du site : Resend (inchangé)
```

Pourquoi ce choix :
- **Cloudflare Tunnel** : la VM n'ouvre aucun port web (seulement SSH). Pas de certificat à gérer ni à renouveler, et l'adresse réelle du serveur n'est pas exposée.
- **Neon et Blob gardés dans un premier temps** : le site continue de lire exactement les mêmes données. On ne déménage que le programme, ce qui limite le risque. Les sortir de Vercel/Neon est une étape facultative à part (section 8).
- **Vercel reste prêt comme retour arrière** pendant au moins 2 semaines.

Ce qui est dans ce dépôt : `Dockerfile`, `docker-compose.yml`, `deploy/oracle/` (modèle de variables, déploiement, tâche quotidienne, préparation de la VM), et `astro.config.mjs` qui choisit l'adaptateur Node quand `DEPLOY_TARGET=node` (Vercel reste le comportement par défaut, donc la production actuelle n'est pas touchée).

---

## 1. Créer la machine Oracle 🔑

1. Créer le compte : https://www.oracle.com/cloud/free/ (carte bancaire demandée pour vérification). Choisir comme région d'origine **Europe (Francfort ou Paris)** : elle ne se change plus ensuite.
2. Console : https://cloud.oracle.com → Compute → Instances → Create instance.
   - Image : **Ubuntu 24.04**. Forme : **VM.Standard.A1.Flex** (ARM, 2 cœurs / 12 Go, offre « Always Free ») ; si indisponible, une forme x86 payante convient aussi (le Dockerfile fonctionne sur les deux).
   - Charger une clé SSH publique (ou laisser Oracle en générer une et la **conserver dans le gestionnaire de mots de passe**).
   - Réseau : laisser l'IP publique ; ne **pas** ouvrir les ports 80/443 dans la liste de sécurité (seul le 22 est nécessaire).
3. Se connecter : `ssh ubuntu@<IP publique>` puis lancer :
   ```bash
   git clone https://github.com/steph-221/lodge-des-almadies.git && cd lodge-des-almadies
   bash deploy/oracle/setup-vm.sh      # Docker, pare-feu (SSH seul), mises à jour automatiques
   ```
4. Sauvegarde de la VM : activer les sauvegardes du volume de démarrage (Storage → Boot volumes → Backup policies, politique « Bronze »).

## 2. Mettre le domaine sur Cloudflare (DNS d'abord, sans rien casser) 🔑

Le transfert du domaine exige que la zone soit déjà chez Cloudflare. On commence donc par le DNS, **sans** changer ce que voient les visiteurs ni le courrier.

1. Compte Cloudflare : https://dash.cloudflare.com/sign-up → « Add a domain » → `lodgedesalmadies.com` → offre **Free**.
2. Cloudflare importe les enregistrements existants. **Comparer un par un avec la zone Hostinger** (Hostinger → Domaines → DNS / nameservers) et ajouter ce qui manque. À vérifier en particulier :
   - **A / AAAA / CNAME** de `@` et `www` : à ce stade ils pointent encore vers l'ancien site PHP. Laisser tel quel jusqu'à la section 6.
   - **MX, SPF (TXT `v=spf1…`), DKIM, DMARC** du courrier actuel : à recopier **à l'identique**. Sans eux, le courrier Hostinger s'arrête dès le changement de serveurs de noms.
   - **Resend** (e-mails du formulaire de contact et du matin) : les TXT/CNAME de vérification du domaine d'envoi. Les copier tels quels.
   - Tout TXT de validation (Google Search Console, etc.).
3. Pour **tous les enregistrements de courrier** (MX, `mail`, `autodiscover`, DKIM…), mettre le nuage en **gris « DNS seul »**. Cloudflare ne doit jamais faire passer le courrier par son proxy.
4. Hostinger → Domaines → `lodgedesalmadies.com` → serveurs de noms : remplacer par les deux serveurs donnés par Cloudflare (par exemple `xxx.ns.cloudflare.com`). Propagation : de quelques minutes à 24 h.
5. Vérifier : le site PHP et le courrier fonctionnent toujours. Envoyer un e-mail de test dans les deux sens.

## 3. Brancher le serveur sur Cloudflare (adresse provisoire) 🔑

1. Cloudflare → **Zero Trust** → Networks → Tunnels → Create a tunnel → « Cloudflared » → nom `lodge-oracle`. Copier le **jeton** (une longue chaîne). Il se met dans `deploy/oracle/.env`, jamais dans Git.
2. Onglet « Public hostname » du tunnel : ajouter `preview.lodgedesalmadies.com` → service `HTTP` → `site:4321`.
3. Sur la VM, créer le fichier de réglages :
   ```bash
   cd ~/lodge-des-almadies
   cp deploy/oracle/.env.example deploy/oracle/.env && chmod 600 deploy/oracle/.env
   nano deploy/oracle/.env     # coller le jeton du tunnel et les valeurs venant de Vercel
   ```
   Les valeurs sont dans Vercel › Settings › Environment Variables (liste des noms dans `PROJET.md`). Les copier sans les écrire dans un message ni dans Git.
   - `PUBLIC_APP_ORIGIN=https://preview.lodgedesalmadies.com` pour la phase de test (à remettre à `https://lodgedesalmadies.com` à la bascule).
   - Garder les **mêmes** `SESSION_SECRET`, `STAFF_PEPPER` et `ADMIN_PASSWORD` : sinon les sessions et codes du personnel changent.
4. Premier lancement :
   ```bash
   bash deploy/oracle/deploy.sh
   ```
   Le script met à jour le code, construit l'image, applique les migrations Neon (sans effet si déjà appliquées), démarre le site et le tunnel, puis vérifie que le site répond.
5. Turnstile : https://dash.cloudflare.com → Turnstile → ajouter `preview.lodgedesalmadies.com` (puis `lodgedesalmadies.com` et `www`) aux domaines autorisés du widget, sinon le formulaire de contact échoue.
6. **Tests sur https://preview.lodgedesalmadies.com** :
   - Pages FR, `/en/`, tarifs, chambres, contact (envoi d'un message de test), photos.
   - `/admin/` : connexion, modification d'un texte, envoi d'une photo (doit aboutir : Blob est conservé).
   - Back-office hôtel `/admin/hotel/` : une page de chaque module, téléchargement d'une fiche A4.
   - Tâche quotidienne (voir 4).
   - Sur téléphone (390 px) et sur ordinateur.

## 4. Remplacer Vercel Cron

Vercel appelait `/api/cron/daily` tous les jours à 05:00 UTC. Sur la VM :

```bash
crontab -e
# ajouter cette ligne (adapter le chemin) :
0 5 * * * /home/ubuntu/lodge-des-almadies/deploy/oracle/cron-daily.sh >> /var/log/lodge-cron.log 2>&1
```
Test manuel : `bash deploy/oracle/cron-daily.sh` doit afficher un JSON avec « fait », « déjà fait » ou « inactif ». Une tâche n'est jamais exécutée deux fois le même jour (clé `job_runs`), donc on peut tester sans risque. **Attention : tant que Vercel est actif, retirer le cron de Vercel au moment de la bascule** (section 6) pour qu'un seul des deux serveurs l'appelle.

## 5. Google Workspace et courrier 🔑

À faire **avant** le transfert du domaine, sans urgence côté site.

1. Avant tout : STEPH (ou Stéphane Friso) vérifie sur le webmail Hostinger quelles boîtes existent et l'historique à conserver (liste des adresses, taille de chaque boîte).
2. Souscrire Google Workspace : https://workspace.google.com (≈ 12 €/mois par utilisateur d'après la réunion). Créer le compte avec le domaine `lodgedesalmadies.com`.
3. Google demande de **prouver la propriété du domaine** : ajouter dans Cloudflare le TXT indiqué. Cela ne change pas encore le courrier.
4. Créer les utilisateurs/adresses dans la console Google : https://admin.google.com
5. Migration des anciennes boîtes avec IT for Life : eux copient les messages de Hostinger vers Google (outil de migration Google ou IMAP). Les boîtes Hostinger **restent intactes** pendant et après la copie.
6. **Jour du changement du courrier** (heure creuse, de préférence en début de semaine) dans Cloudflare → DNS :
   - Supprimer les anciens MX Hostinger et ajouter ceux de Google :

     | Type | Nom | Valeur | Priorité |
     |---|---|---|---|
     | MX | `@` | `smtp.google.com` | 1 |

     (valeur actuelle recommandée par Google, à confirmer dans la console Google : Aide → « Valeurs des enregistrements MX »)
   - **SPF** : un seul enregistrement TXT `v=spf1` sur `@`. Exemple si Resend envoie depuis un sous-domaine dédié : `v=spf1 include:_spf.google.com ~all`. Si Resend envoie depuis `@` lui-même, y ajouter `include:amazonses.com` (voir ce que Resend demande exactement dans son tableau de bord). **Jamais deux TXT `v=spf1`.**
   - **DKIM** : dans la console Google (Apps → Gmail → Authentification), générer la clé puis ajouter le TXT `google._domainkey` dans Cloudflare.
   - **DMARC** : TXT `_dmarc` avec `v=DMARC1; p=none; rua=mailto:<adresse de suivi>` au début, durcir plus tard.
   - Tous en **DNS seul (nuage gris)**.
7. Tests : envoyer et recevoir depuis une adresse externe, vérifier les en-têtes (SPF/DKIM « pass »), tester le formulaire de contact du site (il envoie via Resend).
8. Ne résilier l'offre mail de Hostinger qu'**après 2 à 4 semaines** de fonctionnement et une dernière vérification de l'historique.

## 6. Transfert du nom de domaine 🔑

Prérequis : domaine de plus de 60 jours, pas de transfert récent, DNS déjà sur Cloudflare (section 2). **Ne pas transférer pendant la bascule du site ni du courrier** : faire une chose à la fois.

1. Hostinger : https://hpanel.hostinger.com → Domaines → `lodgedesalmadies.com` → désactiver le **verrouillage du transfert** et **demander le code d'autorisation (EPP)**. Le code arrive par e-mail à l'adresse de contact du domaine : vérifier que cette adresse est lisible (sinon la corriger d'abord, et ne pas la faire dépendre de l'ancien courrier Hostinger si celui-ci est coupé).
2. Désactiver la confidentialité Whois si Hostinger l'exige pour le transfert.
3. Cloudflare → Domain Registration → Transfer Domains → coller le code. Prix : tarif coûtant (environ 10 à 11 $/an pour un `.com`) + prolongation d'un an incluse. Vérifier le prix affiché avant de valider.
4. Valider la demande sur Hostinger si un message l'exige ; le transfert dure jusqu'à 5 jours.
5. Après réception : activer la protection (verrouillage du transfert, renouvellement automatique) et mettre un moyen de paiement valide.

## 7. Bascule du site (le jour J, prévu en janvier 2027)

1. Veille : baisser les TTL à 5 min, vérifier que Vercel et la VM fonctionnent, faire une sauvegarde Neon (console Neon : https://console.neon.tech/app/projects/quiet-haze-05424490).
2. Tunnel : ajouter les noms publics `lodgedesalmadies.com` et `www.lodgedesalmadies.com` vers `http://site:4321`. Cloudflare remplace les anciens A/CNAME de `@` et `www` (supprimer d'abord l'ancien A vers le serveur PHP, **pas** les MX ni les TXT).
3. Règle de redirection `www` → `lodgedesalmadies.com` (Rules → Redirect Rules, code 301).
4. Sur la VM : `PUBLIC_APP_ORIGIN=https://lodgedesalmadies.com` dans `deploy/oracle/.env` puis `docker compose up -d site`.
5. Vérifier tout (liste de la section 3.6) sur le vrai domaine, ainsi que `/robots.txt`, le plan du site et `/llms.txt`.
6. Cloudflare → SSL/TLS : mode **Full**, « Always Use HTTPS » activé. Cache : laisser par défaut (le contenu change depuis /admin : ne pas forcer un cache long sur les pages HTML).
7. Supervision : mettre à jour l'adresse surveillée dans UptimeRobot (https://dashboard.uptimerobot.com).
8. Vercel : retirer le cron et la production du domaine **sans supprimer le projet** : https://vercel.com/cabinet-cardio-mesnana/lodge-des-almadies. Garder 2 semaines comme retour arrière.
9. Mettre à jour `PROJET.md` (hébergement, liens, variables) et `AVANCEMENT.md`.

**Retour arrière** (à tout moment pendant les 2 semaines) : dans Cloudflare DNS, remplacer les noms publics du tunnel par un CNAME `@`/`www` vers Vercel (`cname.vercel-dns.com`, avec le domaine ajouté dans le projet Vercel) et réactiver le cron Vercel. Neon et Blob n'ayant pas bougé, aucune donnée n'est à restaurer.

## 8. Après la bascule (facultatif, plus tard)

- **Photos et contenu /admin** : aujourd'hui stockés sur Vercel Blob. Pour en sortir : retirer `BLOB_READ_WRITE_TOKEN` fera écrire le contenu dans `/app/.data` (déjà prévu : volume Docker `site-data`) ; les photos téléversées ont besoin d'un dossier servi par le site (non prévu : à développer, par exemple avec Cloudflare R2). À planifier séparément, avec export préalable du contenu.
- **Base de données** : le pilote actuel (`@neondatabase/serverless`) parle uniquement à Neon. Passer à un PostgreSQL sur la VM demande de changer `src/lib/db.ts` (pilote `pg`) et de migrer les données (`pg_dump`/restauration). Neon reste le choix prudent tant que la sauvegarde automatique lui est confiée.
- **Déploiement automatique** : un workflow GitHub Actions peut lancer `deploy/oracle/deploy.sh` en SSH à chaque fusion dans `main`. Il demande de créer une clé SSH dédiée et des secrets GitHub : à faire à la demande.

## 9. Exploitation courante

| Action | Commande (sur la VM, dans le dépôt) |
|---|---|
| Mettre à jour le site | `bash deploy/oracle/deploy.sh` |
| Voir les journaux | `docker compose logs --tail=100 -f site` |
| Redémarrer | `docker compose restart site tunnel` |
| État | `docker compose ps` |

## 10. Points d'attention connus

- La construction de l'image n'a pas pu être testée dans l'environnement où ce dossier a été préparé (pas de démon Docker) ; le build Astro avec l'adaptateur Node et le démarrage du serveur, eux, ont été vérifiés. Le premier `deploy.sh` est donc aussi le premier essai réel de l'image : le faire sur `preview.` avant tout le reste.
- Le serveur lit l'adresse du visiteur dans `X-Forwarded-For`, posé par Cloudflare. Comme le port 4321 n'écoute que sur la machine, seul le tunnel peut l'atteindre : ne jamais publier ce port.
- Les secrets ne doivent jamais passer par Git, un message ou ce document. Le mot de passe Octorate qui apparaît dans les notes de réunion doit être changé (voir `docs/octorate-integration.md`).
- Coût : Oracle (forme ARM « Always Free » possible), Cloudflare Free, domaine au prix coûtant. L'enveloppe de 240 €/an laisse de la marge ; la confirmer au moment de souscrire.
