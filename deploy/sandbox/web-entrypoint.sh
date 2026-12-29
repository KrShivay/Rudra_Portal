#!/usr/bin/env sh
set -eu

PORTAL_PORT="${SANDBOX_PORTAL_PORT:-13000}"
API_PORT="${SANDBOX_API_PORT:-13001}"
SIM_PORT="${SANDBOX_SIM_PORT:-13201}"
ADMIN_PORT="${SANDBOX_ADMIN_PORT:-13300}"
ADMIN_API_PORT="${SANDBOX_ADMIN_API_PORT:-13301}"
SALES_PORT="${SANDBOX_SALES_PORT:-13303}"
KYC_PORT="${SANDBOX_KYC_PORT:-13302}"

DASHBOARD_PORT="${SANDBOX_DASHBOARD_PORT:-13010}"
CREDIT_PORT="${SANDBOX_CREDIT_PORT:-13011}"
RECHARGE_PORT="${SANDBOX_RECHARGE_PORT:-13012}"
BBPS_PORT="${SANDBOX_BBPS_PORT:-13013}"
DMT_PORT="${SANDBOX_DMT_PORT:-13014}"
AEPS_PORT="${SANDBOX_AEPS_PORT:-13015}"
SETTLEMENT_PORT="${SANDBOX_SETTLEMENT_PORT:-13016}"
UPI_PORT="${SANDBOX_UPI_PORT:-13017}"
PG_PORT="${SANDBOX_PG_PORT:-13018}"
INSURANCE_PORT="${SANDBOX_INSURANCE_PORT:-13019}"
CMS_PORT="${SANDBOX_CMS_PORT:-13020}"
NETWORK_PORT="${SANDBOX_NETWORK_PORT:-13021}"
DEVICES_PORT="${SANDBOX_DEVICES_PORT:-13022}"
REGISTRATION_PORT="${SANDBOX_REGISTRATION_PORT:-13023}"

PORTAL_ORIGIN="http://localhost:${PORTAL_PORT}"
API_ORIGIN="http://localhost:${API_PORT}"
ADMIN_API_ORIGIN="http://localhost:${ADMIN_API_PORT}"

cat > /srv/rudra/portal/shell/config.json <<EOF
{
  "apiUrl": "${API_ORIGIN}",
  "remotes": {
    "dashboard": "http://localhost:${DASHBOARD_PORT}/mf-manifest.json",
    "credit": "http://localhost:${CREDIT_PORT}/mf-manifest.json",
    "recharge": "http://localhost:${RECHARGE_PORT}/mf-manifest.json",
    "bbps": "http://localhost:${BBPS_PORT}/mf-manifest.json",
    "dmt": "http://localhost:${DMT_PORT}/mf-manifest.json",
    "aeps": "http://localhost:${AEPS_PORT}/mf-manifest.json",
    "settlement": "http://localhost:${SETTLEMENT_PORT}/mf-manifest.json",
    "upi": "http://localhost:${UPI_PORT}/mf-manifest.json",
    "pg": "http://localhost:${PG_PORT}/mf-manifest.json",
    "insurance": "http://localhost:${INSURANCE_PORT}/mf-manifest.json",
    "cms": "http://localhost:${CMS_PORT}/mf-manifest.json",
    "network": "http://localhost:${NETWORK_PORT}/mf-manifest.json",
    "devices": "http://localhost:${DEVICES_PORT}/mf-manifest.json",
    "registration": "http://localhost:${REGISTRATION_PORT}/mf-manifest.json"
  },
  "flags": {
    "mockApi": false
  }
}
EOF

printf '{"adminApiUrl":"%s"}\n' "${ADMIN_API_ORIGIN}" > /srv/rudra/admin/web/config.json
printf '{"adminApiUrl":"%s"}\n' "${ADMIN_API_ORIGIN}" > /srv/rudra/kyc/web/config.json

printf '{"apiUrl":"http://sales.localhost:%s"}\n' "${SALES_PORT}" > /srv/rudra/sales/web/config.json

REMOTE_ORIGINS="http://localhost:${DASHBOARD_PORT} http://localhost:${CREDIT_PORT} http://localhost:${RECHARGE_PORT} http://localhost:${BBPS_PORT} http://localhost:${DMT_PORT} http://localhost:${AEPS_PORT} http://localhost:${SETTLEMENT_PORT} http://localhost:${UPI_PORT} http://localhost:${PG_PORT} http://localhost:${INSURANCE_PORT} http://localhost:${CMS_PORT} http://localhost:${NETWORK_PORT} http://localhost:${DEVICES_PORT} http://localhost:${REGISTRATION_PORT}"

for remote in dashboard credit recharge bbps dmt aeps settlement upi pg insurance cms network devices registration; do
  if [ -f "/srv/rudra/portal/${remote}/index.html" ]; then
    sed -i "s|__PORTAL_ORIGIN__|${PORTAL_ORIGIN}|g" "/srv/rudra/portal/${remote}/index.html"
  fi
done

