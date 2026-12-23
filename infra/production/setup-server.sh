#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server. Run as root:
#   setup-server.sh app      Docker
#   setup-server.sh runner   Docker, gVisor and the language images
set -euo pipefail

role=${1:-}
[[ $role == app || $role == runner ]] || { echo "Usage: $0 app|runner" >&2; exit 1; }
[[ $EUID == 0 ]] || { echo "Run this as root" >&2; exit 1; }
. /etc/os-release
[[ $ID == ubuntu ]] || { echo "This script is for Ubuntu" >&2; exit 1; }
arch=$(dpkg --print-architecture)
# A new server installs updates by itself at first, so wait for that instead of failing.
apt() { apt-get -o DPkg::Lock::Timeout=600 "$@"; }
if [[ $role == app ]]; then cloud-init status --wait >/dev/null || true; fi

apt update
apt install -y ca-certificates curl gnupg unattended-upgrades

if ! command -v docker >/dev/null; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /usr/share/keyrings/docker.asc
  echo "deb [arch=$arch signed-by=/usr/share/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt update
  apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

# Building the website needs more memory than running it.
if [[ $role == app && -z $(swapon --noheadings) ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if [[ $role == runner ]]; then
  curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor --yes -o /usr/share/keyrings/gvisor.gpg
  echo "deb [arch=$arch signed-by=/usr/share/keyrings/gvisor.gpg] https://storage.googleapis.com/gvisor/releases release main" \
    > /etc/apt/sources.list.d/gvisor.list
  apt update
  apt install -y runsc
  runsc install
  systemctl reload docker
  docker pull node:22-alpine
  docker pull python:3.13-alpine
  docker pull eclipse-temurin:25-jdk-alpine # Java
  docker pull gcc:15 # C and C++, about 2 GB
  kernel=$(docker run --rm --runtime runsc --network none node:22-alpine uname -r)
  [[ $kernel == *gvisor* ]] || { echo "gVisor is not working: programs see kernel $kernel" >&2; exit 1; }
  echo "gVisor works."
fi
echo "This server is ready."
