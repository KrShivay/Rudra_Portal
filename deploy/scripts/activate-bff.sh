#!/usr/bin/env bash
set -euo pipefail
base=$1 release=$2 ports=$3 deploy_env=$4
[[ $deploy_env == test || $deploy_env == production ]] || exit 2
envdir=/etc/rudra-bff
cd "$base"
exec 9>.deploy.lock
flock -n 9
old=$(readlink current || true)
install -d -o root -g root -m 700 "$envdir"
work=$(mktemp -d "$envdir/.deploy.XXXXXX")
chmod 700 "$work"
changed=false
had_env=false
had_sim_env=false
if [[ -f $envdir/core-sim.env ]]; then cp -p "$envdir/core-sim.env" "$work/previous-sim.env"; had_sim_env=true; fi
if [[ -f $envdir/bff.env ]]; then cp -p "$envdir/bff.env" "$work/previous.env"; had_env=true; fi
ready() {
    local port=$1
    for ((attempt=0; attempt<30; attempt++)); do
        if curl --fail --silent --max-time 2 "http://127.0.0.1:$port/readyz" >/dev/null; then return 0; fi
        sleep 1
    done
    return 1
}
rollback() {
    local status=$?
    trap - EXIT
    if (( status != 0 )) && $changed; then
        echo 'Activation failed; restoring previous code and environment (SQL is forward-only)' >&2
        if [[ -n $old ]]; then
            ln -s "$old" .rollback-next && mv -Tf .rollback-next current
            if $had_env; then install -o root -g root -m 600 "$work/previous.env" "$envdir/bff.env"; fi
            if [[ $deploy_env != production ]]; then
                if $had_sim_env; then install -o root -g root -m 600 "$work/previous-sim.env" "$envdir/core-sim.env"; systemctl restart core-sim.service && ready 3201 || echo 'ROLLBACK FAILED: core-sim' >&2; else systemctl stop core-sim.service || true; fi
            fi
            for port in $ports; do
                systemctl restart "bff@$port.service" && ready "$port" || echo "ROLLBACK FAILED: bff@$port" >&2
            done
            systemctl restart worker.service || echo 'ROLLBACK FAILED: worker' >&2
        else
            for port in $ports; do systemctl stop "bff@$port.service" || true; done
            systemctl stop worker.service || true
            if [[ $deploy_env != production ]]; then systemctl stop core-sim.service || true; fi
            rm -f current
            if $had_env; then install -o root -g root -m 600 "$work/previous.env" "$envdir/bff.env"; else rm -f "$envdir/bff.env"; fi
            echo 'First deploy failed: services stopped; no previous release exists' >&2
        fi
    fi
    rm -rf -- "$work"
    exit "$status"
}
trap rollback EXIT
export SOPS_AGE_KEY_FILE=/etc/sops/age/keys.txt
umask 077
sops --decrypt --input-type dotenv --output-type dotenv "$release/bff.env.enc" > "$work/bff.env"
sops --decrypt --input-type dotenv --output-type dotenv "$release/migrator.env.enc" > "$work/migrator.env"
# Parse env via Node, never source secrets as shell commands or print values.
/usr/bin/node --env-file="$work/bff.env" --input-type=module - "$base/$release" "$deploy_env" <<'JS'
const { loadConfig } = await import(process.argv[2] + '/dist/platform/config.js');
const c = loadConfig();
if (c.DEPLOY_ENV !== process.argv[3]) throw new Error('DEPLOY_ENV mismatch');
if (c.NODE_ENV !== 'production' || c.HOST !== '127.0.0.1' || c.TRUST_PROXY !== 1 ||
    c.SHUTDOWN_TIMEOUT_MS > 10000 || !c.PORTAL_ORIGIN.startsWith('https://')) {
  throw new Error('Require production, loopback, TRUST_PROXY=1, HTTPS portal and shutdown <=10000ms');
}
// Test auth also needs the server's host marker, so a copied env cannot enable it.
const { assertTestAuthHost } = await import(process.argv[2] + '/dist/modules/test-auth/test-auth.js');
assertTestAuthHost(c);
JS
if [[ $deploy_env != production ]]; then
    sops --decrypt --input-type dotenv --output-type dotenv "$release/simulator.env.enc" > "$work/core-sim.env"
    sops --decrypt --input-type dotenv --output-type dotenv "$release/sim-migrator.env.enc" > "$work/sim-migrator.env"
    if grep -Ev '^(SIM_[A-Z0-9_]+=[^[:cntrl:]]*|[[:space:]]*|#.*)$' "$work/core-sim.env" >/dev/null; then echo 'Invalid simulator environment keys' >&2; exit 1; fi
    if grep -Ev '^(SIM_DATABASE_URL=[^[:cntrl:]]*|[[:space:]]*|#.*)$' "$work/sim-migrator.env" >/dev/null; then echo 'Invalid simulator migrator environment keys' >&2; exit 1; fi
    systemd-run --quiet --wait --pipe --collect --unit="core-sim-migrate-$release" \
        --uid=core-sim --gid=core-sim --working-directory="$base/$release" \
        --property="EnvironmentFile=$work/sim-migrator.env" \
        --property=NoNewPrivileges=yes /usr/bin/node migrate.mjs --simulator
    sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d coresim -f "$base/$release/sim-grants.sql"
fi
# Root systemd reads the env before dropping privileges; migrator role never
# enters the API/worker EnvironmentFile. Unique transient unit per deploy.
systemd-run --quiet --wait --pipe --collect --unit="bff-migrate-$release" \
    --uid=bff --gid=bff --working-directory="$base/$release" \
    --property="EnvironmentFile=$work/migrator.env" \
    --property=NoNewPrivileges=yes /usr/bin/node migrate.mjs
install -o root -g root -m 600 "$work/migrator.env" "$envdir/migrator.env"
install -o root -g root -m 600 "$work/bff.env" "$envdir/bff.env.next"
changed=true
mv -f "$envdir/bff.env.next" "$envdir/bff.env"
ln -s "$release" .current-next
mv -Tf .current-next current
if [[ $deploy_env != production ]]; then
    install -o root -g root -m 600 "$work/core-sim.env" "$envdir/core-sim.env"
    systemctl restart core-sim.service
    ready 3201
fi
for port in $ports; do
    systemctl restart "bff@$port.service"
    ready "$port"
done
systemctl restart worker.service
sleep 5
systemctl is-active --quiet worker.service
# Preserve rollback env root-only; never store plaintext in a release folder.
if $had_env; then install -o root -g root -m 600 "$work/previous.env" "$envdir/previous.env"; fi
if $had_sim_env; then install -o root -g root -m 600 "$work/previous-sim.env" "$envdir/previous-core-sim.env"; fi
printf 'Activated release %s\n' "$release"
