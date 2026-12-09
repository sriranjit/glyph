#!/bin/bash
set -e

# Glyph Debian/Ubuntu post-install script
# Once your GitHub Pages APT repository is live, set GLYPH_APT_URL (e.g. "https://<user>.github.io/glyph")
# so every .deb installation automatically enables `sudo apt update && sudo apt upgrade`!
GLYPH_APT_URL="https://sriranjit.github.io/glyph"
GLYPH_APT_KEY_URL=""

if [ -n "$GLYPH_APT_URL" ] && [ -d /etc/apt/sources.list.d ]; then
  if [ -n "$GLYPH_APT_KEY_URL" ] && command -v curl >/dev/null 2>&1 && command -v gpg >/dev/null 2>&1; then
    mkdir -p /usr/share/keyrings
    if curl -fsSL "$GLYPH_APT_KEY_URL" | gpg --dearmor --yes -o /usr/share/keyrings/glyph-archive-keyring.gpg 2>/dev/null; then
      echo "deb [arch=amd64 signed-by=/usr/share/keyrings/glyph-archive-keyring.gpg] ${GLYPH_APT_URL} ./" > /etc/apt/sources.list.d/glyph.list
    else
      echo "deb [arch=amd64 trusted=yes] ${GLYPH_APT_URL} ./" > /etc/apt/sources.list.d/glyph.list
    fi
  else
    echo "deb [arch=amd64 trusted=yes] ${GLYPH_APT_URL} ./" > /etc/apt/sources.list.d/glyph.list
  fi
fi

# Refresh desktop/menu caches quietly
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi

exit 0
