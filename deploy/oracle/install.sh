#!/usr/bin/env bash
# Installation et mise à jour du site du Lodge sur la VM Oracle, derrière le Caddy déjà en place (Dolibarr).
# Idempotent : on peut le relancer autant de fois que nécessaire (mise à jour = même commande).
#
#   bash deploy/oracle/install.sh [options]
#
#   --env-from FICHIER   reprend les valeurs d'un fichier (ex. sortie de `vercel env pull`) ; seules les variables
#                        connues sont gardées, le fichier deploy/oracle/.env est réécrit (droits 600)
#   --hosts "a,b"        noms servis par Caddy (enregistrés dans .env). Bascule : lodgedesalmadies.com,www.lodgedesalmadies.com
#   --port N             port local entre Caddy et le site (défaut 4321)
#   --cron               installe la tâche quotidienne de 5 h (seulement à la bascule, une fois le cron Vercel retiré)
#   --no-caddy           ne touche pas à Caddy (site joignable seulement en local sur 127.0.0.1:PORT)
#   --no-migrate         n'applique pas les migrations de la base
#   --no-build           réutilise l'image déjà construite si les noms servis n'ont pas changé (sinon elle est reconstruite)
#   --app-dir DOSSIER    dossier d'installation (défaut ~/lodge-des-almadies)
#
# Lancé depuis une copie du dépôt (archive décompressée, par exemple /tmp/lodge-src), il recopie le code dans
# --app-dir en gardant deploy/oracle/.env. Lancé depuis --app-dir lui-même, il utilise le code présent.
# Sécurités : contrôle de la place disque avant le build ; Caddyfile sauvegardé, bloc validé avant rechargement, ancienne
# configuration remise en cas d'échec ; seul le bloc balisé « lodge-des-almadies » est modifié ; aucun port ouvert.
set -euo pipefail

SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_DIR="${HOME}/lodge-des-almadies"
ENV_FROM="" HOSTS_ARG="" PORT_ARG="" WITH_CRON=0 NO_CADDY=0 NO_MIGRATE=0 NO_BUILD=0
MIN_FREE_GB="${MIN_FREE_GB:-3}"
MARK_BEGIN="# >>> lodge-des-almadies (géré par deploy/oracle/install.sh, ne pas modifier à la main)"
MARK_END="# <<< lodge-des-almadies"
APEX="lodgedesalmadies.com"

while [ $# -gt 0 ]; do
  case "$1" in
    --env-from) ENV_FROM="$2"; shift 2 ;;
    --hosts) HOSTS_ARG="$2"; shift 2 ;;
    --port) PORT_ARG="$2"; shift 2 ;;
    --cron) WITH_CRON=1; shift ;;
    --no-caddy) NO_CADDY=1; shift ;;
    --no-migrate) NO_MIGRATE=1; shift ;;
    --no-build) NO_BUILD=1; shift ;;
    --app-dir) APP_DIR="$2"; shift 2 ;;
    -h|--help) sed -n '2,21p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1 (voir --help)"; exit 2 ;;
  esac
done

say()  { printf '\n\033[1m== %s\033[0m\n' "$*"; }
ok()   { printf '   OK  %s\n' "$*"; }
warn() { printf '   /!\\ %s\n' "$*"; }
die()  { printf '\n\033[31mARRÊT : %s\033[0m\n' "$*" >&2; exit 1; }

command -v python3 >/dev/null || die "python3 est nécessaire (sudo apt-get install -y python3)."
command -v curl >/dev/null || die "curl est nécessaire (sudo apt-get install -y curl)."

# ---------------------------------------------------------------- 1. Docker
say "1. Docker"
command -v docker >/dev/null || die "Docker n'est pas installé sur cette machine (attendu : il fait déjà tourner Dolibarr)."
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo docker"
$DOCKER info >/dev/null 2>&1 || die "Impossible de parler à Docker, même avec sudo."
$DOCKER compose version >/dev/null 2>&1 || die "Le module « docker compose » manque."
ok "$($DOCKER --version) / $($DOCKER compose version --short)"
SUDO=""; [ "$(id -u)" -eq 0 ] || SUDO="sudo"

