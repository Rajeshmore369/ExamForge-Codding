#!/bin/bash
# Paste this whole file into "Startup scripts" (user data) when you create the runner server in DigitalOcean. It installs
# and starts everything in about 10 minutes. Change the next line first: it must be the RUNNER_TOKEN of the main server.
RUNNER_TOKEN=PASTE_YOUR_TOKEN_HERE

set -euo pipefail
exec > >(tee -a /var/log/examforge-setup.log) 2>&1
[[ ${#RUNNER_TOKEN} -ge 32 ]] || { echo "RUNNER_TOKEN is missing or too short"; exit 1; }
export DEBIAN_FRONTEND=noninteractive HOME=/root
apt-get update
apt-get install -y git curl
git clone --depth 1 https://github.com/Rajeshmore369/ExamForge-Codding.git /opt/examforge
cd /opt/examforge
infra/production/setup-server.sh runner

cd infra/production/runner
private_ip=$(curl -fsS http://169.254.169.254/metadata/v1/interfaces/private/0/ipv4/address)
(umask 077; printf 'RUNNER_PRIVATE_IP=%s\nRUNNER_TOKEN=%s\nRUNNER_MAX_PARALLEL=%s\n' "$private_ip" "$RUNNER_TOKEN" "$(nproc)" > .env)
docker compose up -d --build
echo "The runner is ready. Its private address is $private_ip"
