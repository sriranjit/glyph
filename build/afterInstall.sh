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

# Add native right-click "Open Sticky Notes" taskbar/dock action to glyph.desktop
# (launches Sticky Notes directly even when Glyph is closed — zero background process needed!)
DESKTOP_FILE="/usr/share/applications/glyph.desktop"
if [ -f "$DESKTOP_FILE" ]; then
  if ! grep -q "^Actions=" "$DESKTOP_FILE"; then
    printf 'Actions=open-sticky-notes;\n' >> "$DESKTOP_FILE"
  fi
  if ! grep -q "^\[Desktop Action open-sticky-notes\]" "$DESKTOP_FILE"; then
    cat <<'EOF' >> "$DESKTOP_FILE"

[Desktop Action open-sticky-notes]
Name=Open Sticky Notes
Exec=/opt/Glyph/glyph --sticky-notes
Icon=glyph
EOF
  fi
fi

# Refresh desktop/menu caches quietly
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi

# Cleanly stop any stale invisible tray-only Glyph instance whose binary was just replaced on disk
# (never disrupts an actively open Glyph editor window that still has a renderer process!)
if command -v pgrep >/dev/null 2>&1; then
  if ! pgrep -f "/opt/Glyph/glyph.*--type=renderer" >/dev/null 2>&1; then
    for pid in $(pgrep -x glyph 2>/dev/null || true); do
      exe_link="$(readlink "/proc/$pid/exe" 2>/dev/null || true)"
      case "$exe_link" in
        *"/opt/Glyph/glyph (deleted)"*)
          kill -TERM "$pid" 2>/dev/null || true
          ;;
      esac
    done
  fi
fi

exit 0
