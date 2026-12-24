package com.sriranjit.glyphbook;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor Bridge Plugin for Glyph Mobile's Android Draw-Over-Other-Apps Floating Sticky Notes.
 */
@CapacitorPlugin(name = "GlyphStickyOverlay")
public class GlyphStickyOverlayPlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        StickyOverlayService.setListener(new StickyOverlayService.OverlayListener() {
            @Override
            public void onStickiesChanged(String stickiesJson) {
                JSObject data = new JSObject();
                data.put("stickies", stickiesJson);
                notifyListeners("stickiesUpdated", data);
            }

            @Override
            public void onStateChanged(boolean isRunning) {
                JSObject data = new JSObject();
                data.put("isRunning", isRunning);
                notifyListeners("overlayStateChanged", data);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        StickyOverlayService.setListener(null);
        super.handleOnDestroy();
    }

    private boolean hasOverlayPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(ctx);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject res = new JSObject();
        res.put("supported", true);
        res.put("hasPermission", hasOverlayPermission(ctx));
        res.put("isRunning", StickyOverlayService.isRunning());
        call.resolve(res);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        Context ctx = getContext();
        if (hasOverlayPermission(ctx)) {
            JSObject res = new JSObject();
            res.put("granted", true);
            call.resolve(res);
            return;
        }
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + ctx.getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject res = new JSObject();
            res.put("granted", false);
            res.put("openedSettings", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not open overlay permission settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void startOverlay(PluginCall call) {
        Context ctx = getContext();
        if (!hasOverlayPermission(ctx)) {
            call.reject("Overlay permission not granted. Allow 'Display over other apps' for Glyph first.");
            return;
        }
        String stickiesJson = call.getString("stickies", "[]");
        String theme = call.getString("theme", "dark");
        StickyOverlayService.saveStickiesFromApp(ctx, stickiesJson, theme);

        Intent svc = new Intent(ctx, StickyOverlayService.class);
        svc.setAction(StickyOverlayService.ACTION_START);
        try {
            ContextCompat.startForegroundService(ctx, svc);
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("isRunning", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not start floating sticky notes: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopOverlay(PluginCall call) {
        Context ctx = getContext();
        Intent svc = new Intent(ctx, StickyOverlayService.class);
        svc.setAction(StickyOverlayService.ACTION_STOP);
        try {
            ctx.stopService(svc);
        } catch (Exception ignored) {
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("isRunning", false);
        call.resolve(res);
    }

    @PluginMethod
    public void syncStickies(PluginCall call) {
        Context ctx = getContext();
        String stickiesJson = call.getString("stickies", "[]");
        String theme = call.getString("theme", "dark");
        StickyOverlayService.saveStickiesFromApp(ctx, stickiesJson, theme);
        if (StickyOverlayService.isRunning()) {
            Intent svc = new Intent(ctx, StickyOverlayService.class);
            svc.setAction(StickyOverlayService.ACTION_SYNC);
            try {
                ctx.startService(svc);
            } catch (Exception ignored) {
            }
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void pullOverlayStickies(PluginCall call) {
        Context ctx = getContext();
        String updated = StickyOverlayService.consumeOverlayStickies(ctx);
        JSObject res = new JSObject();
        res.put("dirty", updated != null);
        if (updated != null) {
            res.put("stickies", updated);
        }
        call.resolve(res);
    }
}
