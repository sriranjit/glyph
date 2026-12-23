'use strict';

/**
 * Glyph Mobile — GitHub Releases Check for Updates + Native Android APK Installer bridge
 */

(function (global) {
  const GM = (global.GlyphMobile = global.GlyphMobile || {});

  const APP_VERSION = '1.0.10';
  const APP_PATCH = 1;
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

  async function checkForUpdates(opts = {}) {
    const apiBase = String(opts.apiBase || global.__GLYPH_MOBILE_UPDATE_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
    const currentVersion = String(opts.currentVersion || APP_VERSION);
    const currentPatch = typeof opts.currentPatch === 'number' ? opts.currentPatch : APP_PATCH;
    const url = `${apiBase}/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) {
        return { ok: false, currentVersion, currentPatch, error: `GitHub returned HTTP ${res.status}` };
      }
      const rel = await res.json();
      const latestVersion = String(rel.tag_name || rel.name || '').replace(/^v/i, '').trim();
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const apkAsset =
        assets.find((a) => /glyph-mobile.*\.apk$/i.test(a.name || '')) ||
        assets.find((a) => /\.apk$/i.test(a.name || '')) ||
        null;

      const cmp = latestVersion ? compareVersions(latestVersion, currentVersion) : 0;
      let hasUpdate = cmp > 0;
      let isPatch = false;
      let patchNumber = 0;
      let releaseNotes = String(rel.body || '').trim();

      // Same-version Patch Update detection via patch-manifest.json
      if (cmp === 0 && apkAsset) {
        const manifestAsset = assets.find((a) => a && a.name === 'patch-manifest.json');
        if (manifestAsset && manifestAsset.browser_download_url) {
          try {
            const mRes = await fetch(manifestAsset.browser_download_url);
            if (mRes.ok) {
              const mJson = await mRes.json();
              const targetVer = String((mJson && mJson.version) || latestVersion).replace(/^v/i, '').trim();
              const remoteMobilePatch = Number(mJson && (mJson.mobilePatch !== undefined ? mJson.mobilePatch : mJson.patch)) || 0;
              if (targetVer === currentVersion && remoteMobilePatch > currentPatch) {
                hasUpdate = true;
                isPatch = true;
                patchNumber = remoteMobilePatch;
                if (mJson && mJson.notes) releaseNotes = String(mJson.notes).trim();
              }
            }
          } catch {}
        }
      }

      return {
        ok: true,
        currentVersion,
        currentPatch,
        latestVersion: latestVersion || currentVersion,
        hasUpdate,
        isPatch,
        patchNumber,
        releaseName: rel.name || `Glyph v${latestVersion}`,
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

  async function downloadAndInstallApk(apkAsset, onProgress) {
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
    compareVersions,
    formatBytes,
    checkForUpdates,
    downloadAndInstallApk
  };
})(window);
