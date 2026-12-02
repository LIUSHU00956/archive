package cn.shuive.archive;

import android.Manifest;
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
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 网页和原生之间的开关面板。
 *
 * 网页只关心三件事：现在是什么状态、帮我打开、把刚才截到的东西给我。
 * 「打开」这一步会按顺序检查两道权限：先「显示在其他应用上层」（球才画得出来），
 * 再「无障碍」（才截得了屏）。缺哪道就把用户送到哪个设置页，回来再问一次状态。
 */
@CapacitorPlugin(name = "Overlay")
public class OverlayPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusMap());
    }

    @PluginMethod
    public void enable(PluginCall call) {
        Context ctx = getContext();

        if (!overlayAllowed()) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + ctx.getPackageName()));
                i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
            } catch (Exception ignored) {
            }
            call.resolve(statusMap());
            return;
        }

        if (!accessibilityOn()) {
            try {
                Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
            } catch (Exception ignored) {
            }
            call.resolve(statusMap());
            return;
        }

        // 通知权限不给也能跑，只是那个「球开着」的常驻通知看不见
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS")
                != PackageManager.PERMISSION_GRANTED) {
            if (getActivity() != null) {
                ActivityCompat.requestPermissions(getActivity(),
                        new String[]{"android.permission.POST_NOTIFICATIONS"}, 7201);
            }
        }

        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, OverlayService.class));
        } catch (Exception e) {
            JSObject err = new JSObject();
            err.put("message", "启动失败：" + e.getClass().getSimpleName());
            call.reject(err.getString("message"));
            return;
        }
        // 服务是异步拉起来的，立刻回状态只会是「关着」；等它 onCreate 跑完再答一次
        final PluginCall pending = call;
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                () -> pending.resolve(statusMap()), 450);
    }

    @PluginMethod
    public void disable(PluginCall call) {
        Context ctx = getContext();
        try {
            ctx.stopService(new Intent(ctx, OverlayService.class));
        } catch (Exception ignored) {
        }
        call.resolve(statusMap());
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName()));
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    /** 取走原生侧暂存的内容，取完即清 —— 只消费一次 */
    @PluginMethod
    public void consume(PluginCall call) {
        SharedPreferences sp = getContext()
                .getSharedPreferences(OverlayService.PREFS, Context.MODE_PRIVATE);
        String text = sp.getString(OverlayService.KEY_PENDING, null);
        if (text != null) {
            sp.edit().remove(OverlayService.KEY_PENDING).apply();
        }
        JSObject ret = new JSObject();
        ret.put("text", text == null ? "" : text);
        call.resolve(ret);
    }

    // ---------- 状态判定 ----------

    /**
     * 三项状态各自兜住异常。
     *
     * 任何一项炸了都要把原因带回去 —— 之前是整块抛出去，网页只拿到一个失败，
     * 于是永远停在「读取中」，用户既看不到问题也不知道该点哪。
     */
    private JSObject statusMap() {
        JSObject ret = new JSObject();
        String err = null;

        boolean overlay = false;
        try {
            overlay = overlayAllowed();
        } catch (Throwable t) {
            err = brief(t);
        }

        boolean acc = false;
        try {
            acc = accessibilityOn();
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

    private String brief(Throwable t) {
        String m = t.getMessage();
        String name = t.getClass().getSimpleName();
        if (m == null || m.isEmpty()) return name;
        return name + ": " + (m.length() > 70 ? m.substring(0, 70) : m);
    }

    private boolean overlayAllowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(getContext());
    }

    /**
     * 无障碍是否已开。
     *
     * 先看进程里有没有活着的实例（最准），再看系统里登记的名单 ——
     * 有时服务被系统断开但名单还在，这时用户点球会没反应，所以以实例为准。
     */
    private boolean accessibilityOn() {
        if (ScreenCaptureService.isReady()) return true;
        Context ctx = getContext();
        String enabled = Settings.Secure.getString(ctx.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        String target = ctx.getPackageName() + "/" + ScreenCaptureService.class.getName();
        return enabled.contains(target);
    }
}
