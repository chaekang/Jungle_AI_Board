#!/usr/bin/env bash
set -euo pipefail

env_file="${1:-.env.production}"
IFS= read -r kopis_key
IFS= read -r exa_key

if [[ -z "$kopis_key" && -z "$exa_key" ]]; then
  exit 0
fi

if [[ ! -f "$env_file" ]]; then
  echo "Missing production environment file: $env_file" >&2
  exit 1
fi

for key in "$kopis_key" "$exa_key"; do
  if [[ -n "$key" && ! "$key" =~ ^[a-zA-Z0-9._~-]+$ ]]; then
    echo "Invalid MCP credential format." >&2
    exit 1
  fi
done

umask 077
temp_file="$(mktemp "$env_file.mcp.XXXXXX")"
trap 'rm -f -- "$temp_file"' EXIT

awk -v update_kopis="${kopis_key:+1}" \
    -v update_exa="${exa_key:+1}" '
  update_kopis && /^[[:space:]]*(export[[:space:]]+)?KOPIS_API_KEY[[:space:]]*=/ { next }
  update_exa && /^[[:space:]]*(export[[:space:]]+)?EXA_API_KEY[[:space:]]*=/ { next }
  { print }
' "$env_file" > "$temp_file"

if [[ -n "$kopis_key" ]]; then
  printf 'KOPIS_API_KEY=%s\n' "$kopis_key" >> "$temp_file"
fi
if [[ -n "$exa_key" ]]; then
  printf 'EXA_API_KEY=%s\n' "$exa_key" >> "$temp_file"
fi

mv -- "$temp_file" "$env_file"
echo "Production MCP credentials updated."
