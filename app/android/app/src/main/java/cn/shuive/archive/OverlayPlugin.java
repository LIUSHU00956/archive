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
        call.resolve(statusMap());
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

    private JSObject statusMap() {
        JSObject ret = new JSObject();
        ret.put("overlay", overlayAllowed());
        ret.put("accessibility", accessibilityOn());
        ret.put("running", OverlayService.running);
        return ret;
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
