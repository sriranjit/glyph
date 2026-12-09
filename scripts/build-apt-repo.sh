#!/usr/bin/env bash
set -euo pipefail

# Build a static Debian/Ubuntu APT repository (ready for GitHub Pages!)
# Usage: bash scripts/build-apt-repo.sh [DEB_DIR] [OUT_DIR] [SITE_URL] [REPO_SLUG]

DEB_DIR="${1:-dist}"
OUT_DIR="${2:-apt-repo}"
SITE_URL="${3:-https://<owner>.github.io/glyph}"
REPO_SLUG="${4:-<owner>/glyph}"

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

pushd "$OUT_DIR" >/dev/null

# Generate Packages & Packages.gz
if command -v dpkg-scanpackages >/dev/null 2>&1; then
  dpkg-scanpackages --multiversion pool > Packages
else
  # Pure-Python fallback when dpkg-dev is not installed
  python3 - <<'PY'
import glob, hashlib, os, subprocess

entries = []
for path in sorted(glob.glob('pool/*.deb')):
    ctrl = subprocess.check_output(['dpkg-deb', '-f', path], text=True).strip()
    data = open(path, 'rb').read()
    size = len(data)
    md5 = hashlib.md5(data).hexdigest()
    sha1 = hashlib.sha1(data).hexdigest()
    sha256 = hashlib.sha256(data).hexdigest()
    entry = (
        f"{ctrl}\n"
        f"Filename: {path}\n"
        f"Size: {size}\n"
        f"MD5sum: {md5}\n"
        f"SHA1: {sha1}\n"
        f"SHA256: {sha256}\n"
    )
    entries.append(entry)

with open('Packages', 'w', encoding='utf-8') as f:
    f.write('\n'.join(entries) + '\n')
PY
fi

gzip -9c Packages > Packages.gz

# Generate APT Release file with checksums
python3 - <<'PY'
import hashlib, os
from datetime import datetime, timezone

files = ['Packages', 'Packages.gz']
date_str = datetime.now(timezone.utc).strftime('%a, %d %b %Y %H:%M:%S UTC')
lines = [
    'Origin: Glyph',
    'Label: Glyph',
    'Suite: stable',
    'Codename: stable',
    f'Date: {date_str}',
    'Architectures: amd64',
    'Components: main',
    'Description: Glyph Desktop Text Editor APT Repository',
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

# Optional GPG signing (if GPG_KEY_ID is set in CI/environment)
SIGNED_INSTALL=""
if [ -n "${GPG_KEY_ID:-}" ] && command -v gpg >/dev/null 2>&1; then
  GPG_ARGS=(--batch --yes --pinentry-mode loopback)
  if [ -n "${GPG_PASSPHRASE:-}" ]; then
    GPG_ARGS+=(--passphrase "$GPG_PASSPHRASE")
  fi
  gpg "${GPG_ARGS[@]}" -abs -u "$GPG_KEY_ID" -o Release.gpg Release
  gpg "${GPG_ARGS[@]}" --clearsign -u "$GPG_KEY_ID" -o InRelease Release
  gpg --armor --export "$GPG_KEY_ID" > glyph.gpg
  SIGNED_INSTALL="curl -fsSL ${SITE_URL}/glyph.gpg | sudo gpg --dearmor -o /usr/share/keyrings/glyph-archive-keyring.gpg
echo \"deb [arch=amd64 signed-by=/usr/share/keyrings/glyph-archive-keyring.gpg] ${SITE_URL} ./\" | sudo tee /etc/apt/sources.list.d/glyph.list
sudo apt update && sudo apt install glyph"
else
  SIGNED_INSTALL="echo \"deb [arch=amd64 trusted=yes] ${SITE_URL} ./\" | sudo tee /etc/apt/sources.list.d/glyph.list
sudo apt update && sudo apt install glyph"
fi

LATEST_DEB="$(basename "${DEBS[0]}")"

cat > index.html <<HTML
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Glyph — Downloads & APT Repository</title>
  <style>
    body{margin:0;padding:48px 20px;background:#0d0f14;color:#e6eaf4;font:15px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif}
    main{max-width:740px;margin:0 auto}
    h1{font-size:2rem;margin:0 0 8px;letter-spacing:-0.02em}
    p{color:#a6b0c7}
    .card{background:#171b26;border:1px solid #252b3b;border-radius:14px;padding:20px 22px;margin:18px 0}
    pre{background:#0c0e14;border:1px solid #252b3b;border-radius:10px;padding:14px;overflow-x:auto;font:13px/1.6 'JetBrains Mono',Consolas,monospace;color:#c7d2fe}
    a.btn{display:inline-block;padding:10px 18px;border-radius:9px;background:linear-gradient(135deg,#4f8cff,#7c5cff);color:#fff;text-decoration:none;font-weight:600;margin-right:10px}
    a.btn.sec{background:#1f2433;border:1px solid #343c52}
  </style>
</head>
<body>
  <main>
    <h1>Glyph Text Editor</h1>
    <p>Modern desktop text, Markdown, Rich Text, Tracker &amp; code editor — with automatic Ubuntu/Debian APT updates and GitHub Releases.</p>
    <div class="card">
      <h2>Direct Downloads</h2>
      <p>
        <a class="btn" href="pool/${LATEST_DEB}">Download Debian / Ubuntu (.deb)</a>
        <a class="btn sec" href="https://github.com/${REPO_SLUG}/releases/latest">All Releases (.deb, .AppImage, .exe) ↗</a>
      </p>
    </div>
    <div class="card">
      <h2>Install &amp; Auto-Update via APT (Ubuntu / Debian)</h2>
      <p>Run once in Terminal — then <code>sudo apt update &amp;&amp; sudo apt upgrade</code> keeps Glyph updated automatically:</p>
      <pre>${SIGNED_INSTALL}</pre>
    </div>
  </main>
</body>
</html>
HTML

touch .nojekyll
popd >/dev/null
echo "APT repository built cleanly in $OUT_DIR/"
