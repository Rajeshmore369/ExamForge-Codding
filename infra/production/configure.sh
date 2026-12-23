#!/usr/bin/env bash
# Asks for the settings of the main server and writes them to app/.env. Secrets are not shown while you paste them.
set -euo pipefail
cd "$(dirname "$0")/app"
if [[ -f .env ]]; then
  read -rp "Settings already exist. Replace them? Type yes: " answer
  [[ $answer == yes ]] || exit 1
fi

ask() { # name, question, pattern, what is expected, "secret"
  local value
  while true; do
    if [[ ${5:-} == secret ]]; then read -rsp "$2: " value; echo; else read -rp "$2: " value; fi
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    if [[ $value =~ $3 && $value != *"'"* ]]; then break; fi
    echo "  That does not look right. Expected: $4"
  done
  printf -v "$1" %s "$value"
}

ask SITE_DOMAIN "Website address, for example examforge.placio.org.in" '^[a-z0-9-]+(\.[a-z0-9-]+)+$' "a name without https://"
ask DATABASE_URL "Neon connection string (hidden)" '^postgres(ql)?://[^[:space:]]+$' "text that starts with postgresql://" secret
ask RESEND_API_KEY "Resend API key (hidden)" '^re_[^[:space:]]+$' "text that starts with re_" secret
ask EMAIL_ADDRESS "Address that emails come from, on your Resend domain" '^[^[:space:]<>@]+@[^[:space:]<>@]+$' "an email address"

RUNNER_TOKEN=$(openssl rand -hex 32)
(
  umask 077
  cat > .env <<SETTINGS
SITE_DOMAIN=$SITE_DOMAIN
DATABASE_URL='$DATABASE_URL'
RESEND_API_KEY='$RESEND_API_KEY'
EMAIL_FROM='ExamForge <$EMAIL_ADDRESS>'
RUNNER_URL=http://127.0.0.1:4200
RUNNER_TOKEN=$RUNNER_TOKEN
REGISTRATION=open
SETTINGS
)
echo "Saved. To see the runner token when you create a code server, run: grep RUNNER_TOKEN /opt/examforge/infra/production/app/.env"