# ---------------------------------------------------------------- 2. Place disque
say "2. Place disque (minimum ${MIN_FREE_GB} Go libres pour construire l'image)"
DOCKER_ROOT="$($DOCKER info -f '{{.DockerRootDir}}' 2>/dev/null || echo /var/lib/docker)"
free_gb() { df -Pk "$1" 2>/dev/null | awk 'NR==2 {printf "%.1f", $4/1048576}'; }
check_space() { awk -v a="$(free_gb "$DOCKER_ROOT")" -v b="$(free_gb "$(dirname "$APP_DIR")")" -v m="$MIN_FREE_GB" 'BEGIN{exit !(a>=m && b>=0.5)}'; }
echo "   Libre : $(free_gb "$DOCKER_ROOT") Go pour Docker ($DOCKER_ROOT), $(free_gb "$(dirname "$APP_DIR")") Go pour $(dirname "$APP_DIR")"
if ! check_space; then
  warn "Pas assez de place : nettoyage sans risque (images orphelines, cache de construction)."
  $DOCKER image prune -f >/dev/null || true
  $DOCKER builder prune -f >/dev/null || true
  echo "   Après nettoyage : $(free_gb "$DOCKER_ROOT") Go"
  check_space || { df -h "$DOCKER_ROOT"; $DOCKER system df || true; die "Moins de ${MIN_FREE_GB} Go libres. Rien n'a été installé. Libérer de la place (journaux, anciennes sauvegardes) puis relancer."; }
fi
ok "place suffisante"

# ---------------------------------------------------------------- 3. Code
say "3. Code du site dans $APP_DIR"
if [ "$SRC_DIR" != "$(cd "$APP_DIR" 2>/dev/null && pwd || true)" ]; then
  [ -f "$SRC_DIR/package.json" ] && [ -f "$SRC_DIR/Dockerfile" ] || die "Copie du dépôt incomplète dans $SRC_DIR."
  NEW="${APP_DIR}.new"; rm -rf "$NEW"; mkdir -p "$NEW"
  (cd "$SRC_DIR" && tar cf - --exclude=./node_modules --exclude=./dist --exclude=./.git --exclude=./deploy/oracle/.env .) | (cd "$NEW" && tar xf -)
  [ -f "$APP_DIR/deploy/oracle/.env" ] && cp -p "$APP_DIR/deploy/oracle/.env" "$NEW/deploy/oracle/.env"
  if [ -d "$APP_DIR" ]; then rm -rf "${APP_DIR}.old"; mv "$APP_DIR" "${APP_DIR}.old"; fi
  mv "$NEW" "$APP_DIR"; rm -rf "${APP_DIR}.old"
  ok "code copié depuis $SRC_DIR"
else
  ok "code déjà en place"
fi
cd "$APP_DIR"
ENV_FILE="deploy/oracle/.env"

# ---------------------------------------------------------------- 4. Variables
say "4. Variables (deploy/oracle/.env)"
# Lecture/écriture en Python : les valeurs (secrets) ne passent jamais par la ligne de commande ni l'écran.
# Format écrit : KEY='valeur' (guillemets simples : docker compose n'interprète pas les $ des secrets).
python3 - "$ENV_FILE" "$ENV_FROM" "$HOSTS_ARG" "$PORT_ARG" "$APEX" <<'PY'
import os, re, sys
env_file, src, hosts_arg, port_arg, apex = sys.argv[1:6]
KNOWN = ["LODGE_HOSTS", "LODGE_PORT", "ADMIN_PASSWORD", "SESSION_SECRET", "STAFF_PEPPER", "CRON_SECRET",
         "DATABASE_URL", "DATABASE_URL_UNPOOLED", "BLOB_READ_WRITE_TOKEN", "PUBLIC_APP_ORIGIN",
         "RESEND_API_KEY", "CONTACT_FROM", "PUBLIC_TURNSTILE_SITEKEY", "TURNSTILE_SECRET",
         "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_TEMPLATE", "WHATSAPP_TEMPLATE_LANG",
         "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_DRIVE_ROOT_FOLDER_ID",
         "ANTHROPIC_API_KEY", "SHEETS_MODEL"]
