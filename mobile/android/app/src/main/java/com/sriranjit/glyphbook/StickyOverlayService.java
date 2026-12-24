package com.sriranjit.glyphbook;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.Editable;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Native Android Draw-Over-Other-Apps Floating Sticky Notes Service for Glyph Mobile.
 * Provides a draggable Glyph floating bubble with count badge that expands into a sleek,
 * keyboard-editable, theme-adaptive Sticky Notes card floating over any app.
 */
public class StickyOverlayService extends Service {

    public static final String ACTION_START = "com.sriranjit.glyphbook.OVERLAY_START";
    public static final String ACTION_STOP = "com.sriranjit.glyphbook.OVERLAY_STOP";
    public static final String ACTION_SYNC = "com.sriranjit.glyphbook.OVERLAY_SYNC";

    private static final String PREFS_NAME = "glyph_sticky_overlay_prefs";
    private static final String KEY_STICKIES = "stickies_json";
    private static final String KEY_THEME = "theme";
    private static final String KEY_DIRTY = "dirty_from_overlay";

    private static final String CHANNEL_ID = "glyph_sticky_overlay";
    private static final int NOTIF_ID = 4108;

    private static final String[] COLORS = new String[]{
        "#7c6bff", "#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#ef4444"
    };

    public interface OverlayListener {
        void onStickiesChanged(String stickiesJson);
        void onStateChanged(boolean isRunning);
    }

    private static volatile boolean sRunning = false;
    private static volatile OverlayListener sListener = null;

    private WindowManager windowManager;
    private View bubbleView;
    private WindowManager.LayoutParams bubbleParams;
    private TextView bubbleBadge;

    private View cardView;
    private WindowManager.LayoutParams cardParams;
    private View cardAccentBar;
    private LinearLayout cardTabsRow;
    private EditText cardTitleInput;
    private EditText cardBodyInput;
    private TextView cardColorDot;
    private boolean isExpanded = false;
    private boolean suppressTextWatch = false;

    private final List<JSONObject> stickies = new ArrayList<>();
    private int activeIdx = 0;
    private String themeMode = "dark";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingSaveRunnable = null;

    public static boolean isRunning() {
        return sRunning;
    }

    public static void setListener(OverlayListener listener) {
        sListener = listener;
    }

