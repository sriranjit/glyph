#!/bin/bash
set -e

# GlyphBook Debian/Ubuntu post-install script
# Automatically registers the GPG-signed GitHub Pages APT repository so `sudo apt upgrade` works cleanly,
# and seamlessly upgrades/redirects any legacy `glyph` or `glyphdesk` install in-place (no duplicate app!).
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

# Clean up any stale glyphdesk symlink
if [ -L /usr/bin/glyphdesk ] && [ ! -e /opt/GlyphDesk/glyphdesk ]; then
  rm -f /usr/bin/glyphdesk 2>/dev/null || true
fi

# Seamless in-place takeover if legacy `glyph` (<= 1.0.10) is still installed via `dpkg -i` in-app updater:
# 1) Atomically replace legacy /opt/Glyph/glyph (via rename so it NEVER fails with ETXTBSY while running!)
if [ -d /opt/Glyph ] && [ -e /opt/Glyph/glyph ]; then
  cat > /opt/Glyph/glyph.glyphbook-new <<'WRAP'
#!/bin/sh
exec /opt/GlyphBook/glyphbook "$@"
WRAP
  chmod 755 /opt/Glyph/glyph.glyphbook-new 2>/dev/null || true
  mv -f /opt/Glyph/glyph.glyphbook-new /opt/Glyph/glyph 2>/dev/null || true
fi

# 2) Hide legacy glyph.desktop from Applications menu (zero duplicate icon!) while updating its Exec/Icon
#    so any already-pinned Ubuntu Dock shortcut opens GlyphBook with the new icon seamlessly!
if [ -f /usr/share/applications/glyph.desktop ]; then
  cat > /usr/share/applications/glyph.desktop.glyphbook-new <<'OLDLNK'
[Desktop Entry]
Name=GlyphBook
Exec=/opt/GlyphBook/glyphbook %U
Terminal=false
Type=Application
Icon=glyphbook
StartupWMClass=glyphbook
Comment=Modern desktop workspace for text, Markdown, code, Excel, Draw & live sync
StartupNotify=false
NoDisplay=true
Actions=open-sticky-notes;
Categories=Utility;

[Desktop Action open-sticky-notes]
Name=Open Sticky Notes
Exec=/opt/GlyphBook/glyphbook --sticky-notes
Icon=glyphbook
OLDLNK
  chmod 644 /usr/share/applications/glyph.desktop.glyphbook-new 2>/dev/null || true
  mv -f /usr/share/applications/glyph.desktop.glyphbook-new /usr/share/applications/glyph.desktop 2>/dev/null || true
fi

# 3) Add native right-click "Open Sticky Notes" taskbar/dock action to glyphbook.desktop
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

# 4) Refresh desktop & icon caches quietly
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor 2>/dev/null || true
fi

# 5) Cleanly stop any stale invisible tray-only instance whose binary was just replaced on disk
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