REQUIRED = ["ADMIN_PASSWORD", "SESSION_SECRET", "STAFF_PEPPER", "CRON_SECRET", "DATABASE_URL", "BLOB_READ_WRITE_TOKEN"]

def parse(path):
    out = {}
    if not path or not os.path.exists(path):
        return out
    for raw in open(path, encoding="utf-8"):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:]
        m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$", line)
        if not m:
            continue
        k, v = m.group(1), m.group(2)
        if len(v) >= 2 and v[0] == v[-1] == '"':
            v = bytes(v[1:-1], "utf-8").decode("unicode_escape").encode("latin-1").decode("utf-8")
        elif len(v) >= 2 and v[0] == v[-1] == "'":
            v = v[1:-1]
        else:
            v = re.sub(r"\s+#.*$", "", v).strip()
        out[k] = v
    return out

cur = parse(env_file)
if src:
    if not os.path.exists(src):
        sys.exit(f"ARRÊT : fichier {src} introuvable.")
    new = parse(src)
    for k in KNOWN:
        if new.get(k):
            cur[k] = new[k]
if hosts_arg:
    cur["LODGE_HOSTS"] = ",".join(h.strip().lower() for h in hosts_arg.split(",") if h.strip())
if port_arg:
    cur["LODGE_PORT"] = port_arg
cur.setdefault("LODGE_PORT", "4321")
if not cur.get("LODGE_PORT", "").isdigit():
    sys.exit("ARRÊT : LODGE_PORT doit être un nombre.")
hosts = [h for h in cur.get("LODGE_HOSTS", "").split(",") if h]
if not hosts:
    sys.exit("ARRÊT : aucun nom à servir. Relancer avec --hosts (ex. lodge-<ip-avec-tirets>.sslip.io pour le test).")
for h in hosts:
    if not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+", h):
        sys.exit(f"ARRÊT : nom invalide dans LODGE_HOSTS : {h}")
if apex in hosts:
    cur["PUBLIC_APP_ORIGIN"] = f"https://{apex}"
elif not cur.get("PUBLIC_APP_ORIGIN"):
    cur["PUBLIC_APP_ORIGIN"] = f"https://{hosts[0]}"
bad = [k for k, v in cur.items() if "'" in v or "\n" in v]
if bad:
    sys.exit("ARRÊT : valeur avec apostrophe ou retour à la ligne non prise en charge : " + ", ".join(bad))
missing = [k for k in REQUIRED if not cur.get(k)]
os.makedirs(os.path.dirname(env_file), exist_ok=True)
tmp = env_file + ".tmp"
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as f:
    f.write("# Écrit par deploy/oracle/install.sh. Ne jamais commiter ni copier dans un message.\n")
    for k in KNOWN + sorted(k for k in cur if k not in KNOWN):
        if k in cur and k in KNOWN:
            f.write(f"{k}='{cur[k]}'\n")
os.replace(tmp, env_file)
os.chmod(env_file, 0o600)
filled = [k for k in KNOWN if cur.get(k)]
print(f"   {len(filled)} variables renseignées : {', '.join(filled)}")
print(f"   Noms servis : {', '.join(hosts)} ; adresse de l'app : {cur['PUBLIC_APP_ORIGIN']}")
if missing:
    sys.exit("ARRÊT : variables obligatoires vides : " + ", ".join(missing)
             + ". Les recopier depuis Vercel (Settings > Environment Variables) dans " + env_file + " puis relancer.")
