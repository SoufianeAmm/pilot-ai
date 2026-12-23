# Shared proxy settings for every /api location (included, so not a server config itself).
proxy_pass http://flowpilot_app;
proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_set_header Host $http_host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Forwarded-Host $http_host;
proxy_set_header X-Request-Id $flowpilot_request_id;
proxy_connect_timeout 2s;   # same Docker network: a live replica answers in milliseconds
proxy_send_timeout 60s;
# nginx never retries POST/PATCH on another replica (no "non_idempotent"): a write is never sent twice
proxy_next_upstream error timeout http_502 http_503;
proxy_next_upstream_tries 2;
proxy_next_upstream_timeout 10s;
# the app already answers with X-Request-Id and Spring Security's headers: hide its copies so each
# header is sent once, from here
proxy_hide_header X-Request-Id;
proxy_hide_header X-Content-Type-Options;
proxy_hide_header X-Frame-Options;
add_header X-Request-Id $flowpilot_request_id always;
include /etc/nginx/conf.d/headers.inc;
