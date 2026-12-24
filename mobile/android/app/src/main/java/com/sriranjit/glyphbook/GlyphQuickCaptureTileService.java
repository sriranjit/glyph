package com.sriranjit.glyphbook;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import androidx.annotation.RequiresApi;

/**
 * Android Quick Settings Tile ("Glyph Capture")
 * Lets users tap once in the Android Quick Settings shade from ANY app
 * to launch GlyphBook straight into the Quick Capture sheet!
 */
@RequiresApi(api = Build.VERSION_CODES.N)
public class GlyphQuickCaptureTileService extends TileService {
    public static final String EXTRA_QUICK_CAPTURE = "glyph_quick_capture";

    @Override
    public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile != null) {
            tile.setLabel("Glyph Capture");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.setSubtitle("Quick note / task");
            }
            tile.setState(Tile.STATE_INACTIVE);
            tile.updateTile();
        }
    }

    @Override
    public void onClick() {
        super.onClick();
        GlyphSystemPlugin.triggerQuickCaptureFromNative();

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.putExtra(EXTRA_QUICK_CAPTURE, true);
        launchIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
        );

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                PendingIntent pi = PendingIntent.getActivity(this, 7701, launchIntent, flags);
                startActivityAndCollapse(pi);
            } else {
                startActivityAndCollapse(launchIntent);
            }
        } catch (Exception e) {
            try {
                startActivity(launchIntent);
            } catch (Exception ignored) {}
        }
    }
}
