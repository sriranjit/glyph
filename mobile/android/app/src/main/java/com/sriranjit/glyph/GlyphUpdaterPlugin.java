package com.sriranjit.glyph;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Native Android APK Self-Updater Plugin for Glyph Mobile.
 * Downloads signed release APKs from GitHub Releases into cache/updates/ with live progress events,
 * then hands off to Android's native Package Installer via FileProvider.
 */
@CapacitorPlugin(name = "GlyphUpdater")
public class GlyphUpdaterPlugin extends Plugin {

    private static boolean isAllowedDownloadUrl(String url) {
        if (url == null) return false;
        String lower = url.trim().toLowerCase();
        return lower.startsWith("https://github.com/sriranjit/glyph/")
            || lower.startsWith("https://objects.githubusercontent.com/")
            || lower.startsWith("https://release-assets.githubusercontent.com/")
            || lower.startsWith("https://github-releases.githubusercontent.com/");
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url", "");
        String rawName = call.getString("fileName", "Glyph-Mobile-update.apk");
        if (!isAllowedDownloadUrl(downloadUrl)) {
            call.reject("Untrusted update download URL.");
            return;
        }
        String safeName = rawName.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safeName.toLowerCase().endsWith(".apk")) {
            safeName = safeName + ".apk";
        }

        final String finalFileName = safeName;
        final Context ctx = getContext();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            permIntent.setData(Uri.parse("package:" + ctx.getPackageName()));
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);
            call.reject("Please allow 'Install unknown apps' for Glyph, then tap Download & Install again.");
            return;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(ctx.getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    call.reject("Could not create update cache folder.");
                    return;
                }
                File outFile = new File(dir, finalFileName);
                File tmpFile = new File(dir, finalFileName + ".part");

                String currentUrl = downloadUrl;
                int redirects = 0;
                while (redirects < 6) {
                    URL u = new URL(currentUrl);
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "Glyph-Mobile-Updater/1.0");
                    int code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) {
                            call.reject("Redirect missing Location header.");
                            return;
                        }
                        currentUrl = loc;
                        redirects++;
                        continue;
                    }
                    if (code < 200 || code >= 300) {
                        call.reject("Download failed with HTTP " + code);
                        return;
                    }
                    break;
                }

                long total = conn.getContentLengthLong();
                long downloaded = 0;
                int lastPct = -1;

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        downloaded += read;
                        if (total > 0) {
                            int pct = (int) Math.min(100, (downloaded * 100L) / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                JSObject ev = new JSObject();
                                ev.put("percent", pct);
                                ev.put("downloaded", downloaded);
                                ev.put("total", total);
                                notifyListeners("downloadProgress", ev);
                            }
                        }
                    }
                    out.flush();
                }

                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                if (!tmpFile.renameTo(outFile)) {
                    call.reject("Could not finalize downloaded APK file.");
                    return;
                }

                JSObject doneEv = new JSObject();
                doneEv.put("percent", 100);
                doneEv.put("downloaded", downloaded);
                doneEv.put("total", total > 0 ? total : downloaded);
                notifyListeners("downloadProgress", doneEv);

                Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(installIntent);

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("fileName", finalFileName);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Update download failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }
}
