#!/usr/bin/env bash
# First bootstrap: prerequisites, private directories, TLS, Postgres and Redis.
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ ${DEPLOY_ENV:-test} != production ]] || { echo 'Local simulator forbidden in production' >&2; exit 2; }
[[ $# -eq 0 ]] || { echo 'Usage: up.sh [--dry-run]' >&2; exit 2; }
for port in "$PG_PORT" "$REDIS_PORT"; do
    [[ $port =~ ^[0-9]+$ ]] && (( port > 0 && port <= 65535 )) && [[ $port != 5432 && $port != 6379 ]] || { echo 'Invalid or reserved service port' >&2; exit 2; }
done
[[ $PG_PORT != "$REDIS_PORT" ]] || { echo 'Service ports must differ' >&2; exit 2; }
domains=("$PORTAL_DOMAIN" "$API_DOMAIN" "$DASHBOARD_DOMAIN" "$CREDIT_DOMAIN" "$RECHARGE_DOMAIN" "$BBPS_DOMAIN" "$DMT_DOMAIN" "$AEPS_DOMAIN" "$SETTLEMENT_DOMAIN" "$UPI_DOMAIN" "$PG_DOMAIN" "$INSURANCE_DOMAIN" "$CMS_DOMAIN" "$NETWORK_DOMAIN" "$ADMIN_DOMAIN" "$ADMIN_API_DOMAIN" "$KYC_DOMAIN" "$SALES_DOMAIN")
for domain in "${domains[@]}"; do
    [[ $domain =~ ^[a-zA-Z0-9-]+\.v2\.localhost$ ]] || { echo 'Domains must be direct subdomains of v2.localhost' >&2; exit 2; }
done
if ! $DRY_RUN; then
    for cmd in docker sops age age-keygen openssl python3 curl; do
        command -v "$cmd" >/dev/null || { echo "Missing prerequisite: $cmd" >&2; exit 1; }
    done
    [[ -x $NGINX_BIN && -x $NODE_BIN ]] || { echo 'nginx or Node executable missing' >&2; exit 1; }
    [[ $("$NODE_BIN" -p 'process.versions.node.split(".")[0]') == 22 ]] || { echo 'Node 22 required' >&2; exit 1; }
    docker info >/dev/null || { echo 'Docker daemon unavailable' >&2; exit 1; }
fi
umask 077
run mkdir -p "$SRV/bff" "$SRV/portal" "$SRV/admin-api" "$SRV/admin/web" "$SRV/kyc/web" "$SRV/sales/web" "$ETC/rudra-bff" "$ETC/rudra-admin" "$NGINX_DIR" "$CA_DIR" "$SECRETS_DIR" "$LOG_DIR"
run chmod 700 "$ETC" "$ETC/rudra-bff" "$ETC/rudra-admin" "$CA_DIR" "$SECRETS_DIR"
if $DRY_RUN; then
    run age-keygen -o "$SECRETS_DIR/age.key"
    run openssl req -new -x509 -out "$CA_DIR/ca.pem"
    run sops_local --encrypt --age '<recipient>' '<private temporary env>'
    run docker run --name "$PG_CONTAINER" -p "127.0.0.1:$PG_PORT:5432" postgres:16
    run docker run --name "$REDIS_CONTAINER" -p "127.0.0.1:$REDIS_PORT:6379" redis:7
    run docker run --name "$MAILPIT_CONTAINER" --label local.v2.managed=true -p "127.0.0.1:$MAILPIT_SMTP_PORT:1025" -p "127.0.0.1:$MAILPIT_UI_PORT:8025" axllent/mailpit
    echo 'DRY RUN: bootstrap bff and coresim databases, roles and encrypted simulator environments'
    echo "Optional trust: security add-trusted-cert -d -r trustRoot -k \"\$HOME/Library/Keychains/login.keychain-db\" \"$CA_DIR/ca.pem\""
    exit 0
fi
[[ -f $SECRETS_DIR/age.key ]] || age-keygen -o "$SECRETS_DIR/age.key" 2>/dev/null
recipient=$(age-keygen -y "$SECRETS_DIR/age.key")
if [[ ! -f $CA_DIR/ca.pem && ! -f $CA_DIR/ca-key.pem ]]; then
    openssl req -x509 -newkey rsa:3072 -nodes -keyout "$CA_DIR/ca-key.pem" -out "$CA_DIR/ca.pem" -days 3650 -subj '/CN=Local v2 test CA' -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign' -addext 'nameConstraints=critical,permitted;DNS:.v2.localhost' >/dev/null 2>&1
fi
[[ -f $CA_DIR/ca.pem && -f $CA_DIR/ca-key.pem ]] || { echo 'Incomplete CA; repair it before retrying' >&2; exit 1; }
tmp=$(mktemp -d "$LOCAL_ROOT/.infra.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
leaf=$CA_DIR/v2.localhost.pem
leaf_key=$CA_DIR/v2.localhost.key.pem
reissue=true
if [[ -f $leaf || -f $leaf_key ]]; then
    [[ -f $leaf && -f $leaf_key ]] || { echo 'Incomplete leaf certificate; repair it before retrying' >&2; exit 1; }
    reissue=false
    for domain in "${domains[@]}"; do
        if ! openssl x509 -in "$leaf" -noout -checkhost "$domain" | grep -q 'does match'; then reissue=true; fi
    done
fi
if $reissue; then
    san=$(printf 'DNS:%s,' "${domains[@]}")
    openssl req -new -newkey rsa:2048 -nodes -keyout "$tmp/leaf.key.pem" -out "$tmp/leaf.csr" -subj "/CN=$PORTAL_DOMAIN" >/dev/null 2>&1
    printf 'subjectAltName=%s\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n' "${san%,}" > "$tmp/leaf.ext"
    openssl x509 -req -in "$tmp/leaf.csr" -CA "$CA_DIR/ca.pem" -CAkey "$CA_DIR/ca-key.pem" -CAcreateserial -out "$tmp/leaf.pem" -days 825 -extfile "$tmp/leaf.ext" >/dev/null 2>&1
    openssl verify -CAfile "$CA_DIR/ca.pem" "$tmp/leaf.pem" >/dev/null
    if [[ -f $leaf ]]; then
        backup=$(mktemp -d "$CA_DIR/leaf-backup-$(date -u +%Y%m%dT%H%M%SZ).XXXXXXXX")
        cp -p "$leaf" "$leaf_key" "$backup/"
    fi
    mv "$tmp/leaf.key.pem" "$leaf_key"
    mv "$tmp/leaf.pem" "$leaf"
fi
openssl verify -CAfile "$CA_DIR/ca.pem" "$leaf" >/dev/null
printf 'Optional trust: security add-trusted-cert -d -r trustRoot -k "%s/Library/Keychains/login.keychain-db" "%s/ca.pem"\n' "$HOME" "$CA_DIR"
# Random six-digit fixture PIN/TPIN that is not weak (repeated or consecutive digits) and differs
# from every argument.
gen_pin() {
    python3 -c 'import secrets, sys
def weak(v):
    steps = {int(b) - int(a) for a, b in zip(v, v[1:])}
    return steps in ({0}, {1}, {-1})
while True:
    v = "%06d" % secrets.randbelow(10**6)
    if not weak(v) and v not in sys.argv[1:]:
        print(v)
        break' "$@"
}
# 18 characters; the fixed prefix guarantees a letter and a digit (8–20 password rule).
gen_password() {
    printf 'a1%s' "$(openssl rand -hex 8)"
}
# First bootstrap steps 3–4: preserve generated credentials across interrupted runs.
if [[ ! -f $SECRETS_DIR/bootstrap.env.enc ]]; then
    for file in local.env.enc migrator.env.enc fixtures.env.enc admin.env.enc; do
        [[ ! -e $SECRETS_DIR/$file ]] || { echo 'Incomplete encrypted credentials; restore bootstrap.env.enc' >&2; exit 1; }
    done
    pin=$(gen_pin)
    printf 'PG_ADMIN=%s\nPG_APP=%s\nPG_ADMIN_APP=%s\nPG_MIGRATOR=%s\nREDIS_PASSWORD=%s\nPEPPER=%s\nDATA_KEY=%s\nFIXTURE_PASSWORD=%s\nFIXTURE_PIN=%s\nFIXTURE_TPIN=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(gen_password)" "$pin" "$(gen_pin "$pin")" > "$tmp/bootstrap"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/bootstrap" > "$tmp/bootstrap.enc"
    mv "$tmp/bootstrap.enc" "$SECRETS_DIR/bootstrap.env.enc"
fi
sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/bootstrap.env.enc" > "$tmp/bootstrap"
# Generated locally with restricted characters.
# shellcheck disable=SC1091
source "$tmp/bootstrap"
# Upgrade from a bootstrap file without a TPIN: add one and keep every other secret.
if [[ -z ${FIXTURE_TPIN:-} ]]; then
    FIXTURE_TPIN=$(gen_pin "$FIXTURE_PIN")
    printf 'FIXTURE_TPIN=%s\n' "$FIXTURE_TPIN" >> "$tmp/bootstrap"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/bootstrap" > "$tmp/bootstrap.enc"
    mv "$tmp/bootstrap.enc" "$SECRETS_DIR/bootstrap.env.enc"
fi
# Add the identity pepper once, including when upgrading an existing bootstrap.
if [[ -z ${IDENTITY_PEPPER_V1:-} ]]; then
    IDENTITY_PEPPER_V1=$(openssl rand -hex 32)
    printf 'IDENTITY_PEPPER_V1=%s\n' "$IDENTITY_PEPPER_V1" >> "$tmp/bootstrap"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/bootstrap" > "$tmp/bootstrap.enc"
    mv "$tmp/bootstrap.enc" "$SECRETS_DIR/bootstrap.env.enc"
fi
# Preserve the existing bootstrap credentials when adding the back-office role.
if [[ -z ${PG_ADMIN_APP:-} ]]; then
    PG_ADMIN_APP=$(openssl rand -hex 32)
    printf 'PG_ADMIN_APP=%s\n' "$PG_ADMIN_APP" >> "$tmp/bootstrap"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/bootstrap" > "$tmp/bootstrap.enc"
    mv "$tmp/bootstrap.enc" "$SECRETS_DIR/bootstrap.env.enc"
fi
# Generate each missing admin secret once, including on first bootstrap.
if [[ -z ${ADMIN_SESSION_PEPPER:-} || -z ${ADMIN_FIXTURE_PASSWORD:-} ]]; then
    if [[ -z ${ADMIN_SESSION_PEPPER:-} ]]; then
        ADMIN_SESSION_PEPPER=$(openssl rand -hex 32)
        printf 'ADMIN_SESSION_PEPPER=%s\n' "$ADMIN_SESSION_PEPPER" >> "$tmp/bootstrap"
    fi
    if [[ -z ${ADMIN_FIXTURE_PASSWORD:-} ]]; then
        ADMIN_FIXTURE_PASSWORD=$(gen_password)
        printf 'ADMIN_FIXTURE_PASSWORD=%s\n' "$ADMIN_FIXTURE_PASSWORD" >> "$tmp/bootstrap"
    fi
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/bootstrap" > "$tmp/bootstrap.enc"
    mv "$tmp/bootstrap.enc" "$SECRETS_DIR/bootstrap.env.enc"
fi
if [[ ! -f $SECRETS_DIR/local.env.enc ]]; then
    sed -e 's/^NODE_ENV=.*/NODE_ENV=production/' -e 's/^DEPLOY_ENV=.*/DEPLOY_ENV=test/' -e 's/^TEST_AUTH_ENABLED=.*/TEST_AUTH_ENABLED=true/' -e 's/^TRUST_PROXY=.*/TRUST_PROXY=1/' -e "s|^PORTAL_ORIGIN=.*|PORTAL_ORIGIN=$PORTAL_ORIGIN|" -e "s|^SALES_ORIGIN=.*|SALES_ORIGIN=$SALES_ORIGIN|" -e "s|^DATABASE_URL=.*|DATABASE_URL=postgres://app:$PG_APP@127.0.0.1:$PG_PORT/bff|" -e "s|^REDIS_URL=.*|REDIS_URL=redis://:$REDIS_PASSWORD@127.0.0.1:$REDIS_PORT|" -e "s|^SESSION_PEPPER=.*|SESSION_PEPPER=$PEPPER|" -e "s|^IDENTITY_PEPPER_V1=.*|IDENTITY_PEPPER_V1=$IDENTITY_PEPPER_V1|" -e "s|^DATA_KEY_V1=.*|DATA_KEY_V1=$DATA_KEY|" "$ROOT/bff/.env.example" > "$tmp/local"
    printf '\nTEST_AUTH_HOST_MARKER=%s\n' "$TEST_AUTH_HOST_MARKER" >> "$tmp/local"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/local" > "$tmp/local.enc"
    mv "$tmp/local.enc" "$SECRETS_DIR/local.env.enc"
fi
if [[ ! -f $SECRETS_DIR/migrator.env.enc ]]; then
    printf 'DATABASE_URL=postgres://migrator:%s@127.0.0.1:%s/bff\n' "$PG_MIGRATOR" "$PG_PORT" > "$tmp/migrator"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/migrator" > "$tmp/migrator.enc"
    mv "$tmp/migrator.enc" "$SECRETS_DIR/migrator.env.enc"
fi
if [[ ! -f $SECRETS_DIR/fixtures.env.enc ]]; then
    printf 'TEST_FIXTURE_PASSWORD=%s\nTEST_FIXTURE_PIN=%s\nTEST_FIXTURE_TPIN=%s\nADMIN_FIXTURE_PASSWORD=%s\n' "$FIXTURE_PASSWORD" "$FIXTURE_PIN" "$FIXTURE_TPIN" "$ADMIN_FIXTURE_PASSWORD" > "$tmp/fixtures"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/fixtures" > "$tmp/fixtures.enc"
    mv "$tmp/fixtures.enc" "$SECRETS_DIR/fixtures.env.enc"
fi
# Older fixture files carry a TOTP secret instead of a TPIN; swap it and keep the rest.
sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/fixtures.env.enc" > "$tmp/fixtures-upgrade"
cp "$tmp/fixtures-upgrade" "$tmp/fixtures-upgrade.next"
if ! grep -q '^TEST_FIXTURE_TPIN=' "$tmp/fixtures-upgrade"; then
    { grep -v '^TEST_FIXTURE_TOTP_SECRET=' "$tmp/fixtures-upgrade"; printf 'TEST_FIXTURE_TPIN=%s\n' "$FIXTURE_TPIN"; } > "$tmp/fixtures-upgrade.next"
fi
if ! grep -q '^ADMIN_FIXTURE_PASSWORD=' "$tmp/fixtures-upgrade"; then
    printf 'ADMIN_FIXTURE_PASSWORD=%s\n' "$ADMIN_FIXTURE_PASSWORD" >> "$tmp/fixtures-upgrade.next"
fi
if ! cmp -s "$tmp/fixtures-upgrade" "$tmp/fixtures-upgrade.next"; then
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/fixtures-upgrade.next" > "$tmp/fixtures-upgrade.enc"
    mv "$tmp/fixtures-upgrade.enc" "$SECRETS_DIR/fixtures.env.enc"
fi
# Separate credentials survive interrupted runs and upgrades from an older installation.
if [[ ! -f $SECRETS_DIR/sim-bootstrap.env.enc ]]; then
    printf 'SIM_APP_PASSWORD=%s\nSIM_MIGRATOR_PASSWORD=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > "$tmp/sim-bootstrap"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/sim-bootstrap" > "$tmp/sim-bootstrap.enc"
    mv "$tmp/sim-bootstrap.enc" "$SECRETS_DIR/sim-bootstrap.env.enc"
fi
sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/sim-bootstrap.env.enc" > "$tmp/sim-bootstrap"
# shellcheck disable=SC1091
source "$tmp/sim-bootstrap"
if [[ ! -f $SECRETS_DIR/simulator.env.enc ]]; then
    printf 'SIM_DATABASE_URL=postgres://coresim_app:%s@127.0.0.1:%s/coresim\nSIM_HOST=127.0.0.1\nSIM_PORT=3201\n' "$SIM_APP_PASSWORD" "$PG_PORT" > "$tmp/simulator"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/simulator" > "$tmp/simulator.enc"
    mv "$tmp/simulator.enc" "$SECRETS_DIR/simulator.env.enc"
fi
if [[ ! -f $SECRETS_DIR/sim-migrator.env.enc ]]; then
    printf 'SIM_DATABASE_URL=postgres://coresim_migrator:%s@127.0.0.1:%s/coresim\n' "$SIM_MIGRATOR_PASSWORD" "$PG_PORT" > "$tmp/sim-migrator"
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/sim-migrator" > "$tmp/sim-migrator.enc"
    mv "$tmp/sim-migrator.enc" "$SECRETS_DIR/sim-migrator.env.enc"
fi
sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/local.env.enc" > "$tmp/local-upgrade"
if ! grep -qx 'CORE_BASE_URL=http://127.0.0.1:3201' "$tmp/local-upgrade"; then
    if grep -q '^CORE_BASE_URL=' "$tmp/local-upgrade"; then
        sed 's|^CORE_BASE_URL=.*|CORE_BASE_URL=http://127.0.0.1:3201|' "$tmp/local-upgrade" > "$tmp/local-upgrade.next"
        mv "$tmp/local-upgrade.next" "$tmp/local-upgrade"
    else
        printf '\nCORE_BASE_URL=http://127.0.0.1:3201\n' >> "$tmp/local-upgrade"
    fi
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/local-upgrade" > "$tmp/local-upgrade.enc"
    mv "$tmp/local-upgrade.enc" "$SECRETS_DIR/local.env.enc"
fi
# P3a: drop removed settings and move an older local env to the new auth limits.
sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/local.env.enc" > "$tmp/local-p3a"
sed -E -e '/^(CORE_ADAPTER|STEP_UP_SECONDS|OTP_MAX_SENDS|OTP_SEND_WINDOW_SECONDS)=/d' -e 's/^AUTH_LOCK_SECONDS=.*/AUTH_LOCK_SECONDS=3600/' -e 's/^OTP_ATTEMPTS=.*/OTP_ATTEMPTS=3/' -e 's/^OTP_TTL_SECONDS=.*/OTP_TTL_SECONDS=300/' "$tmp/local-p3a" > "$tmp/local-p3a.next"
for setting in FACTOR_DAILY_LOCK_THRESHOLD=3 MONEY_COOLDOWN_SECONDS=21600 PASSWORD_RESET_COOL_OFF_MINUTES=1440 OTP_TTL_SECONDS=300 CAPTCHA_TTL_SECONDS=300 OTP_FLOW_MAX_SENDS=3 OTP_FLOW_MAX_WRONG=6 OTP_FLOW_TTL_SECONDS=900 "IDENTITY_PEPPER_V1=$IDENTITY_PEPPER_V1" IDENTITY_PEPPER_V2= IDENTITY_PEPPER_CURRENT_VERSION=1 ALERT_COALESCE_SECONDS=900 HOSTED_PROVIDERS=; do
    grep -q "^${setting%%=*}=" "$tmp/local-p3a.next" || printf '%s\n' "$setting" >> "$tmp/local-p3a.next"
done
# PI-1: per-install key for simulated integrity tokens; never the public dev default.
if ! grep -Eq '^INTEGRITY_SIM_KEY=.+' "$tmp/local-p3a.next" || grep -qx 'INTEGRITY_SIM_KEY=dev-integrity-sim-key-change-me' "$tmp/local-p3a.next"; then
    { grep -v '^INTEGRITY_SIM_KEY=' "$tmp/local-p3a.next"; printf 'INTEGRITY_SIM_KEY=%s\n' "$(openssl rand -hex 32)"; } > "$tmp/local-p3a.sim"
    mv "$tmp/local-p3a.sim" "$tmp/local-p3a.next"
fi
if ! cmp -s "$tmp/local-p3a" "$tmp/local-p3a.next"; then
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/local-p3a.next" > "$tmp/local-p3a.enc"
    mv "$tmp/local-p3a.enc" "$SECRETS_DIR/local.env.enc"
fi
{
    printf 'NODE_ENV=production\nDEPLOY_ENV=test\nADMIN_HOST=127.0.0.1\nADMIN_PORT=%s\n' "$ADMIN_API_PORT"
    printf 'ADMIN_BOOTSTRAP_TOKEN=\nTEMP_CREDENTIAL_TTL_HOURS=24\n'
    printf 'CORE_TLS_CA_FILE=\nCORE_TLS_CERT_FILE=\nCORE_TLS_KEY_FILE=\n'
    printf 'DATABASE_URL=postgres://admin_app:%s@127.0.0.1:%s/bff\nADMIN_WEB_ORIGIN=%s\nKYC_WEB_ORIGIN=%s\nADMIN_SESSION_PEPPER=%s\n' "$PG_ADMIN_APP" "$PG_PORT" "$ADMIN_ORIGIN" "$KYC_ORIGIN" "$ADMIN_SESSION_PEPPER"
    grep -E '^(CORE_BASE_URL|REDIS_URL|IDENTITY_PEPPER_V[12]|IDENTITY_PEPPER_CURRENT_VERSION|DATA_KEY_V[12]|DATA_KEY_CURRENT_VERSION)=' "$tmp/local-p3a.next"
} > "$tmp/admin"
if [[ -f $SECRETS_DIR/admin.env.enc ]]; then
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/admin.env.enc" > "$tmp/admin-old"
fi
if ! cmp -s "$tmp/admin" "$tmp/admin-old"; then
    sops_local --encrypt --age "$recipient" --input-type dotenv --output-type dotenv "$tmp/admin" > "$tmp/admin.enc"
    mv "$tmp/admin.enc" "$SECRETS_DIR/admin.env.enc"
fi
printf 'POSTGRES_PASSWORD=%s\n' "$PG_ADMIN" > "$tmp/postgres.env"
printf 'protected-mode yes\nrequirepass %s\nappendonly yes\nappendfsync everysec\nsave ""\nmaxmemory 256mb\nmaxmemory-policy noeviction\n' "$REDIS_PASSWORD" > "$ETC/redis.conf"
run touch "$TEST_AUTH_HOST_MARKER"
for volume in v2-local-postgres-data v2-local-redis-data; do
    if docker volume inspect "$volume" >/dev/null 2>&1; then
        [[ $(docker volume inspect -f '{{index .Labels "local.v2.managed"}}' "$volume") == true ]] || { echo "Refusing unmanaged volume $volume" >&2; exit 1; }
    else
        run docker volume create --label local.v2.managed=true "$volume" >/dev/null
    fi
done
for name in "$PG_CONTAINER" "$REDIS_CONTAINER" "$MAILPIT_CONTAINER"; do
    if docker inspect "$name" >/dev/null 2>&1; then
        [[ $(docker inspect -f '{{index .Config.Labels "local.v2.managed"}}' "$name") == true ]] || { echo "Refusing unmanaged container $name" >&2; exit 1; }
        run docker start "$name" >/dev/null
    fi
done
if ! docker inspect "$PG_CONTAINER" >/dev/null 2>&1; then
    run docker run -d --name "$PG_CONTAINER" --label local.v2.managed=true -p "127.0.0.1:$PG_PORT:5432" -v v2-local-postgres-data:/var/lib/postgresql/data --env-file "$tmp/postgres.env" --health-cmd 'pg_isready -U postgres' --health-interval 2s --health-retries 30 postgres:16 >/dev/null
fi
if ! docker inspect "$REDIS_CONTAINER" >/dev/null 2>&1; then
    run docker run -d --name "$REDIS_CONTAINER" --label local.v2.managed=true -p "127.0.0.1:$REDIS_PORT:6379" -v v2-local-redis-data:/data -v "$ETC/redis.conf:/usr/local/etc/redis/redis.conf:ro" --health-cmd 'redis-cli -a "$(sed -n "s/^requirepass //p" /usr/local/etc/redis/redis.conf)" ping 2>/dev/null | grep -q PONG' --health-interval 2s --health-retries 30 --entrypoint sh redis:7 -c 'exec redis-server /usr/local/etc/redis/redis.conf --bind 127.0.0.1 "$(hostname -i)"' >/dev/null
fi
if ! docker inspect "$MAILPIT_CONTAINER" >/dev/null 2>&1; then
    run docker run -d --name "$MAILPIT_CONTAINER" --label local.v2.managed=true -p "127.0.0.1:$MAILPIT_SMTP_PORT:1025" -p "127.0.0.1:$MAILPIT_UI_PORT:8025" axllent/mailpit >/dev/null
fi
for name in "$PG_CONTAINER" "$REDIS_CONTAINER"; do
    healthy=false
    for ((i=0; i<60; i++)); do
        [[ $(docker inspect -f '{{.State.Health.Status}}' "$name") == healthy ]] && { healthy=true; break; }
        sleep 2
    done
    $healthy || { echo "Container $name did not become healthy" >&2; exit 1; }
done
[[ $(docker exec "$REDIS_CONTAINER" sh -c 'REDISCLI_AUTH=$(sed -n "s/^requirepass //p" /usr/local/etc/redis/redis.conf) redis-cli CONFIG SET maxmemory-policy noeviction') == OK ]] || { echo 'Failed to apply Redis eviction policy' >&2; exit 1; }
[[ $(docker exec "$REDIS_CONTAINER" sh -c 'REDISCLI_AUTH=$(sed -n "s/^requirepass //p" /usr/local/etc/redis/redis.conf) redis-cli CONFIG SET save ""') == OK ]] || { echo 'Failed to disable Redis RDB snapshots' >&2; exit 1; }
{ printf "\\set app_password '%s'\n\\set admin_app_password '%s'\n\\set migrator_password '%s'\n" "$PG_APP" "$PG_ADMIN_APP" "$PG_MIGRATOR"; printf "\\set sim_app_password '%s'\n\\set sim_migrator_password '%s'\n" "$SIM_APP_PASSWORD" "$SIM_MIGRATOR_PASSWORD"; cat "$ROOT/deploy/local/bootstrap.sql"; } > "$tmp/bootstrap.sql"
run docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres < "$tmp/bootstrap.sql"
