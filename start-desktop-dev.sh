#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
yarn --cwd frontend build
python -m backend.desktop
