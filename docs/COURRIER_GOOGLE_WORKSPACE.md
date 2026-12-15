# Courrier : Hostinger → Google Workspace

Repris de la première version du guide de migration (réunion du 28/11). Indépendant de l'hébergement du site ; les enregistrements se font chez l'hébergeur DNS du domaine (Hostinger aujourd'hui).

Sans urgence côté site ; à ne pas faire le même jour que la bascule du site.

1. Avant tout : STEPH (ou Stéphane Friso) vérifie sur le webmail Hostinger quelles boîtes existent et l'historique à conserver (liste des adresses, taille de chaque boîte).
2. Souscrire Google Workspace : https://workspace.google.com (≈ 12 €/mois par utilisateur d'après la réunion). Créer le compte avec le domaine `lodgedesalmadies.com`.
3. Google demande de **prouver la propriété du domaine** : ajouter dans la zone DNS le TXT indiqué. Cela ne change pas encore le courrier.
4. Créer les utilisateurs/adresses dans la console Google : https://admin.google.com
5. Migration des anciennes boîtes avec IT for Life : eux copient les messages de Hostinger vers Google (outil de migration Google ou IMAP). Les boîtes Hostinger **restent intactes** pendant et après la copie.
6. **Jour du changement du courrier** (heure creuse, de préférence en début de semaine) dans la zone DNS → DNS :
   - Supprimer les anciens MX Hostinger et ajouter ceux de Google :

     | Type | Nom | Valeur | Priorité |
     |---|---|---|---|
     | MX | `@` | `smtp.google.com` | 1 |

     (valeur actuelle recommandée par Google, à confirmer dans la console Google : Aide → « Valeurs des enregistrements MX »)
   - **SPF** : un seul enregistrement TXT `v=spf1` sur `@`. Exemple si Resend envoie depuis un sous-domaine dédié : `v=spf1 include:_spf.google.com ~all`. Si Resend envoie depuis `@` lui-même, y ajouter `include:amazonses.com` (voir ce que Resend demande exactement dans son tableau de bord). **Jamais deux TXT `v=spf1`.**
   - **DKIM** : dans la console Google (Apps → Gmail → Authentification), générer la clé puis ajouter le TXT `google._domainkey` dans la zone DNS.
   - **DMARC** : TXT `_dmarc` avec `v=DMARC1; p=none; rua=mailto:<adresse de suivi>` au début, durcir plus tard.
   - 
7. Tests : envoyer et recevoir depuis une adresse externe, vérifier les en-têtes (SPF/DKIM « pass »), tester le formulaire de contact du site (il envoie via Resend).
8. Ne résilier l'offre mail de Hostinger qu'**après 2 à 4 semaines** de fonctionnement et une dernière vérification de l'historique.