rm -f /etc/nginx/conf.d/default.conf

cat > /etc/nginx/conf.d/sandbox.conf <<EOF
server_tokens off;
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_types application/javascript application/json application/wasm text/css image/svg+xml;

map \$uri \$sandbox_portal_cache {
    default no-cache;
    ~*(?:remoteEntry[^/]*\.js|mf-manifest\.json|mf-stats\.json|config\.json|index\.html)$ no-cache;
    "~*[.-][0-9a-f]{8,}\." "public, max-age=31536000, immutable";
}

server {
    listen ${PORTAL_PORT};
    root /srv/rudra/portal/shell;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(self)" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' ${REMOTE_ORIGINS}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' https:; connect-src 'self' ${API_ORIGIN} ${REMOTE_ORIGINS}; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'" always;
    add_header Cache-Control \$sandbox_portal_cache;

    location ~ /\. { return 404; }
    location ~* \.(?:js|css|json|map|wasm|png|svg|ico|woff2?)$ { try_files \$uri =404; }
    location / { try_files \$uri \$uri/ /index.html; }
}

server {
    listen ${API_PORT};
    add_header X-Content-Type-Options nosniff always;
    client_max_body_size 1m;
    location ^~ /sales/ { return 404; }
    location = /metrics { deny all; }
    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Host \$http_host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_buffering off;
    }
}

server {
    listen ${SIM_PORT};
    add_header X-Content-Type-Options nosniff always;
    client_max_body_size 2m;
    location / {
        proxy_pass http://127.0.0.1:3201;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Host \$http_host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_buffering off;
    }
}

server {
    listen ${ADMIN_PORT};
    root /srv/rudra/admin/web;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'self'; connect-src 'self' ${ADMIN_API_ORIGIN}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" always;
    add_header Cache-Control no-store;
    location ~ /\. { return 404; }
    location ~* \.(?:js|css|json|map|wasm|png|svg|ico|woff2?|html)$ { try_files \$uri =404; }
    location / { try_files \$uri /index.html; }
}

server {
    listen ${ADMIN_API_PORT};
    add_header X-Content-Type-Options nosniff always;
    client_max_body_size 1m;
    location = /metrics { deny all; }
    location = /kyc/cases/v1/profile {
        client_max_body_size 14m;
        proxy_pass http://127.0.0.1:3301;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Host \$http_host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_buffering off;
    }
    location / {
        proxy_pass http://127.0.0.1:3301;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Host \$http_host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_buffering off;
    }
}

server {
    listen ${SALES_PORT};
    server_name sales.localhost;
    if (\$host != sales.localhost) { return 404; }
    root /srv/rudra/sales/web;
    access_log off;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(self)" always;
    add_header Cache-Control no-store always;
    location ^~ /sales/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host \$http_host;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Host \$http_host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_buffering off;
    }
    location ~ /\. { return 404; }
    location ~* \.(?:js|css|json|map|wasm|png|svg|ico|woff2?|html)$ { try_files \$uri =404; }
    location / { try_files \$uri /index.html =404; }
}

server {
    listen ${KYC_PORT};
    root /srv/rudra/kyc/web;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    add_header Content-Security-Policy "default-src 'self'; connect-src 'self' ${ADMIN_API_ORIGIN}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" always;
    add_header Cache-Control no-store;
    location ~ /\. { return 404; }
    location ~* \.(?:js|css|json|map|wasm|png|svg|ico|woff2?|html)$ { try_files \$uri =404; }
    location / { try_files \$uri /index.html =404; }
}
EOF

append_remote() {
  name="$1"
  port="$2"
  cat >> /etc/nginx/conf.d/sandbox.conf <<EOF

server {
    listen ${port};
    root /srv/rudra/portal/${name};
    add_header Access-Control-Allow-Origin "${PORTAL_ORIGIN}" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Cache-Control \$sandbox_portal_cache;
    location = / { rewrite ^ /index.html last; }
    location = /index.html {
        add_header Cache-Control no-cache always;
        add_header Content-Security-Policy "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" always;
        try_files \$uri =404;
    }
    location ~* \.(?:js|css|json|map|wasm|png|svg|ico|woff2?)$ { try_files \$uri =404; }
    location / {
        error_page 404 /index.html;
        return 404;
    }
}
EOF
}

append_remote dashboard "${DASHBOARD_PORT}"
append_remote credit "${CREDIT_PORT}"
append_remote recharge "${RECHARGE_PORT}"
append_remote bbps "${BBPS_PORT}"
append_remote dmt "${DMT_PORT}"
append_remote aeps "${AEPS_PORT}"
append_remote settlement "${SETTLEMENT_PORT}"
append_remote upi "${UPI_PORT}"
append_remote pg "${PG_PORT}"
append_remote insurance "${INSURANCE_PORT}"
append_remote cms "${CMS_PORT}"
append_remote network "${NETWORK_PORT}"
append_remote devices "${DEVICES_PORT}"
append_remote registration "${REGISTRATION_PORT}"
