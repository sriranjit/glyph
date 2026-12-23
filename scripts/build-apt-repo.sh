#!/usr/bin/env bash
set -euo pipefail

# Build a GPG-signed static Debian/Ubuntu APT repository (GitHub Pages ready!)
# Usage: bash scripts/build-apt-repo.sh [DEB_DIR] [OUT_DIR] [SITE_URL] [REPO_SLUG]

DEB_DIR="${1:-dist}"
OUT_DIR="${2:-apt-repo}"
SITE_URL="${3:-https://sriranjit.github.io/glyph}"
REPO_SLUG="${4:-sriranjit/glyph}"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/pool"

shopt -s nullglob
DEBS=("$DEB_DIR"/*.deb)
shopt -u nullglob

if [ ${#DEBS[@]} -eq 0 ]; then
  echo "Error: No .deb files found in $DEB_DIR" >&2
  exit 1
fi

for deb in "${DEBS[@]}"; do
  cp "$deb" "$OUT_DIR/pool/"
done

# Auto-create transitional `glyph` & `glyphdesk` -> `glyphbook` meta-packages so existing APT users
# upgrade seamlessly to `glyphbook` via `sudo apt upgrade`!
PRIMARY_DEB=""
for deb in "$OUT_DIR"/pool/glyphbook_*.deb; do
  [ -e "$deb" ] && PRIMARY_DEB="$deb" && break
done

if [ -n "$PRIMARY_DEB" ] && command -v dpkg-deb >/dev/null 2>&1; then
  PKG_VER="$(dpkg-deb -f "$PRIMARY_DEB" Version)"
  if [ -n "$PKG_VER" ]; then
    for legacy_pkg in glyph glyphdesk; do
      if [ ! -e "$OUT_DIR/pool/${legacy_pkg}_${PKG_VER}_all.deb" ]; then
        TRANS_DIR="$(mktemp -d)"
        mkdir -p "$TRANS_DIR/DEBIAN"
        chmod 755 "$TRANS_DIR" "$TRANS_DIR/DEBIAN"
        cat > "$TRANS_DIR/DEBIAN/control" <<CTRL
Package: ${legacy_pkg}
Version: ${PKG_VER}
Architecture: all
Maintainer: Sri Ranjit M <sriranjitmohan26@gmail.com>
Section: oldlibs
Priority: optional
Depends: glyphbook (>= ${PKG_VER})
Description: Transitional package for GlyphBook
 ${legacy_pkg} has evolved into GlyphBook. This transitional package ensures
 existing APT users upgrade smoothly to GlyphBook.
CTRL
        chmod 644 "$TRANS_DIR/DEBIAN/control"
        dpkg-deb --root-owner-group --build "$TRANS_DIR" "$OUT_DIR/pool/${legacy_pkg}_${PKG_VER}_all.deb" >/dev/null
        rm -rf "$TRANS_DIR"
      fi
    done
  fi
fi

pushd "$OUT_DIR" >/dev/null

# Generate Packages & Packages.gz
if command -v dpkg-scanpackages >/dev/null 2>&1; then
  dpkg-scanpackages --multiversion pool > Packages
else
  python3 - <<'PY'
import glob, hashlib, subprocess

entries = []
for path in sorted(glob.glob('pool/*.deb')):
    ctrl = subprocess.check_output(['dpkg-deb', '-f', path], text=True).strip()
    data = open(path, 'rb').read()
    entry = (
        f"{ctrl}\n"
        f"Filename: {path}\n"
        f"Size: {len(data)}\n"
        f"MD5sum: {hashlib.md5(data).hexdigest()}\n"
        f"SHA1: {hashlib.sha1(data).hexdigest()}\n"
        f"SHA256: {hashlib.sha256(data).hexdigest()}\n"
    )
    entries.append(entry)

with open('Packages', 'w', encoding='utf-8') as f:
    f.write('\n'.join(entries) + '\n')
PY
fi

gzip -9c Packages > Packages.gz

# Generate APT Release file with checksums
python3 - <<'PY'
import hashlib
from datetime import datetime, timezone

files = ['Packages', 'Packages.gz']
date_str = datetime.now(timezone.utc).strftime('%a, %d %b %Y %H:%M:%S UTC')
lines = [
    'Origin: GlyphBook',
    'Label: GlyphBook',
    'Suite: stable',
    'Codename: stable',
    f'Date: {date_str}',
    'Architectures: amd64 all',
    'Components: main',
    'Description: GlyphBook Desktop Workspace APT Repository',
]

for label, algo in [('MD5Sum', 'md5'), ('SHA1', 'sha1'), ('SHA256', 'sha256')]:
    lines.append(f'{label}:')
    for fn in files:
        data = open(fn, 'rb').read()
        digest = getattr(hashlib, algo)(data).hexdigest()
        lines.append(f' {digest} {len(data):>10} {fn}')

with open('Release', 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')
PY

# GPG signing (production-grade signed-by keyring when GPG_KEY_ID is configured)
IS_SIGNED="false"
if [ -n "${GPG_KEY_ID:-}" ] && command -v gpg >/dev/null 2>&1; then
  GPG_ARGS=(--batch --yes --pinentry-mode loopback)
  if [ -n "${GPG_PASSPHRASE:-}" ]; then
    GPG_ARGS+=(--passphrase "$GPG_PASSPHRASE")
  fi
  gpg "${GPG_ARGS[@]}" -abs -u "$GPG_KEY_ID" -o Release.gpg Release
  gpg "${GPG_ARGS[@]}" --clearsign -u "$GPG_KEY_ID" -o InRelease Release
  gpg --armor --export "$GPG_KEY_ID" > glyphbook.gpg
  cp glyphbook.gpg glyph.gpg
  cp glyphbook.gpg glyphdesk.gpg
  IS_SIGNED="true"
  SIGNED_INSTALL="curl -fsSL ${SITE_URL}/glyphbook.gpg | sudo gpg --dearmor -o /usr/share/keyrings/glyphbook-archive-keyring.gpg
echo \"deb [arch=amd64 signed-by=/usr/share/keyrings/glyphbook-archive-keyring.gpg] ${SITE_URL} ./\" | sudo tee /etc/apt/sources.list.d/glyphbook.list
sudo apt update --allow-releaseinfo-change && sudo apt install -y glyphbook"
else
  SIGNED_INSTALL="echo \"deb [arch=amd64 trusted=yes] ${SITE_URL} ./\" | sudo tee /etc/apt/sources.list.d/glyphbook.list
sudo apt update --allow-releaseinfo-change && sudo apt install -y glyphbook"
fi

# Generate 1-line Ubuntu/Debian installer script: curl -fsSL <SITE_URL>/install.sh | sudo bash
cat > install.sh <<INST
#!/usr/bin/env bash
set -euo pipefail

SITE_URL="${SITE_URL}"
KEYRING="/usr/share/keyrings/glyphbook-archive-keyring.gpg"
LIST_FILE="/etc/apt/sources.list.d/glyphbook.list"

if [ "\$(id -u)" -ne 0 ]; then
  echo "Please run with sudo: curl -fsSL \${SITE_URL}/install.sh | sudo bash" >&2
  exit 1
fi

echo "==> Setting up GlyphBook APT repository..."
mkdir -p /usr/share/keyrings /etc/apt/sources.list.d
rm -f /etc/apt/sources.list.d/glyph.list /etc/apt/sources.list.d/glyphdesk.list

if ! command -v curl >/dev/null 2>&1 || ! command -v gpg >/dev/null 2>&1; then
  apt-get update -qq --allow-releaseinfo-change || apt-get update -qq || true
  apt-get install -y -qq curl ca-certificates gnupg >/dev/null 2>&1 || true
fi

if [ "${IS_SIGNED}" = "true" ] && curl -fsSL "\${SITE_URL}/glyphbook.gpg" | gpg --dearmor --yes -o "\$KEYRING"; then
  chmod 644 "\$KEYRING"
  echo "deb [arch=amd64 signed-by=\${KEYRING}] \${SITE_URL} ./" > "\$LIST_FILE"
  echo "==> GPG signing key installed (\${KEYRING})"
else
  echo "deb [arch=amd64 trusted=yes] \${SITE_URL} ./" > "\$LIST_FILE"
fi

echo "==> Installing GlyphBook..."
apt-get update --allow-releaseinfo-change

# Seamlessly replace legacy 'glyph' or 'glyphdesk' packages if present (no duplicate apps or leftover 200MB folder!)
LEGACY_PKGS=""
for old_pkg in glyph glyphdesk; do
  if dpkg-query -W -f='\${Status}' "\$old_pkg" 2>/dev/null | grep -qE "install ok|deinstall ok"; then
    LEGACY_PKGS="\$LEGACY_PKGS \$old_pkg"
  fi
done
if [ -n "\$LEGACY_PKGS" ]; then
  echo "==> Upgrading legacy package(s):\$LEGACY_PKGS -> glyphbook (your notes & settings are preserved automatically)..."
  apt-get purge -y \$LEGACY_PKGS >/dev/null 2>&1 || dpkg --purge \$LEGACY_PKGS >/dev/null 2>&1 || true
fi

apt-get install -y glyphbook

# If user had legacy glyph.desktop pinned in Ubuntu GNOME Dock, swap it cleanly to glyphbook.desktop
if [ -n "\${SUDO_USER:-}" ] && command -v gsettings >/dev/null 2>&1; then
  USER_UID="\$(id -u "\$SUDO_USER" 2>/dev/null || true)"
  if [ -n "\$USER_UID" ] && [ -S "/run/user/\$USER_UID/bus" ]; then
    FAVS="\$(sudo -u "\$SUDO_USER" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/\$USER_UID/bus" gsettings get org.gnome.shell favorite-apps 2>/dev/null || true)"
    case "\$FAVS" in
      *"'glyph.desktop'"*|*"'glyphdesk.desktop'"*)
        NEW_FAVS="\$(python3 -c 'import ast, sys
arr = ast.literal_eval(sys.argv[1])
out = []
for x in arr:
    y = "glyphbook.desktop" if x in ("glyph.desktop", "glyphdesk.desktop") else x
    if y not in out:
        out.append(y)
print(repr(out))' "\$FAVS" 2>/dev/null || true)"
        if [ -n "\$NEW_FAVS" ]; then
          sudo -u "\$SUDO_USER" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/\$USER_UID/bus" gsettings set org.gnome.shell favorite-apps "\$NEW_FAVS" 2>/dev/null || true
        fi
        ;;
    esac
  fi
fi

echo ""
echo "GlyphBook is installed! Launch with 'glyphbook' (or 'glyph') or from your Applications menu."
echo "Future updates arrive automatically via: sudo apt update && sudo apt upgrade"
INST
chmod +x install.sh

if [ -n "$PRIMARY_DEB" ]; then
  LATEST_DEB="$(basename "$PRIMARY_DEB")"
else
  LATEST_DEB="$(basename "${DEBS[0]}")"
fi

cat > index.html <<HTML
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>GlyphBook — Downloads, Snap, APT &amp; WinGet</title>
  <style>
    :root{color-scheme:dark}
    body{margin:0;padding:48px 20px;background:#0d0f14;color:#e6eaf4;font:15px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif}
    main{max-width:780px;margin:0 auto}
    h1{font-size:2.1rem;margin:0 0 8px;letter-spacing:-0.025em}
    h2{font-size:1.12rem;margin:0 0 10px;color:#f1f5f9}
    p{color:#a6b0c7;margin:0 0 12px}
    .badge{display:inline-block;padding:3px 10px;border-radius:999px;background:rgba(139,123,255,0.18);color:#c4b5fd;font-size:12px;font-weight:600;margin-bottom:10px}
    .card{background:#151923;border:1px solid #252b3b;border-radius:14px;padding:20px 22px;margin:16px 0}
    pre{background:#0b0d13;border:1px solid #252b3b;border-radius:10px;padding:13px 14px;overflow-x:auto;margin:8px 0 0;font:13px/1.6 'JetBrains Mono',Consolas,monospace;color:#c7d2fe}
    code{font-family:'JetBrains Mono',Consolas,monospace;font-size:0.92em;color:#e2e8f0}
    .btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
    a.btn{display:inline-block;padding:10px 18px;border-radius:9px;background:linear-gradient(135deg,#6c5ce7,#8b7bff);color:#fff;text-decoration:none;font-weight:600}
    a.btn.sec{background:#1f2433;border:1px solid #343c52}
    .foot{margin-top:26px;font-size:13px;color:#64748b}
  </style>
</head>
<body>
  <main>
    <span class="badge">Cross-Platform Workspace · Ubuntu · Windows · Android</span>
    <h1>GlyphBook</h1>
    <p>Fast, crash-proof workspace for Plain Text, Rich Text, Markdown, Code, Excel, Draw &amp; Charts, EML/DAT Email View, Encrypted Vault Files, Sticky Notes &amp; Encrypted Live Sync.</p>

    <div class="card">
      <h2>Ubuntu / Linux — Snap Store (Recommended)</h2>
      <p>One command, automatic background updates, zero repository setup:</p>
      <pre>sudo snap install glyphbook</pre>
    </div>

    <div class="card">
      <h2>Ubuntu / Debian — Signed APT Repository (1-Line Install)</h2>
      <p>Installs the GPG-signed APT keyring and enables automatic <code>sudo apt update &amp;&amp; sudo apt upgrade</code>:</p>
      <pre>curl -fsSL ${SITE_URL}/install.sh | sudo bash</pre>
      <p style="margin-top:12px;font-size:13px">Or set up APT manually:</p>
      <pre>${SIGNED_INSTALL}</pre>
    </div>

    <div class="card">
      <h2>Windows 10 / 11 — WinGet or PowerShell</h2>
      <p>Install &amp; update directly from Windows Terminal:</p>
      <pre>winget install SriRanjit.GlyphBook</pre>
      <p style="margin-top:10px;font-size:13px">Or install via PowerShell (adds <code>glyphbook</code> &amp; <code>glyphbook-update</code> CLI commands):</p>
      <pre>irm https://raw.githubusercontent.com/${REPO_SLUG}/main/scripts/install-windows.ps1 | iex</pre>
    </div>

    <div class="card">
      <h2>Direct Downloads</h2>
      <div class="btns">
        <a class="btn" href="pool/${LATEST_DEB}">Download Debian / Ubuntu (.deb)</a>
        <a class="btn sec" href="https://github.com/${REPO_SLUG}/releases/latest">All Releases (.deb, .snap, .AppImage, .exe, .apk) ↗</a>
      </div>
    </div>

    <div class="foot">Created by Sri Ranjit M © 2026 · <a href="https://github.com/${REPO_SLUG}" style="color:#c4b5fd">GitHub</a></div>
  </main>
</body>
</html>
HTML

touch .nojekyll
popd >/dev/null
echo "APT repository built cleanly in $OUT_DIR/ (signed=${IS_SIGNED})"
