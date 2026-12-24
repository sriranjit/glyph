'use strict';

/**
 * Glyph Mobile — GitHub Releases Check for Updates + Native Android APK Installer bridge
 */

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const APP_VERSION = '1.3.0';
  const APP_PATCH = 0;
  const REPO_OWNER = 'sriranjit';
  const REPO_NAME = 'glyph';
  const DEFAULT_API_BASE = 'https://api.github.com';

  function parseSemver(v) {
    return String(v || '0')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  }

  function compareVersions(a, b) {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da !== db) return da > db ? 1 : -1;
    }
    return 0;
  }

  function formatBytes(n) {
    const b = Number(n) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  function parsePatchMetaFromBody(body) {
    const raw = String(body || '');
    const m = raw.match(/<!--\s*glyph-patch-meta:\s*(\{[\s\S]*?\})\s*-->/i);
    if (!m) return null;
    try {
      const parsed = JSON.parse(m[1]);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function stripPatchMetaFromBody(body) {
    return String(body || '')
      .replace(/<!--\s*glyph-patch-meta:\s*\{[\s\S]*?\}\s*-->/gi, '')
      .trim();
  }

  async function fetchManifestJson(manifestUrl) {
    if (!manifestUrl) return null;
    const plugin = getNativeUpdaterPlugin();
    // 1) Native Android bridge avoids WebView CORS blocks on github.com -> release-assets redirects
    if (plugin && typeof plugin.fetchText === 'function') {
      try {
        const res = await plugin.fetchText({ url: manifestUrl });
        if (res && typeof res.text === 'string' && res.text.trim()) {
          return JSON.parse(res.text);
        }
      } catch {}
    }
    // 2) Standard fetch fallback (works in Node/Electron or CORS-allowed origins)
    try {
      const mRes = await fetch(manifestUrl, { cache: 'no-store' });
      if (mRes.ok) {
        return await mRes.json();
      }
    } catch {}
    return null;
  }

  async function checkForUpdates(opts = {}) {
    const apiBase = String(opts.apiBase || global.__GLYPH_MOBILE_UPDATE_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
    const currentVersion = String(opts.currentVersion || APP_VERSION);
    const currentPatch = typeof opts.currentPatch === 'number' ? opts.currentPatch : APP_PATCH;
    const url = `${apiBase}/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=10`;
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) {
        return { ok: false, currentVersion, currentPatch, error: `GitHub returned HTTP ${res.status}` };
      }
      const listRaw = await res.json();
      const releases = Array.isArray(listRaw) ? listRaw.filter((r) => r && !r.draft && !r.prerelease) : [listRaw];
      const pickApkFromRelease = (relObj) => {
        const list = Array.isArray(relObj && relObj.assets) ? relObj.assets : [];
        const isDirect = (n) => /^(glyphbook|glyphbook-mobile)-[0-9].*\.apk$/i.test(n || '') && !/store/i.test(n || '');
        return (
          list.find((a) => isDirect(a.name)) ||
          list.find((a) => /glyphbook.*\.apk$/i.test(a.name || '') && !/store/i.test(a.name || '')) ||
          list.find((a) => /glyph-mobile.*\.apk$/i.test(a.name || '')) ||
          list.find((a) => /\.apk$/i.test(a.name || '') && !/store/i.test(a.name || '')) ||
          list.find((a) => /\.apk$/i.test(a.name || '')) ||
          null
        );
      };
      const parseTagVer = (relObj) => String((relObj && (relObj.tag_name || relObj.name)) || '').replace(/^mobile-v/i, '').replace(/^v/i, '').trim();
      const apkReleases = releases.filter((r) => pickApkFromRelease(r));
      apkReleases.sort((a, b) => compareVersions(parseTagVer(b), parseTagVer(a)));
      const rel = apkReleases[0] || releases[0] || {};
      const latestVersion = parseTagVer(rel);
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const apkAsset = pickApkFromRelease(rel);
      const storeBuild = await isStoreBuild();

      const cmp = latestVersion ? compareVersions(latestVersion, currentVersion) : 0;
      let hasUpdate = cmp > 0;
      let isPatch = false;
      let patchNumber = 0;
      let releaseNotes = stripPatchMetaFromBody(rel.body);

      // Same-version Patch Update detection (direct GitHub builds only; store builds update via store):
      // 1) Native Android fetch of patch-manifest.json (zero CORS) -> 2) browser fetch -> 3) embedded release body metadata (CORS-free via api.github.com)
      if (!storeBuild && cmp === 0 && apkAsset) {
        const manifestAsset = assets.find((a) => a && a.name === 'patch-manifest.json');
        let mJson = null;
        if (manifestAsset && manifestAsset.browser_download_url) {
          mJson = await fetchManifestJson(manifestAsset.browser_download_url);
        }
        if (!mJson) {
          mJson = parsePatchMetaFromBody(rel.body);
        }
        if (mJson) {
          const targetVer = String((mJson && mJson.version) || latestVersion).replace(/^v/i, '').trim();
          const remoteMobilePatch = Number(mJson && (mJson.mobilePatch !== undefined ? mJson.mobilePatch : mJson.patch)) || 0;
          if (targetVer === currentVersion && remoteMobilePatch > currentPatch) {
            hasUpdate = true;
            isPatch = true;
            patchNumber = remoteMobilePatch;
            if (mJson && mJson.notes) releaseNotes = String(mJson.notes).trim();
          }
        }
      }

      return {
        ok: true,
        currentVersion,
        currentPatch,
        latestVersion: latestVersion || currentVersion,
        hasUpdate,
        isStoreBuild: storeBuild,
        isPatch,
        patchNumber,
        releaseName: rel.name || `GlyphBook v${latestVersion}`,
        releaseNotes,
        releaseUrl: rel.html_url || `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
        apkAsset: apkAsset
          ? {
              name: apkAsset.name,
              size: apkAsset.size || 0,
              downloadUrl: apkAsset.browser_download_url
            }
          : null
      };
    } catch (err) {
      return {
        ok: false,
        currentVersion,
        currentPatch,
        error: (err && err.message) || 'Could not reach GitHub Releases — check internet connection.'
      };
    }
  }

  function getNativeUpdaterPlugin() {
    return (
      global.Capacitor &&
      global.Capacitor.Plugins &&
      global.Capacitor.Plugins.GlyphUpdater
    ) || null;
  }

  let cachedStoreBuild = null;
  async function isStoreBuild() {
    if (cachedStoreBuild !== null) return cachedStoreBuild;
    const plugin = getNativeUpdaterPlugin();
    if (plugin && typeof plugin.getDistributionInfo === 'function') {
      try {
        const info = await plugin.getDistributionInfo();
        cachedStoreBuild = Boolean(info && info.isStoreBuild);
        return cachedStoreBuild;
      } catch {}
    }
    cachedStoreBuild = false;
    return false;
  }

  async function downloadAndInstallApk(apkAsset, onProgress) {
    if (await isStoreBuild()) {
      return { ok: false, error: 'Updates for Store builds are managed by your App Store.' };
    }
    if (!apkAsset || !apkAsset.downloadUrl) {
      return { ok: false, error: 'No APK download URL available.' };
    }
    const plugin = getNativeUpdaterPlugin();
    if (plugin && typeof plugin.downloadAndInstall === 'function') {
      let listener = null;
      try {
        if (typeof plugin.addListener === 'function' && typeof onProgress === 'function') {
          listener = await plugin.addListener('downloadProgress', (ev) => {
            onProgress(ev && typeof ev.percent === 'number' ? ev.percent : 0, ev);
          });
        }
        const res = await plugin.downloadAndInstall({
          url: apkAsset.downloadUrl,
          fileName: apkAsset.name || 'Glyph-Mobile-update.apk'
        });
        if (listener && listener.remove) listener.remove();
        return { ok: true, native: true, ...(res || {}) };
      } catch (err) {
        if (listener && listener.remove) listener.remove();
        return { ok: false, error: (err && err.message) || 'Update install failed.' };
      }
    }
    // Browser / fallback mode: trigger browser download directly
    try {
      const a = document.createElement('a');
      a.href = apkAsset.downloadUrl;
      a.download = apkAsset.name || 'Glyph-Mobile.apk';
      a.target = '_blank';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return { ok: true, native: false, openedInBrowser: true };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not start APK download.' };
    }
  }

  GM.Updater = {
    APP_VERSION,
    APP_PATCH,
    isStoreBuild,
    compareVersions,
    formatBytes,
    checkForUpdates,
    downloadAndInstallApk
  };
})(window);
