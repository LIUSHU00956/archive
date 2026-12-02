package cn.shuive.archive;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;

/**
 * 常驻的取屏球。
 *
 * 一轮流程：点球 → 把球藏起来（否则它会被拍进去）→ 无障碍截屏 → 本地认字
 * → 底部弹一张卡片给你看，可以复制，也可以直接存进资料库。
 *
 * 刻意只做「截当前这一屏」：长文章要滚动拼接，那属于另一档工作量，
 * 先把「准不准、稳不稳」验证出来再谈。
 */
public class OverlayService extends Service {

    static final String PREFS = "overlay";
    static final String KEY_PENDING = "pending_text";
    static final String ACTION_STOP = "cn.shuive.archive.STOP_BALL";

    private static final int NOTIFY_ID = 7201;
    private static final String CHANNEL = "capture_ball";

    private WindowManager wm;
    private TextView ball;
    private View card;
    private WindowManager.LayoutParams ballLp;
    private TextRecognizer recognizer;
    private boolean busy;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            wm = (WindowManager) getSystemService(WINDOW_SERVICE);
            startAsForeground();
            addBall();
            recognizer = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
        } catch (Throwable t) {
            // 起步就炸（权限、前台服务类型、ML Kit 装载……）也要留下痕迹：
            // 只 stopSelf 的话，设置页那边看到的是「关着」，等于什么都没发生
            OverlayState.lastError = t.getClass().getSimpleName()
                    + (t.getMessage() == null ? "" : "：" + t.getMessage());
            toast("球起不来：" + OverlayState.lastError);
            stopSelf();
            return;
        }
        OverlayState.lastError = null;
        OverlayState.running = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        OverlayState.running = false;
        removeCard();
        if (ball != null && ball.getParent() != null) {
            try {
                wm.removeView(ball);
            } catch (Exception ignored) {
            }
        }
        ball = null;
        if (recognizer != null) {
            recognizer.close();
            recognizer = null;
        }
        super.onDestroy();
    }

    // ---------- 常驻通知 ----------

    private void startAsForeground() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL, "取屏球", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            ch.setDescription("常驻的取屏入口");
            nm.createNotificationChannel(ch);
        }

        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, piFlags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_capture_ball)
                .setContentTitle("取屏球开着")
                .setContentText("点屏幕边上那个球，取当前这一屏")
                .setOngoing(true)
                .setContentIntent(pi);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFY_ID, b.build(),
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFY_ID, b.build());
        }
    }

    // ---------- 悬浮球 ----------

    private void addBall() {
        ball = new TextView(this);
        ball.setText("取");
        ball.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        ball.setTextColor(0xFFFFFFFF);
        ball.setGravity(Gravity.CENTER);
        ball.setIncludeFontPadding(false);

        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(0xE81D1D22);
        bg.setStroke(dp(1.2f), 0x40FFFFFF);
        ball.setBackground(bg);

        int size = dp(46);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        ballLp = new WindowManager.LayoutParams(size, size, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        ballLp.gravity = Gravity.TOP | Gravity.START;
        ballLp.x = dp(10);
        ballLp.y = screenH() / 2;

        ball.setOnTouchListener(new View.OnTouchListener() {
            float downX, downY;
            int startX, startY;
            long downAt;
            boolean moved;

            @Override
            public boolean onTouch(View v, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = e.getRawX();
                        downY = e.getRawY();
                        startX = ballLp.x;
                        startY = ballLp.y;
                        downAt = System.currentTimeMillis();
                        moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        float dx = e.getRawX() - downX;
                        float dy = e.getRawY() - downY;
                        if (Math.abs(dx) > dp(5) || Math.abs(dy) > dp(5)) moved = true;
                        if (moved) {
                            ballLp.x = (int) (startX + dx);
                            ballLp.y = (int) (startY + dy);
                            try {
                                wm.updateViewLayout(ball, ballLp);
                            } catch (Exception ignored) {
                            }
                        }
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                        // 拖过就不算点击，否则挪个位置就会误触发取屏
                        if (!moved && System.currentTimeMillis() - downAt < 600) tapBall();
                        return true;
                    default:
                        return false;
                }
            }
        });

        try {
            wm.addView(ball, ballLp);
        } catch (Exception e) {
            toast("悬浮球加不上，检查一下「显示在其他应用上层」权限");
            stopSelf();
        }
    }

    // ---------- 取屏 ----------

    private void tapBall() {
        if (busy) return;
        if (!ScreenCaptureService.isReady()) {
            toast("还没给「无障碍」权限，去设置里打开");
            openAccessibilitySettings();
            return;
        }
        busy = true;
        // 球自己也在屏幕上，先藏起来再截，等一帧让它真的消失
        ball.setVisibility(View.GONE);
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            ScreenCaptureService.capture((bmp, error) -> {
                new Handler(Looper.getMainLooper()).post(() -> {
                    if (ball != null) ball.setVisibility(View.VISIBLE);
                    if (bmp == null) {
                        busy = false;
                        toast("截图没成功：" + error);
                        return;
                    }
                    recognize(bmp);
                });
            });
        }, 160);
    }

    private void recognize(Bitmap bmp) {
        InputImage image = InputImage.fromBitmap(bmp, 0);
        recognizer.process(image)
                .addOnSuccessListener(v -> {
                    busy = false;
                    String text = flatten(v, bmp.getHeight());
                    bmp.recycle();
                    if (text.trim().isEmpty()) {
                        toast("这一屏没认出字");
                        return;
                    }
                    showCard(text);
                })
                .addOnFailureListener(e -> {
                    busy = false;
                    bmp.recycle();
                    toast("识别失败：" + e.getMessage());
                });
    }

    /**
     * 把识别结果拼成一段纯文本。
     *
     * 顺手把最上面和最下面那一条切掉：状态栏（时间、电量、信号）和底部手势条
     * 几乎每次都会被认进来，对内容没有任何用处，只会在正文里插几行噪音。
     * 用的是行框坐标，不是猜的固定像素，所以换机型也不会切错。
     */
    private String flatten(Text result, int imageHeight) {
        int topCut = (int) (imageHeight * 0.045);
        int bottomCut = (int) (imageHeight * 0.955);
        StringBuilder sb = new StringBuilder();
        for (Text.TextBlock block : result.getTextBlocks()) {
            android.graphics.Rect box = block.getBoundingBox();
            if (box != null && (box.top < topCut || box.top > bottomCut)) continue;
            String line = block.getText();
            if (line == null) continue;
            line = line.trim();
            if (line.isEmpty()) continue;
            if (sb.length() > 0) sb.append('\n');
            sb.append(line);
        }
        return sb.toString();
    }

    // ---------- 结果卡片 ----------

    private void showCard(String text) {
        removeCard();

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(14), dp(16), dp(12));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFF16161A);
        bg.setCornerRadius(dp(18));
        bg.setStroke(dp(1f), 0x30FFFFFF);
        root.setBackground(bg);

        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);

        TextView count = new TextView(this);
        count.setText("认出 " + text.length() + " 个字");
        count.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        count.setTextColor(0xFF9A9AA4);
        head.addView(count, new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView close = new TextView(this);
        close.setText("关闭");
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        close.setTextColor(0xFF9A9AA4);
        close.setPadding(dp(8), dp(4), 0, dp(4));
        close.setOnClickListener(v -> removeCard());
        head.addView(close);

        root.addView(head);

        ScrollView sv = new ScrollView(this);
        TextView body = new TextView(this);
        body.setText(text);
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        body.setTextColor(0xFFE9E9EE);
        body.setLineSpacing(dp(4), 1f);
        body.setTextIsSelectable(true);
        body.setMaxHeight((int) (screenH() * 0.40));
        sv.addView(body);
        LinearLayout.LayoutParams svLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        svLp.topMargin = dp(10);
        root.addView(sv, svLp);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.END);
        LinearLayout.LayoutParams actLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        actLp.topMargin = dp(12);

        TextView copy = pill("复制", 0x1AFFFFFF, 0xFFDCDCE2);
        copy.setOnClickListener(v -> {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("archive", text));
            toast("已复制");
        });

        TextView save = pill("存进资料库", 0xFFE8E8EC, 0xFF141418);
        save.setOnClickListener(v -> stashAndOpen(text));

        actions.addView(copy);
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        gap.leftMargin = dp(8);
        actions.addView(save, gap);
        root.addView(actions, actLp);

        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        int width = screenW() - dp(24);
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                width, WindowManager.LayoutParams.WRAP_CONTENT, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        lp.y = dp(28);

        card = root;
        try {
            wm.addView(card, lp);
        } catch (Exception e) {
            card = null;
            toast("卡片弹不出来：" + e.getClass().getSimpleName());
        }
    }

    private TextView pill(String label, int bgColor, int textColor) {
        TextView v = new TextView(this);
        v.setText(label);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        v.setTextColor(textColor);
        v.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(9));
        g.setColor(bgColor);
        v.setBackground(g);
        v.setPadding(dp(13), dp(8), dp(13), dp(8));
        return v;
    }

    private void removeCard() {
        if (card != null && card.getParent() != null) {
            try {
                wm.removeView(card);
            } catch (Exception ignored) {
            }
        }
        card = null;
    }

    /**
     * 存进资料库：先落在 SharedPreferences 里，再把 App 拉到前台。
     * 网页那边回到前台时来取一次，取完就清掉 —— 不靠广播，省得两边状态对不上。
     */
    private void stashAndOpen(String text) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_PENDING, text).apply();
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try {
            startActivity(open);
        } catch (Exception e) {
            toast("打不开 App，去桌面点一下");
        }
        removeCard();
    }

    private void openAccessibilitySettings() {
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS);
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ignored) {
        }
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
    }

    private int dp(float v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    private int screenW() {
        return getResources().getDisplayMetrics().widthPixels;
    }

    private int screenH() {
        return getResources().getDisplayMetrics().heightPixels;
    }
}
