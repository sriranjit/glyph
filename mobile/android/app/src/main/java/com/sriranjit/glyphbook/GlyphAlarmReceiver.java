package com.sriranjit.glyphbook;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

public class GlyphAlarmReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "glyphbook_reminders";
    private static final String PREFS_FIRED = "glyphbook_fired_alarms";

    @Override
    public void onReceive(Context context, Intent intent) {
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        int notifId = intent.getIntExtra("notifId", (int) (System.currentTimeMillis() & 0x7fffffff));
        long triggerAtMs = intent.getLongExtra("triggerAtMs", 0L);
        if (title == null || title.trim().isEmpty()) title = "GlyphBook Reminder";
        if (body == null) body = "";

        // Strictly prevent duplicate OS notifications for the same scheduled alarm occurrence
        if (triggerAtMs > 0L) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_FIRED, Context.MODE_PRIVATE);
            String dedupeKey = notifId + ":" + triggerAtMs;
            if (prefs.getBoolean(dedupeKey, false)) {
                return;
            }
            SharedPreferences.Editor ed = prefs.edit();
            if (prefs.getAll().size() > 120) {
                ed.clear();
            }
            ed.putBoolean(dedupeKey, true).apply();
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "GlyphBook Reminders",
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription("Scheduled event, tracker, and to-do reminders");
            nm.createNotificationChannel(ch);
        }

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(context, notifId, launch, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body.isEmpty() ? "Scheduled in GlyphBook" : body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body.isEmpty() ? "Scheduled in GlyphBook" : body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(false)
            .setAutoCancel(true)
            .setContentIntent(pi);

        try {
            nm.notify(notifId, b.build());
        } catch (SecurityException ignored) {
        }
    }
}
