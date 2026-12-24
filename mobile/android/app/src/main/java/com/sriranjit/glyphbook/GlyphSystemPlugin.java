package com.sriranjit.glyphbook;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.view.View;
import android.view.Window;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GlyphSystem")
public class GlyphSystemPlugin extends Plugin {

    public static void notifyInsetsChanged(float topDp, float bottomDp, float leftDp, float rightDp) {
        if (liveInstance != null) {
            try {
                JSObject payload = new JSObject();
                payload.put("top", Math.round(topDp * 10f) / 10f);
                payload.put("bottom", Math.round(bottomDp * 10f) / 10f);
                payload.put("left", Math.round(leftDp * 10f) / 10f);
                payload.put("right", Math.round(rightDp * 10f) / 10f);
                liveInstance.notifyListeners("systemInsetsChanged", payload);
            } catch (Exception ignored) {}
        }
    }

    @PluginMethod
    public void getSystemInsets(PluginCall call) {
        float top = MainActivity.lastSafeTopDp;
        float bottom = MainActivity.lastSafeBottomDp;
        float left = MainActivity.lastSafeLeftDp;
        float right = MainActivity.lastSafeRightDp;
        Activity act = getActivity();
        if (act != null && top == 0f && bottom == 0f) {
            try {
                WindowInsetsCompat root = androidx.core.view.ViewCompat.getRootWindowInsets(act.getWindow().getDecorView());
                if (root != null) {
                    androidx.core.graphics.Insets sb = root.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    float density = Math.max(1f, act.getResources().getDisplayMetrics().density);
                    top = sb.top / density;
                    bottom = sb.bottom / density;
                    left = sb.left / density;
                    right = sb.right / density;
                }
            } catch (Exception ignored) {}
        }
        JSObject res = new JSObject();
        res.put("top", Math.round(top * 10f) / 10f);
        res.put("bottom", Math.round(bottom * 10f) / 10f);
        res.put("left", Math.round(left * 10f) / 10f);
        res.put("right", Math.round(right * 10f) / 10f);
        call.resolve(res);
    }

    @PluginMethod
    public void setSystemBarsTheme(PluginCall call) {
        String theme = call.getString("theme", "dark");
        boolean isLight = "light".equalsIgnoreCase(theme);
        Activity act = getActivity();
        if (act == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        act.runOnUiThread(() -> {
            try {
                MainActivity.applySystemBarTheme(act, isLight);
                call.resolve(new JSObject().put("ok", true).put("theme", isLight ? "light" : "dark"));
            } catch (Exception e) {
                call.resolve(new JSObject().put("ok", false).put("error", e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void setFullScreen(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        Activity act = getActivity();
        if (act == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        act.runOnUiThread(() -> {
            try {
                Window window = act.getWindow();
                View decor = window.getDecorView();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
                if (controller != null) {
                    if (enabled) {
                        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        controller.hide(WindowInsetsCompat.Type.systemBars());
                    } else {
                        controller.show(WindowInsetsCompat.Type.systemBars());
                    }
                }
                call.resolve(new JSObject().put("ok", true).put("enabled", enabled));
            } catch (Exception e) {
                call.resolve(new JSObject().put("ok", false).put("error", e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Activity act = getActivity();
        if (act == null) {
            call.resolve(new JSObject().put("granted", false));
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(act, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(act, new String[]{Manifest.permission.POST_NOTIFICATIONS}, 4201);
                call.resolve(new JSObject().put("requested", true));
                return;
            }
        }
        call.resolve(new JSObject().put("granted", true));
    }

    private static int resolveNotifId(PluginCall call) {
        Object raw = call.getData() != null ? call.getData().opt("id") : null;
        if (raw == null) return 0;
        String s = String.valueOf(raw).trim();
        if (s.isEmpty() || "null".equalsIgnoreCase(s)) return 0;
        int h = s.hashCode() & 0x7fffffff;
        return h == 0 ? 1001 : h;
    }

    @PluginMethod
    public void scheduleNotification(PluginCall call) {
        Context ctx = getContext();
        String title = call.getString("title", "GlyphBook Reminder");
        String body = call.getString("body", "");
        Long triggerAt = call.getLong("triggerAtMs");
        if (ctx == null || triggerAt == null || triggerAt <= System.currentTimeMillis() - 60000L) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        int notifId = resolveNotifId(call);
        if (notifId == 0) notifId = (int) (System.currentTimeMillis() & 0x7fffffff);
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) {
                call.resolve(new JSObject().put("ok", false));
                return;
            }
            long fireAt = Math.max(System.currentTimeMillis() + 1500L, triggerAt);
            Intent intent = new Intent(ctx, GlyphAlarmReceiver.class);
            intent.putExtra("notifId", notifId);
            intent.putExtra("title", title);
            intent.putExtra("body", body);
            intent.putExtra("triggerAtMs", fireAt);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, notifId, intent, flags);
            // Cancel any previous alarm for this exact event ID before scheduling to guarantee zero duplicates
            am.cancel(pi);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, fireAt, pi);
            }
            call.resolve(new JSObject().put("ok", true).put("notifId", notifId));
        } catch (Exception e) {
            call.resolve(new JSObject().put("ok", false).put("error", e.getMessage()));
        }
    }

    private static volatile boolean pendingQuickCapture = false;
    private static GlyphSystemPlugin liveInstance = null;

    @Override
    public void load() {
        super.load();
        liveInstance = this;
    }

    public static void triggerQuickCaptureFromNative() {
        pendingQuickCapture = true;
        if (liveInstance != null) {
            try {
                liveInstance.notifyListeners("quickCaptureRequested", new JSObject().put("source", "qs_tile"));
            } catch (Exception ignored) {}
        }
    }

    @PluginMethod
    public void consumeQuickCapture(PluginCall call) {
        boolean pending = pendingQuickCapture;
        pendingQuickCapture = false;
        call.resolve(new JSObject().put("pending", pending));
    }

    @PluginMethod
    public void showInstantNotification(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        String title = call.getString("title", "GlyphBook");
        String body = call.getString("body", "");
        int notifId = (call.getString("id", String.valueOf(System.currentTimeMillis())).hashCode()) & 0x7fffffff;
        try {
            Intent intent = new Intent(ctx, GlyphAlarmReceiver.class);
            intent.putExtra("notifId", notifId);
            intent.putExtra("title", title);
            intent.putExtra("body", body);
            ctx.sendBroadcast(intent);
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) {
            call.resolve(new JSObject().put("ok", false).put("error", e.getMessage()));
        }
    }

    @PluginMethod
    public void cancelNotification(PluginCall call) {
        Context ctx = getContext();
        int notifId = resolveNotifId(call);
        if (ctx == null || notifId == 0) {
            call.resolve(new JSObject().put("ok", false));
            return;
        }
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            Intent intent = new Intent(ctx, GlyphAlarmReceiver.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, notifId, intent, flags);
            if (am != null) am.cancel(pi);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(notifId);
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) {
            call.resolve(new JSObject().put("ok", false));
        }
    }
}
