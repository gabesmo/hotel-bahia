#!/bin/sh
cat > /usr/share/nginx/html/build-info.json <<JSON
{"version":"${APP_VERSION:-dev}","commit":"${GIT_COMMIT:-local}","apiUrl":"${API_URL:-http://localhost:3000}"}
JSON