    public static void saveStickiesFromApp(Context ctx, String stickiesJson, String theme) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        SharedPreferences.Editor ed = prefs.edit();
        if (stickiesJson != null) ed.putString(KEY_STICKIES, stickiesJson);
        if (theme != null && !theme.isEmpty()) ed.putString(KEY_THEME, theme);
        ed.putBoolean(KEY_DIRTY, false);
        ed.apply();
    }

    public static String consumeOverlayStickies(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_DIRTY, false)) return null;
        String json = prefs.getString(KEY_STICKIES, "[]");
        prefs.edit().putBoolean(KEY_DIRTY, false).apply();
        return json;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        loadFromPrefs();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        startForegroundSafely();

        if (ACTION_SYNC.equals(action)) {
            if (!sRunning) {
                stopSelf();
                return START_NOT_STICKY;
            }
            loadFromPrefs();
            if (isExpanded) {
                rebuildExpandedCard();
            } else {
                updateBubbleBadge();
            }
            return START_STICKY;
        }

        loadFromPrefs();
        sRunning = true;
        notifyState(true);

        if (bubbleView == null && cardView == null) {
            showBubble();
        } else if (isExpanded) {
            rebuildExpandedCard();
        } else {
            updateBubbleBadge();
        }

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (pendingSaveRunnable != null) {
            mainHandler.removeCallbacks(pendingSaveRunnable);
            pendingSaveRunnable = null;
            persistFromOverlay();
        }
        removeOverlayViews();
        sRunning = false;
        notifyState(false);
        super.onDestroy();
    }

    private void notifyState(boolean running) {
        OverlayListener l = sListener;
        if (l != null) {
            mainHandler.post(() -> {
                OverlayListener cur = sListener;
                if (cur != null) cur.onStateChanged(running);
            });
        }
    }

    private void notifyStickiesChanged(String json) {
        OverlayListener l = sListener;
        if (l != null) {
            mainHandler.post(() -> {
                OverlayListener cur = sListener;
                if (cur != null) cur.onStickiesChanged(json);
            });
        }
    }

    private void startForegroundSafely() {
        createNotificationChannel();
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 10, openIntent, pendingFlags);

        Intent stopIntent = new Intent(this, StickyOverlayService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 11, stopIntent, pendingFlags);

        Notification notif = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle("GlyphBook Sticky Notes")
            .setContentText("Floating over apps · Tap bubble to jot notes")
            .setOngoing(false)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openPi)
            .addAction(0, "Hide", stopPi)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_ID, notif);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Floating Sticky Notes",
                    NotificationManager.IMPORTANCE_LOW
                );
                ch.setDescription("Keeps Glyph Floating Sticky Notes active over other apps");
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private int overlayWindowType() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
        }
        //noinspection deprecation
        return WindowManager.LayoutParams.TYPE_PHONE;
    }

    private void loadFromPrefs() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        themeMode = prefs.getString(KEY_THEME, "dark");
        String raw = prefs.getString(KEY_STICKIES, "[]");
        stickies.clear();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null && !o.optBoolean("archived", false)) {
                    stickies.add(o);
                }
            }
        } catch (Exception ignored) {
        }
        if (stickies.isEmpty()) {
            stickies.add(createBlankSticky());
        }
        if (activeIdx >= stickies.size()) activeIdx = 0;
        if (activeIdx < 0) activeIdx = 0;
    }

    private JSONObject createBlankSticky() {
        JSONObject o = new JSONObject();
        try {
            o.put("id", "stk_" + Long.toString(System.currentTimeMillis(), 36) + "_" + (int) (Math.random() * 9999));
            o.put("title", "Quick Sticky");
            o.put("content", "");
            o.put("color", COLORS[stickies.size() % COLORS.length]);
            o.put("updatedAt", System.currentTimeMillis());
            o.put("archived", false);
        } catch (Exception ignored) {
        }
        return o;
    }

    private void scheduleSaveFromOverlay() {
        if (pendingSaveRunnable != null) {
            mainHandler.removeCallbacks(pendingSaveRunnable);
        }
        pendingSaveRunnable = this::persistFromOverlay;
        mainHandler.postDelayed(pendingSaveRunnable, 220);
    }

    private void persistFromOverlay() {
        JSONArray arr = new JSONArray();
        for (JSONObject o : stickies) {
            arr.put(o);
        }
        String json = arr.toString();
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_STICKIES, json)
            .putBoolean(KEY_DIRTY, true)
            .apply();
        notifyStickiesChanged(json);
    }

    private void removeOverlayViews() {
        if (windowManager == null) return;
        if (bubbleView != null) {
            try { windowManager.removeView(bubbleView); } catch (Exception ignored) {}
            bubbleView = null;
        }
        if (cardView != null) {
            try { windowManager.removeView(cardView); } catch (Exception ignored) {}
            cardView = null;
        }
    }

    /* ================= STATE 1: COLLAPSED FLOATING GLYPH BUBBLE ================= */

    private void showBubble() {
        hideKeyboardFromCard();
        if (cardView != null) {
            try { windowManager.removeView(cardView); } catch (Exception ignored) {}
            cardView = null;
        }
        isExpanded = false;

        if (bubbleView != null) {
            updateBubbleBadge();
            return;
        }

        DisplayMetrics dm = getResources().getDisplayMetrics();
        int size = dp(56);
        int wrapperSize = dp(64);

        FrameLayout wrapper = new FrameLayout(this);
        wrapper.setClipChildren(false);
        wrapper.setClipToPadding(false);

        FrameLayout circle = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[]{Color.parseColor("#6366F1"), Color.parseColor("#7C3AED")}
        );
        bg.setShape(GradientDrawable.OVAL);
        bg.setStroke(dp(1), Color.parseColor("#55FFFFFF"));
        circle.setBackground(bg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            circle.setElevation(dp(8));
        }

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_launcher_foreground);
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        FrameLayout.LayoutParams iconLp = new FrameLayout.LayoutParams(dp(54), dp(54));
        iconLp.gravity = Gravity.CENTER;
        circle.addView(icon, iconLp);

        FrameLayout.LayoutParams circleLp = new FrameLayout.LayoutParams(size, size);
        circleLp.gravity = Gravity.CENTER;
        wrapper.addView(circle, circleLp);

        bubbleBadge = new TextView(this);
        bubbleBadge.setTextColor(Color.WHITE);
        bubbleBadge.setTextSize(10f);
        bubbleBadge.setTypeface(Typeface.DEFAULT_BOLD);
        bubbleBadge.setGravity(Gravity.CENTER);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setShape(GradientDrawable.OVAL);
        badgeBg.setColor(Color.parseColor("#10B981"));
        badgeBg.setStroke(dp(2), Color.parseColor("#11131A"));
        bubbleBadge.setBackground(badgeBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            bubbleBadge.setElevation(dp(10));
        }
        FrameLayout.LayoutParams badgeLp = new FrameLayout.LayoutParams(dp(20), dp(20));
        badgeLp.gravity = Gravity.BOTTOM | Gravity.END;
        badgeLp.rightMargin = dp(2);
        badgeLp.bottomMargin = dp(2);
        wrapper.addView(bubbleBadge, badgeLp);
        updateBubbleBadge();

        if (bubbleParams == null) {
            bubbleParams = new WindowManager.LayoutParams(
                wrapperSize,
                wrapperSize,
                overlayWindowType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
            );
            bubbleParams.gravity = Gravity.TOP | Gravity.START;
            bubbleParams.x = dm.widthPixels - wrapperSize - dp(8);
            bubbleParams.y = Math.max(dp(100), dm.heightPixels / 4);
        }

        final int touchSlop = dp(8);
        wrapper.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float downRawX, downRawY;
            private boolean dragged;

            @Override
            public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = bubbleParams.x;
                        startY = bubbleParams.y;
                        downRawX = ev.getRawX();
                        downRawY = ev.getRawY();
                        dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = ev.getRawX() - downRawX;
                        float dy = ev.getRawY() - downRawY;
                        if (!dragged && (Math.abs(dx) > touchSlop || Math.abs(dy) > touchSlop)) {
                            dragged = true;
                        }
                        if (dragged) {
                            bubbleParams.x = Math.round(startX + dx);
                            bubbleParams.y = Math.max(dp(28), Math.min(dm.heightPixels - wrapperSize - dp(28), Math.round(startY + dy)));
                            try { windowManager.updateViewLayout(wrapper, bubbleParams); } catch (Exception ignored) {}
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (!dragged) {
                            showExpandedCard();
                        } else {
                            // Snap smoothly to nearest left or right screen edge
                            int center = bubbleParams.x + wrapperSize / 2;
                            bubbleParams.x = center < dm.widthPixels / 2 ? dp(8) : (dm.widthPixels - wrapperSize - dp(8));
                            try { windowManager.updateViewLayout(wrapper, bubbleParams); } catch (Exception ignored) {}
                        }
                        return true;
                }
                return false;
            }
        });

        bubbleView = wrapper;
        try {
            windowManager.addView(bubbleView, bubbleParams);
        } catch (Exception e) {
            bubbleView = null;
            stopSelf();
        }
    }

    private void updateBubbleBadge() {
        if (bubbleBadge != null) {
            int cnt = stickies.size();
            bubbleBadge.setText(cnt > 9 ? "9+" : String.valueOf(cnt));
        }
    }

    /* ================= STATE 2: EXPANDED FLOATING STICKY NOTES CARD ================= */

    private void showExpandedCard() {
        if (bubbleView != null) {
            try { windowManager.removeView(bubbleView); } catch (Exception ignored) {}
            bubbleView = null;
        }
        isExpanded = true;
        rebuildExpandedCard();
    }

    private void rebuildExpandedCard() {
        if (cardView != null) {
            try { windowManager.removeView(cardView); } catch (Exception ignored) {}
            cardView = null;
        }

        boolean dark = !"light".equalsIgnoreCase(themeMode);
        int bgColor = dark ? Color.parseColor("#171A23") : Color.parseColor("#FFFFFF");
        int subtleBg = dark ? Color.parseColor("#212636") : Color.parseColor("#F1F5F9");
        int borderColor = dark ? Color.parseColor("#2C3347") : Color.parseColor("#CBD5E1");
        int fgPrimary = dark ? Color.parseColor("#F1F5F9") : Color.parseColor("#0F172A");
        int fgSecondary = dark ? Color.parseColor("#94A3B8") : Color.parseColor("#475569");
        int accentIndigo = Color.parseColor("#6366F1");
        int dangerRed = Color.parseColor("#EF4444");

        DisplayMetrics dm = getResources().getDisplayMetrics();
        int cardWidth = Math.min(dp(330), dm.widthPixels - dp(24));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setCornerRadius(dp(18));
        cardBg.setColor(bgColor);
        cardBg.setStroke(dp(1), borderColor);
        root.setBackground(cardBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            root.setElevation(dp(14));
            root.setClipToOutline(true);
        }

        // Top Accent Color Bar
        cardAccentBar = new View(this);
        root.addView(cardAccentBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(4)));

        // Header Bar (Draggable + Controls)
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(10), dp(8), dp(10), dp(6));
        header.setBackgroundColor(subtleBg);

        TextView btnAdd = makeChipButton("+", accentIndigo, Color.WHITE, dp(30), dp(30));
        btnAdd.setOnClickListener(v -> {
            stickies.add(0, createBlankSticky());
            activeIdx = 0;
            persistFromOverlay();
            refreshCardContent();
        });
        header.addView(btnAdd);

        HorizontalScrollView tabsScroll = new HorizontalScrollView(this);
        tabsScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        scrollLp.leftMargin = dp(6);
        scrollLp.rightMargin = dp(6);
        cardTabsRow = new LinearLayout(this);
        cardTabsRow.setOrientation(LinearLayout.HORIZONTAL);
        cardTabsRow.setGravity(Gravity.CENTER_VERTICAL);
        tabsScroll.addView(cardTabsRow);
        header.addView(tabsScroll, scrollLp);

        TextView btnOpen = makeChipButton("↗", bgColor, fgSecondary, dp(30), dp(30));
        btnOpen.setOnClickListener(v -> {
            persistFromOverlay();
            showBubble();
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(openIntent);
        });
        header.addView(btnOpen);

        TextView btnCollapse = makeChipButton("−", bgColor, fgPrimary, dp(30), dp(30));
        LinearLayout.LayoutParams colLp = (LinearLayout.LayoutParams) btnCollapse.getLayoutParams();
        colLp.leftMargin = dp(5);
        btnCollapse.setOnClickListener(v -> {
            persistFromOverlay();
            showBubble();
        });
        header.addView(btnCollapse);

        TextView btnClose = makeChipButton("×", Color.parseColor("#24EF4444"), dangerRed, dp(30), dp(30));
        LinearLayout.LayoutParams clsLp = (LinearLayout.LayoutParams) btnClose.getLayoutParams();
        clsLp.leftMargin = dp(5);
        btnClose.setOnClickListener(v -> {
            persistFromOverlay();
            stopSelf();
        });
        header.addView(btnClose);

        root.addView(header);

        // Divider
        View div1 = new View(this);
        div1.setBackgroundColor(borderColor);
        root.addView(div1, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        // Title EditText
        cardTitleInput = new EditText(this);
        cardTitleInput.setBackground(null);
        cardTitleInput.setSingleLine(true);
        cardTitleInput.setHint("Note title…");
        cardTitleInput.setHintTextColor(fgSecondary);
        cardTitleInput.setTextColor(fgPrimary);
        cardTitleInput.setTextSize(15.5f);
        cardTitleInput.setTypeface(Typeface.DEFAULT_BOLD);
        cardTitleInput.setPadding(dp(14), dp(10), dp(14), dp(4));
        cardTitleInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        root.addView(cardTitleInput, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Body EditText
        cardBodyInput = new EditText(this);
        cardBodyInput.setBackground(null);
        cardBodyInput.setHint("Write a quick sticky note…");
        cardBodyInput.setHintTextColor(fgSecondary);
        cardBodyInput.setTextColor(fgPrimary);
        cardBodyInput.setTextSize(14f);
        cardBodyInput.setGravity(Gravity.TOP | Gravity.START);
        cardBodyInput.setMinLines(5);
        cardBodyInput.setMaxLines(9);
        cardBodyInput.setPadding(dp(14), dp(4), dp(14), dp(10));
        cardBodyInput.setInputType(
            InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
        );
        root.addView(cardBodyInput, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(170)));

        TextWatcher watcher = new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
            @Override
            public void afterTextChanged(Editable s) {
                if (suppressTextWatch || stickies.isEmpty()) return;
                JSONObject cur = stickies.get(activeIdx);
                try {
                    cur.put("title", cardTitleInput.getText().toString());
                    cur.put("content", cardBodyInput.getText().toString());
                    cur.put("updatedAt", System.currentTimeMillis());
                } catch (Exception ignored) {
                }
                rebuildTabsChips();
                scheduleSaveFromOverlay();
            }
        };
        cardTitleInput.addTextChangedListener(watcher);
        cardBodyInput.addTextChangedListener(watcher);

        // Divider 2
        View div2 = new View(this);
        div2.setBackgroundColor(borderColor);
        root.addView(div2, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        // Footer Bar
        LinearLayout footer = new LinearLayout(this);
        footer.setOrientation(LinearLayout.HORIZONTAL);
        footer.setGravity(Gravity.CENTER_VERTICAL);
        footer.setPadding(dp(10), dp(8), dp(10), dp(8));
        footer.setBackgroundColor(subtleBg);

        cardColorDot = new TextView(this);
        cardColorDot.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(26), dp(26));
        cardColorDot.setLayoutParams(dotLp);
        cardColorDot.setOnClickListener(v -> {
            if (stickies.isEmpty()) return;
            JSONObject cur = stickies.get(activeIdx);
            String oldColor = cur.optString("color", COLORS[0]);
            int next = 0;
            for (int i = 0; i < COLORS.length; i++) {
                if (COLORS[i].equalsIgnoreCase(oldColor)) {
                    next = (i + 1) % COLORS.length;
                    break;
                }
            }
            try {
                cur.put("color", COLORS[next]);
                cur.put("updatedAt", System.currentTimeMillis());
            } catch (Exception ignored) {
            }
            persistFromOverlay();
            refreshCardContent();
        });
        footer.addView(cardColorDot);

        TextView btnCopy = makeFootButton("Copy", bgColor, fgPrimary, borderColor);
        LinearLayout.LayoutParams copyLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(30));
        copyLp.leftMargin = dp(8);
        btnCopy.setLayoutParams(copyLp);
        btnCopy.setOnClickListener(v -> {
            if (stickies.isEmpty()) return;
            JSONObject cur = stickies.get(activeIdx);
            String txt = cur.optString("content", "");
            if (TextUtils.isEmpty(txt)) txt = cur.optString("title", "");
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("Glyph Sticky", txt));
                Toast.makeText(this, "Sticky copied", Toast.LENGTH_SHORT).show();
            }
        });
        footer.addView(btnCopy);

        View spacer = new View(this);
        footer.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        TextView btnDel = makeFootButton("Delete", Color.parseColor("#1FEF4444"), dangerRed, Color.parseColor("#55EF4444"));
        btnDel.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(30)));
        btnDel.setOnClickListener(v -> {
            if (stickies.isEmpty()) return;
            stickies.remove(activeIdx);
            if (stickies.isEmpty()) {
                stickies.add(createBlankSticky());
            }
            activeIdx = Math.min(activeIdx, stickies.size() - 1);
            persistFromOverlay();
            refreshCardContent();
        });
        footer.addView(btnDel);

        root.addView(footer);

        // Window layout params (focusable for typing, tapping outside collapses back to floating Glyph bubble!)
        if (cardParams == null) {
            cardParams = new WindowManager.LayoutParams(
                cardWidth,
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayWindowType(),
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT
            );
            cardParams.gravity = Gravity.TOP | Gravity.START;
            cardParams.x = Math.max(dp(12), (dm.widthPixels - cardWidth) / 2);
            cardParams.y = Math.max(dp(64), dm.heightPixels / 6);
            cardParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
        } else {
            cardParams.width = cardWidth;
        }

        // Collapse cleanly back to bubble when user taps outside the card so the underlying app stays effortless to use
        root.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() == MotionEvent.ACTION_OUTSIDE) {
                persistFromOverlay();
                showBubble();
                return true;
            }
            return false;
        });

        // Allow dragging the expanded card smoothly via its header!
        header.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float downX, downY;

            @Override
            public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = cardParams.x;
                        startY = cardParams.y;
                        downX = ev.getRawX();
                        downY = ev.getRawY();
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        cardParams.x = Math.max(0, Math.min(dm.widthPixels - cardWidth, Math.round(startX + ev.getRawX() - downX)));
                        cardParams.y = Math.max(dp(24), Math.min(dm.heightPixels - dp(120), Math.round(startY + ev.getRawY() - downY)));
                        try { windowManager.updateViewLayout(root, cardParams); } catch (Exception ignored) {}
                        return true;
                }
                return false;
            }
        });

        cardView = root;
        refreshCardContent();
        try {
            windowManager.addView(cardView, cardParams);
        } catch (Exception e) {
            cardView = null;
            showBubble();
        }
    }

    private TextView makeChipButton(String label, int bgCol, int textCol, int w, int h) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(textCol);
        tv.setTextSize(15f);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setGravity(Gravity.CENTER);
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(9));
        d.setColor(bgCol);
        tv.setBackground(d);
        tv.setLayoutParams(new LinearLayout.LayoutParams(w, h));
        return tv;
    }

    private TextView makeFootButton(String label, int bgCol, int textCol, int strokeCol) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(textCol);
        tv.setTextSize(12.5f);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setGravity(Gravity.CENTER);
        tv.setPadding(dp(12), 0, dp(12), 0);
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(9));
        d.setColor(bgCol);
        d.setStroke(dp(1), strokeCol);
        tv.setBackground(d);
        return tv;
    }

    private void refreshCardContent() {
        if (stickies.isEmpty()) stickies.add(createBlankSticky());
        if (activeIdx >= stickies.size()) activeIdx = 0;
        JSONObject cur = stickies.get(activeIdx);

        int accent = parseSafeColor(cur.optString("color", COLORS[0]));
        if (cardAccentBar != null) cardAccentBar.setBackgroundColor(accent);
        if (cardColorDot != null) {
            GradientDrawable dot = new GradientDrawable();
            dot.setShape(GradientDrawable.OVAL);
            dot.setColor(accent);
            dot.setStroke(dp(2), Color.parseColor("#66FFFFFF"));
            cardColorDot.setBackground(dot);
        }

        suppressTextWatch = true;
        if (cardTitleInput != null) {
            String t = cur.optString("title", "");
            if (!t.equals(cardTitleInput.getText().toString())) {
                cardTitleInput.setText(t);
            }
        }
        if (cardBodyInput != null) {
            String b = cur.optString("content", "");
            if (!b.equals(cardBodyInput.getText().toString())) {
                cardBodyInput.setText(b);
            }
        }
        suppressTextWatch = false;
        rebuildTabsChips();
    }

    private void rebuildTabsChips() {
        if (cardTabsRow == null) return;
        cardTabsRow.removeAllViews();
        boolean dark = !"light".equalsIgnoreCase(themeMode);
        int idleBg = dark ? Color.parseColor("#171A23") : Color.parseColor("#FFFFFF");
        int idleFg = dark ? Color.parseColor("#94A3B8") : Color.parseColor("#475569");

        for (int i = 0; i < stickies.size(); i++) {
            final int idx = i;
            JSONObject s = stickies.get(i);
            String title = s.optString("title", "").trim();
            if (title.isEmpty()) title = "Note " + (i + 1);
            if (title.length() > 12) title = title.substring(0, 11) + "…";

            TextView chip = new TextView(this);
            chip.setText(title);
            chip.setTextSize(11.5f);
            chip.setTypeface(Typeface.DEFAULT_BOLD);
            chip.setGravity(Gravity.CENTER);
            chip.setPadding(dp(9), dp(4), dp(9), dp(4));
            GradientDrawable bg = new GradientDrawable();
            bg.setCornerRadius(dp(999));
            if (i == activeIdx) {
                bg.setColor(parseSafeColor(s.optString("color", COLORS[0])));
                chip.setTextColor(Color.WHITE);
            } else {
                bg.setColor(idleBg);
                chip.setTextColor(idleFg);
            }
            chip.setBackground(bg);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                dp(26)
            );
            if (i > 0) lp.leftMargin = dp(5);
            chip.setLayoutParams(lp);
            chip.setOnClickListener(v -> {
                activeIdx = idx;
                refreshCardContent();
            });
            cardTabsRow.addView(chip);
        }
    }

    private int parseSafeColor(String hex) {
        try {
            return Color.parseColor(hex);
        } catch (Exception e) {
            return Color.parseColor("#7C6BFF");
        }
    }

    private void hideKeyboardFromCard() {
        if (cardView == null) return;
        try {
            InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (imm != null) {
                imm.hideSoftInputFromWindow(cardView.getWindowToken(), 0);
            }
        } catch (Exception ignored) {
        }
    }
}
