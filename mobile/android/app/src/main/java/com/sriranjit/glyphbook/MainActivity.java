package com.sriranjit.glyphbook;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.View;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GlyphUpdaterPlugin.class);
        registerPlugin(GlyphStickyOverlayPlugin.class);
        registerPlugin(GlyphSystemPlugin.class);
        super.onCreate(savedInstanceState);

        // Android 15/16 (API 35/36) edge-to-edge safe inset padding:
        // Keeps topbar & bottom nav clear of status/nav bars & IME keyboard, while collapsing to 0 in Draw/PDF Full Screen.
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
            // Capacitor BridgeWebChromeClient automatically handles WebView camera permission requests
            // using ActivityResultContracts when AndroidManifest declares android.permission.CAMERA.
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