PY
getv() { python3 -c 'import re,sys
for l in open(sys.argv[1], encoding="utf-8"):
    m = re.match(r"^"+sys.argv[2]+r"=\x27(.*)\x27$", l.strip())
    if m: print(m.group(1))' "$ENV_FILE" "$1"; }
LODGE_HOSTS="$(getv LODGE_HOSTS)"; LODGE_PORT="$(getv LODGE_PORT)"
export LODGE_HOSTS LODGE_PORT
ok "fichier prêt (droits 600)"

# ---------------------------------------------------------------- 5. Caddy (détection, sans rien changer)
CADDY_MODE="none" CADDY_CTR="" CADDY_CONF="" CADDY_HOSTFILE="" UPSTREAM="127.0.0.1:${LODGE_PORT}" CADDY_NET=""
COMPOSE_FILES=(-f docker-compose.yml)
if [ "$NO_CADDY" -eq 0 ]; then
  say "5. Caddy (détection)"
  if systemctl is-active --quiet caddy 2>/dev/null; then
    CADDY_MODE="systeme"
    CADDY_CONF="$(systemctl cat caddy 2>/dev/null | grep -oE -- '--config[= ][^ ]+' | head -1 | sed -E 's/--config[= ]//')"
    CADDY_CONF="${CADDY_CONF:-/etc/caddy/Caddyfile}"; CADDY_HOSTFILE="$CADDY_CONF"
    ok "Caddy installé sur la machine (service systemd), configuration $CADDY_CONF"
  else
    CADDY_CTR="$($DOCKER ps --format '{{.Names}} {{.Image}}' | awk '$2 ~ /(^|\/)caddy(:|@|$)/ {print $1; exit}')"
    [ -n "$CADDY_CTR" ] || die "Caddy introuvable (ni service, ni conteneur). Relancer avec --no-caddy pour un essai en local, et me le signaler."
    CADDY_MODE="conteneur"
    args="$($DOCKER inspect -f '{{join .Config.Entrypoint " "}} {{join .Config.Cmd " "}}' "$CADDY_CTR")"
    CADDY_CONF="$(grep -oE -- '--config[= ][^ ]+' <<<"$args" | head -1 | sed -E 's/--config[= ]//')"; CADDY_CONF="${CADDY_CONF:-/etc/caddy/Caddyfile}"
    # Fichier de l'hôte monté sur la configuration (fichier seul, ou dossier parent)
    CADDY_HOSTFILE="$($DOCKER inspect -f '{{range .Mounts}}{{.Destination}}|{{.Source}}{{"\n"}}{{end}}' "$CADDY_CTR" | python3 -c '
import sys
conf = sys.argv[1]; best = ""
for l in sys.stdin:
    if "|" not in l: continue
    d, s = l.strip().split("|", 1)
    if conf == d: print(s); sys.exit()
    if conf.startswith(d.rstrip("/") + "/") and len(d) > len(best): best = d; src = s
if best: print(src + conf[len(best.rstrip("/")):])' "$CADDY_CONF")"
    [ -n "$CADDY_HOSTFILE" ] && $SUDO test -f "$CADDY_HOSTFILE" || die "Caddyfile du conteneur $CADDY_CTR non monté depuis la machine : je ne peux pas le modifier proprement."
    netmode="$($DOCKER inspect -f '{{.HostConfig.NetworkMode}}' "$CADDY_CTR")"
    if [ "$netmode" = "host" ]; then
      ok "conteneur $CADDY_CTR (réseau de la machine), configuration $CADDY_HOSTFILE"
    else
      CADDY_NET="$($DOCKER inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$CADDY_CTR" | grep -v '^$' | head -1)"
      [ -n "$CADDY_NET" ] || die "Réseau Docker du conteneur Caddy introuvable."
      UPSTREAM="lodge-site:4321"
      printf 'networks:\n  caddy:\n    external: true\n    name: %s\nservices:\n  site:\n    networks: [default, caddy]\n' "$CADDY_NET" > deploy/oracle/docker-compose.caddy.yml
      COMPOSE_FILES+=(-f deploy/oracle/docker-compose.caddy.yml)
      ok "conteneur $CADDY_CTR (réseau $CADDY_NET), configuration $CADDY_HOSTFILE ; le site rejoint ce réseau"
    fi
  fi
  # Nos noms ne doivent pas déjà être servis ailleurs dans le Caddyfile (hors de notre bloc)
  outside="$($SUDO cat "$CADDY_HOSTFILE" | awk -v b="$MARK_BEGIN" -v e="$MARK_END" '$0==b{s=1} !s{print} $0==e{s=0}')"
  for h in ${LODGE_HOSTS//,/ }; do
    grep -qE "(^|[ ,])(https?://)?${h//./\\.}([ ,:{]|$)" <<<"$outside" && die "$h est déjà déclaré dans $CADDY_HOSTFILE hors du bloc du Lodge : rien n'est modifié."
  done
  ok "aucun conflit de nom dans la configuration actuelle"
else
  say "5. Caddy : ignoré (--no-caddy)"
fi
[ -f deploy/oracle/docker-compose.caddy.yml ] && [ "$CADDY_MODE" != "conteneur" ] && rm -f deploy/oracle/docker-compose.caddy.yml
DC() { $DOCKER compose --env-file "$ENV_FILE" "${COMPOSE_FILES[@]}" "$@"; }

# Port local libre (ou déjà le nôtre)
if ss -ltnH 2>/dev/null | awk '{print $4}' | grep -qE "(^|:)${LODGE_PORT}$"; then
  $DOCKER ps --format '{{.Names}}' | grep -qx lodge-site || die "Le port ${LODGE_PORT} est déjà pris par un autre programme : relancer avec --port <autre>."
fi

# ---------------------------------------------------------------- 6. Image
built_hosts="$($DOCKER image inspect -f '{{index .Config.Labels "lodge.hosts"}}' lodge-des-almadies:latest 2>/dev/null || echo '?')"
if [ "$NO_BUILD" -eq 1 ] && [ "$built_hosts" = "$LODGE_HOSTS" ]; then
  say "6. Image : réutilisée (--no-build)"
else
  say "6. Construction de l'image (quelques minutes la première fois)"
  DC build site
  ok "image lodge-des-almadies:latest construite"
fi

# ---------------------------------------------------------------- 7. Migrations
if [ "$NO_MIGRATE" -eq 0 ]; then
  say "7. Migrations de la base (sans effet si déjà appliquées)"
  DC run --rm --no-deps site node db/migrate.mjs
else
  say "7. Migrations : ignorées (--no-migrate)"
fi

# ---------------------------------------------------------------- 8. Démarrage
say "8. Démarrage du site"
DC up -d --remove-orphans site
for i in $(seq 1 30); do
  code="$(curl -s --noproxy "*" --max-time 15 -o /dev/null -w '%{http_code}' "http://127.0.0.1:${LODGE_PORT}/" || true)"
  [ "$code" = "200" ] && break; sleep 2
done
[ "${code:-}" = "200" ] || { DC logs --tail=80 site; die "Le site ne répond pas en local (code ${code:-aucun}). Caddy n'a pas été touché."; }
ok "le site répond en local sur 127.0.0.1:${LODGE_PORT}"

# ---------------------------------------------------------------- 9. Bloc Caddy
if [ "$CADDY_MODE" != "none" ]; then
  say "9. Bloc Caddy du Lodge"
  WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
  $SUDO cat "$CADDY_HOSTFILE" > "$WORK/current"
  python3 - "$WORK/current" "$WORK/candidate" "$LODGE_HOSTS" "$UPSTREAM" "$APEX" "$MARK_BEGIN" "$MARK_END" <<'PY'
import sys
cur, cand, hosts, upstream, apex, b, e = sys.argv[1:8]
hosts = [h for h in hosts.split(",") if h]
www = "www." + apex
main = [h for h in hosts if h != www or apex not in hosts]
block = [b]
if www in hosts and apex in hosts:
    block += [f"{www} {{", f"\tredir https://{apex}{{uri}} permanent", "}", ""]
block += [", ".join(main) + " {", "\tencode zstd gzip", "\treverse_proxy " + upstream, "}", e]
lines, out, skip = open(cur, encoding="utf-8").read().splitlines(), [], False
for l in lines:
    if l == b: skip = True; continue
    if l == e: skip = False; continue
    if not skip: out.append(l)
while out and not out[-1].strip(): out.pop()
open(cand, "w", encoding="utf-8").write("\n".join(out + [""] + block) + "\n")
PY
  if cmp -s "$WORK/current" "$WORK/candidate"; then
    ok "configuration déjà à jour, Caddy non rechargé"
  else
    diff -u "$WORK/current" "$WORK/candidate" | sed 's/^/   /' || true
    CONF_DIR="$(dirname "$CADDY_CONF")"; TRY="$CONF_DIR/Caddyfile.lodge-essai"
    if [ "$CADDY_MODE" = "systeme" ]; then
      $SUDO cp "$WORK/candidate" "$TRY"
      validate() { $SUDO caddy validate --adapter caddyfile --config "$TRY" >"$WORK/val" 2>&1; }
      reload()   { $SUDO systemctl reload caddy; }
      cleanup()  { $SUDO rm -f "$TRY"; }
    else
      # Essai écrit à côté de la configuration (imports relatifs) ou, si ce dossier est en lecture seule, dans /tmp.
      $DOCKER exec -i "$CADDY_CTR" sh -c "cat > '$TRY'" < "$WORK/candidate" 2>/dev/null \
        || { TRY="/tmp/Caddyfile.lodge-essai"; $DOCKER exec -i "$CADDY_CTR" sh -c "cat > '$TRY'" < "$WORK/candidate"; }
      validate() { $DOCKER exec "$CADDY_CTR" caddy validate --adapter caddyfile --config "$TRY" >"$WORK/val" 2>&1; }
      reload()   { $DOCKER exec "$CADDY_CTR" caddy reload --adapter caddyfile --config "$CADDY_CONF"; }
      cleanup()  { $DOCKER exec "$CADDY_CTR" rm -f "$TRY" || true; }
    fi
    if ! validate; then tail -20 "$WORK/val"; cleanup; die "Nouvelle configuration Caddy refusée à la validation : rien n'a été changé dans Caddy."; fi
    cleanup
    BAK="${CADDY_HOSTFILE}.avant-lodge-$(date +%Y%m%d-%H%M%S)"
    $SUDO cp -p "$CADDY_HOSTFILE" "$BAK"
    # Réécriture sur place (même fichier) : un fichier monté seul dans un conteneur reste lié.
    $SUDO sh -c "cat '$WORK/candidate' > '$CADDY_HOSTFILE'"
    if reload; then
      ok "Caddy rechargé (sauvegarde : $BAK)"
    else
      $SUDO sh -c "cat '$BAK' > '$CADDY_HOSTFILE'"; reload || true
      die "Rechargement de Caddy refusé : ancienne configuration remise ($BAK)."
    fi
  fi
fi

# ---------------------------------------------------------------- 10. Tâche quotidienne
if [ "$WITH_CRON" -eq 1 ]; then
  say "10. Tâche quotidienne (5 h)"
  LINE="0 5 * * * $APP_DIR/deploy/oracle/cron-daily.sh >> $HOME/lodge-cron.log 2>&1"
  (crontab -l 2>/dev/null | grep -v 'deploy/oracle/cron-daily.sh' || true; echo "$LINE") | crontab -
  ok "crontab : $LINE"
fi

# ---------------------------------------------------------------- 11. Nettoyage et vérification
say "11. Nettoyage et vérification"
$DOCKER image prune -f >/dev/null || true
$DOCKER builder prune -f --filter until=24h >/dev/null || true
echo "   Place libre après installation : $(free_gb "$DOCKER_ROOT") Go"
fail=0
for h in ${LODGE_HOSTS//,/ }; do
  if [ "$CADDY_MODE" != "none" ]; then
    c="$(curl -s --noproxy "*" -o /dev/null -w '%{http_code}' --max-time 60 --resolve "$h:443:127.0.0.1" "https://$h/" || true)"
    if [ "$c" = "200" ] || [ "$c" = "301" ]; then ok "https://$h/ répond ($c) via Caddy"
    else warn "https://$h/ ne répond pas encore via Caddy (code ${c:-aucun}) : certificat en cours ou nom pas encore dirigé vers cette machine."; fail=1; fi
  fi
done
c="$(curl -s --noproxy "*" --max-time 15 -o /dev/null -w '%{http_code}' "http://127.0.0.1:${LODGE_PORT}/api/cron/daily" || true)"
[ "$c" = "401" ] && ok "tâche quotidienne protégée (401 sans jeton)" || warn "/api/cron/daily répond $c sans jeton (attendu 401)"
DC ps
echo
[ "$fail" -eq 0 ] && echo "Terminé : le site du Lodge tourne sur cette machine." || echo "Terminé avec avertissements (voir ci-dessus)."
echo "Journaux : cd $APP_DIR && $DOCKER compose logs --tail=100 -f site"
