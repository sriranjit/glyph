package com.sriranjit.glyphbook;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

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

    public static volatile float lastSafeTopDp = 0f;
    public static volatile float lastSafeBottomDp = 0f;
    public static volatile float lastSafeLeftDp = 0f;
    public static volatile float lastSafeRightDp = 0f;

    public static void applySystemBarTheme(Activity act, boolean isLight) {
        if (act == null) return;
        try {
            act.getSharedPreferences(PREFS_UI, MODE_PRIVATE)
                .edit()
                .putString(KEY_THEME, isLight ? "light" : "dark")
                .apply();
        } catch (Exception ignored) {}

        Window window = act.getWindow();
        if (window == null) return;

        // True edge-to-edge: WebView draws GlyphBook's exact header & bottom-nav behind transparent bars
        WindowCompat.setDecorFitsSystemWindows(window, false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        // Disable Android 10+ forced gray scrim on both status & navigation bars
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }

        // Transparent system bars so WebView's #171a23 (Dark) / #ffffff (Light) shows through cleanly
        window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        //noinspection deprecation
        window.setStatusBarColor(Color.TRANSPARENT);
        //noinspection deprecation
        window.setNavigationBarColor(Color.TRANSPARENT);

        int fallbackBg = Color.parseColor(isLight ? "#FFFFFF" : "#171A23");
        View decor = window.getDecorView();
        if (decor != null) decor.setBackgroundColor(fallbackBg);
        View contentView = act.findViewById(android.R.id.content);
        if (contentView != null) contentView.setBackgroundColor(fallbackBg);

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

        String savedTheme = getSharedPreferences(PREFS_UI, MODE_PRIVATE).getString(KEY_THEME, "dark");
        applySystemBarTheme(this, "light".equalsIgnoreCase(savedTheme));

        // True edge-to-edge inset dispatch:
        // - WebView stays full screen (0 top/bottom padding when keyboard is closed) so .top-bar and .bottom-nav
        //   paint #171a23 / #ffffff directly behind the transparent system status & navigation bars (zero gray strips!).
        // - Exact dp insets are forwarded to CSS (--safe-top / --safe-bottom) and IME keyboard lifts cleanly.
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets sysBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime()) && ime.bottom > 0;

                // Only pad bottom for the on-screen keyboard; keep top/bottom 0 otherwise for true edge-to-edge!
                v.setPadding(0, 0, 0, imeVisible ? ime.bottom : 0);

                float density = Math.max(1f, getResources().getDisplayMetrics().density);
                lastSafeTopDp = sysBars.top / density;
                lastSafeBottomDp = imeVisible ? 0f : (sysBars.bottom / density);
                lastSafeLeftDp = sysBars.left / density;
                lastSafeRightDp = sysBars.right / density;

                GlyphSystemPlugin.notifyInsetsChanged(lastSafeTopDp, lastSafeBottomDp, lastSafeLeftDp, lastSafeRightDp);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        handleQuickCaptureIntent(getIntent());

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
