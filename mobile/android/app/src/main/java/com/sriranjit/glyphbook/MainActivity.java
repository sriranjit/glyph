package com.sriranjit.glyphbook;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String PREFS_UI = "glyphbook_ui_prefs";
    private static final String KEY_THEME = "theme";

    public static void applySystemBarTheme(Activity act, boolean isLight) {
        if (act == null) return;
        try {
            act.getSharedPreferences(PREFS_UI, MODE_PRIVATE)
                .edit()
                .putString(KEY_THEME, isLight ? "light" : "dark")
                .apply();
        } catch (Exception ignored) {}

        int barColor = Color.parseColor(isLight ? "#FFFFFF" : "#171A23");
        Window window = act.getWindow();
        if (window == null) return;

        // Disable Android 10+ forced translucent gray contrast scrim behind status/nav bars
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        // Keep exact bar colors on Android 7-14 AND paint window/content backdrop on Android 15-16 edge-to-edge
        //noinspection deprecation
        window.setStatusBarColor(barColor);
        //noinspection deprecation
        window.setNavigationBarColor(barColor);

        View decor = window.getDecorView();
        if (decor != null) decor.setBackgroundColor(barColor);
        View contentView = act.findViewById(android.R.id.content);
        if (contentView != null) contentView.setBackgroundColor(barColor);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(isLight);
            controller.setAppearanceLightNavigationBars(isLight);
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GlyphUpdaterPlugin.class);
        registerPlugin(GlyphStickyOverlayPlugin.class);
        registerPlugin(GlyphSystemPlugin.class);
        super.onCreate(savedInstanceState);

        // Restore last saved Light/Dark system bar colors immediately so there is zero gray bar flash
        String savedTheme = getSharedPreferences(PREFS_UI, MODE_PRIVATE).getString(KEY_THEME, "dark");
        applySystemBarTheme(this, "light".equalsIgnoreCase(savedTheme));

        // Android 15/16 (API 35/36) edge-to-edge safe inset padding:
        // Keeps topbar & bottom nav clear of status/nav bars & IME keyboard while matching GlyphBook's theme color,
        // and collapses to 0 cleanly when Draw/PDF Full Screen hides systemBars().
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        handleQuickCaptureIntent(getIntent());

        // Request camera runtime permission cleanly only when needed on demand via WebView bridge
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.CAMERA);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleQuickCaptureIntent(intent);
    }

    private void handleQuickCaptureIntent(Intent intent) {
        if (intent != null && intent.getBooleanExtra(GlyphQuickCaptureTileService.EXTRA_QUICK_CAPTURE, false)) {
            intent.removeExtra(GlyphQuickCaptureTileService.EXTRA_QUICK_CAPTURE);
            GlyphSystemPlugin.triggerQuickCaptureFromNative();
        }
    }
}
