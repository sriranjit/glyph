#!/bin/bash
set -e

# GlyphBook Debian/Ubuntu post-install script
# Automatically registers the GPG-signed GitHub Pages APT repository so `sudo apt upgrade` works cleanly!
GLYPH_APT_URL="https://sriranjit.github.io/glyph"
GLYPH_APT_KEY_URL="https://sriranjit.github.io/glyph/glyphbook.gpg"
KEYRING="/usr/share/keyrings/glyphbook-archive-keyring.gpg"
LIST_FILE="/etc/apt/sources.list.d/glyphbook.list"

if [ -n "$GLYPH_APT_URL" ] && [ -d /etc/apt/sources.list.d ]; then
  # Remove legacy glyph.list / glyphdesk.list to avoid duplicate APT target warnings
  rm -f /etc/apt/sources.list.d/glyph.list /etc/apt/sources.list.d/glyphdesk.list
  if [ -n "$GLYPH_APT_KEY_URL" ] && command -v curl >/dev/null 2>&1 && command -v gpg >/dev/null 2>&1; then
    mkdir -p /usr/share/keyrings
    if curl -fsSL "$GLYPH_APT_KEY_URL" | gpg --dearmor --yes -o "$KEYRING" 2>/dev/null; then
      chmod 644 "$KEYRING"
      echo "deb [arch=amd64 signed-by=$KEYRING] $GLYPH_APT_URL ./" > "$LIST_FILE"
    elif [ -f "$KEYRING" ]; then
      echo "deb [arch=amd64 signed-by=$KEYRING] $GLYPH_APT_URL ./" > "$LIST_FILE"
    else
      echo "deb [arch=amd64 trusted=yes] $GLYPH_APT_URL ./" > "$LIST_FILE"
    fi
  else
    echo "deb [arch=amd64 trusted=yes] $GLYPH_APT_URL ./" > "$LIST_FILE"
  fi
fi

# Register 'glyphbook' command in /usr/bin and convenient 'glyph' CLI alias in /usr/local/bin
if [ -x /opt/GlyphBook/glyphbook ]; then
  ln -sf /opt/GlyphBook/glyphbook /usr/bin/glyphbook 2>/dev/null || true
  if [ -d /usr/local/bin ]; then
    ln -sf /opt/GlyphBook/glyphbook /usr/local/bin/glyph 2>/dev/null || true
  fi
fi

# Add native right-click "Open Sticky Notes" taskbar/dock action to glyphbook.desktop
DESKTOP_FILE="/usr/share/applications/glyphbook.desktop"
if [ -f "$DESKTOP_FILE" ]; then
  if ! grep -q "^Actions=" "$DESKTOP_FILE"; then
    printf 'Actions=open-sticky-notes;\n' >> "$DESKTOP_FILE"
  fi
  if ! grep -q "^\[Desktop Action open-sticky-notes\]" "$DESKTOP_FILE"; then
    cat <<'EOF' >> "$DESKTOP_FILE"

[Desktop Action open-sticky-notes]
Name=Open Sticky Notes
Exec=/opt/GlyphBook/glyphbook --sticky-notes
Icon=glyphbook
EOF
  fi
fi

# Refresh desktop/menu caches quietly
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi

# Cleanly stop any stale invisible tray-only instance whose binary was just replaced on disk
if command -v pgrep >/dev/null 2>&1; then
  for bin_name in glyphbook glyphdesk glyph; do
    if ! pgrep -f "/opt/Glyph.*--type=renderer" >/dev/null 2>&1; then
      for pid in $(pgrep -x "$bin_name" 2>/dev/null || true); do
        exe_link="$(readlink "/proc/$pid/exe" 2>/dev/null || true)"
        case "$exe_link" in
          *" (deleted)"*)
            kill -TERM "$pid" 2>/dev/null || true
            ;;
        esac
      done
    fi
  done
fi

exit 0
