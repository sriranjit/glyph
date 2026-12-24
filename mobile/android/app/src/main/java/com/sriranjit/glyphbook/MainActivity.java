package com.sriranjit.glyphbook;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GlyphUpdaterPlugin.class);
        registerPlugin(GlyphStickyOverlayPlugin.class);
        registerPlugin(GlyphSystemPlugin.class);
        super.onCreate(savedInstanceState);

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
