package cn.shuive.archive;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;

/**
 * 取屏球的开关逻辑，单独放一份。
 *
 * 为什么要两个插件都挂这几个方法：网页调原生插件要经过一层 WebView 桥，
 * 桥出问题时表现是「点了完全没反应」（Promise 一直挂着），连报错都拿不到。
 * Chrome 插件是状态栏那套一直在用的通道，让它也带一份同样的能力，
 * 网页那边就可以两条路一起喊 —— 谁先答上用谁。
 */
final class OverlayOps {

    private OverlayOps() {
    }

    /** 三项状态各自兜住异常，任何一项炸了都把原因带回去 */
    static JSObject status(Context ctx) {
        JSObject ret = new JSObject();
        String err = null;

        boolean overlay = false;
        try {
            overlay = overlayAllowed(ctx);
        } catch (Throwable t) {
            err = brief(t);
        }

        boolean acc = false;
        try {
            acc = accessibilityOn(ctx);
        } catch (Throwable t) {
            if (err == null) err = brief(t);
        }

        boolean running = false;
        try {
            running = OverlayState.running;
            if (!running && OverlayState.lastError != null && err == null) {
                err = OverlayState.lastError;
            }
        } catch (Throwable t) {
            if (err == null) err = brief(t);
        }

        ret.put("overlay", overlay);
        ret.put("accessibility", acc);
        ret.put("running", running);
        if (err != null) ret.put("error", err);
        return ret;
    }

    /**
     * 打开球。缺哪道权限就把用户送到哪个系统设置页，然后回当前状态。
     * 真正启动服务是异步的，所以回状态要等一小会儿 —— 否则刚开完还是「关着」。
     */
    static void enable(Activity activity, PluginCall call) {
        Context ctx = activity.getApplicationContext();

        if (!overlayAllowed(ctx)) {
            openOverlaySettings(ctx);
            call.resolve(status(ctx));
            return;
        }

        if (!accessibilityOn(ctx)) {
            openAccessibilitySettings(ctx);
            call.resolve(status(ctx));
            return;
        }

        // 通知权限不给也能跑，只是那个「球开着」的常驻通知看不见
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS")
                != PackageManager.PERMISSION_GRANTED) {
            try {
                ActivityCompat.requestPermissions(activity,
                        new String[]{"android.permission.POST_NOTIFICATIONS"}, 7201);
            } catch (Exception ignored) {
            }
        }

        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, OverlayService.class));
        } catch (Exception e) {
            OverlayState.lastError = e.getClass().getSimpleName();
            call.reject("启动失败：" + OverlayState.lastError);
            return;
        }

        final PluginCall pending = call;
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                () -> pending.resolve(status(ctx)), 450);
    }

    static void disable(Context ctx, PluginCall call) {
        try {
            ctx.stopService(new Intent(ctx, OverlayService.class));
        } catch (Exception ignored) {
        }
        call.resolve(status(ctx));
    }

    /** 取走「存进资料库」暂存的内容，取完即清 —— 只消费一次 */
    static JSObject consume(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(OverlayService.PREFS, Context.MODE_PRIVATE);
        String text = sp.getString(OverlayService.KEY_PENDING, null);
        if (text != null) {
            sp.edit().remove(OverlayService.KEY_PENDING).apply();
        }
        JSObject ret = new JSObject();
        ret.put("text", text == null ? "" : text);
        return ret;
    }

    static void openOverlaySettings(Context ctx) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + ctx.getPackageName()));
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception ignored) {
        }
    }

    static void openAccessibilitySettings(Context ctx) {
        try {
            Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception ignored) {
        }
    }

    static boolean overlayAllowed(Context ctx) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
    }

    /**
     * 无障碍是否已开。
     *
     * 先看进程里有没有活着的实例（最准），再看系统里登记的名单 ——
     * 有时服务被系统断开但名单还在，这时用户点球会没反应，所以以实例为准。
     */
    static boolean accessibilityOn(Context ctx) {
        if (ScreenCaptureService.isReady()) return true;
        String enabled = Settings.Secure.getString(ctx.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        String target = ctx.getPackageName() + "/" + ScreenCaptureService.class.getName();
        return enabled.contains(target);
    }

    private static String brief(Throwable t) {
        String m = t.getMessage();
        String name = t.getClass().getSimpleName();
        if (m == null || m.isEmpty()) return name;
        return name + ": " + (m.length() > 70 ? m.substring(0, 70) : m);
    }
}
