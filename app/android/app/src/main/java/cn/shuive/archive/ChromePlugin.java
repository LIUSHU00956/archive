package cn.shuive.archive;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.Window;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * App 里的深色是网页内的开关（archive.theme），不跟随系统夜间模式，
 * 所以 styles.xml 里的 values-night 追不上——深色页面配白色导航栏就是这么来的。
 *
 * StatusBar 插件只管顶部，底部没有对应能力，这里补一个最小方法。
 *
 * 另外还有一个同样表现、但成因不同的白边：新系统会把导航栏做成透明，
 * 位置透出来的是窗口底色。所以这里连窗口底色一起刷，两条路都堵掉。
 */
@CapacitorPlugin(name = "Chrome")
public class ChromePlugin extends Plugin {

    @PluginMethod
    public void setNavigationBar(PluginCall call) {
        final String color = call.getString("color", "#ffffff");
        // 浅色背景要深色图标，所以这里传的是「图标是否该深」
        final boolean darkIcons = call.getBoolean("darkIcons", true);

        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                final int barColor = Color.parseColor(color);

                window.setNavigationBarColor(barColor);

                /**
                 * 窗口底色也刷成同一个颜色。
                 *
                 * Android 15 起系统可以让导航栏变透明，targetSdk 35+ 更是直接忽略
                 * setNavigationBarColor；Android 16 对所有应用强制 edge-to-edge。
                 * 那之后导航栏位置透出来的是「窗口底色」，主题里没设窗口底色时
                 * 就是系统白 —— 深色模式下底部一条白边，改多少次导航栏颜色都没用。
                 */
                window.setBackgroundDrawable(new ColorDrawable(barColor));

                /**
                 * 最后一层：WebView 自己的画布底色。
                 *
                 * 从 Android 15 起系统会把页面铺到手势条底下，Chromium 又把
                 * 那条安全区从「布局视口」里让出去 —— 于是屏幕最底下那一条
                 * 不属于网页，也不属于系统导航栏（导航栏已经透明了），
                 * 而是 WebView 漏出来的画布，默认纯白。深色模式下怎么改
                 * 导航栏颜色都没反应，因为那块像素压根不是导航栏。
                 *
                 * 跟着主题一起刷，这条白边才彻底消失；顺带让冷启动那半秒
                 * 的白闪也变成当前主题的底色。
                 */
                WebView webView = getBridge().getWebView();
                if (webView != null) {
                    webView.setBackgroundColor(barColor);
                }

                // 系统会给导航栏叠一层半透明遮罩，跟主题色叠出来是另一个色，关掉
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.setNavigationBarContrastEnforced(false);
                    window.setStatusBarContrastEnforced(false);
                }

                // 导航栏图标的明暗从 API 26 起才可调；低版本保持系统默认
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    window.setNavigationBarDividerColor(barColor);
                    WindowCompat.getInsetsController(window, window.getDecorView())
                            .setAppearanceLightNavigationBars(darkIcons);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("设置导航栏失败: " + e.getMessage());
            }
        });
    }

    // ---------- 取屏球的备用通道 ----------
    //
    // 取屏能力本来在 Overlay 插件里，但它要多一层 WebView 桥：桥不通时网页那边
    // 拿到的是一个永远不 resolve 的 Promise，用户看到的就是「点了没反应」。
    // Chrome 这个插件一直在用（状态栏就是它），所以同样的能力在这里再挂一份，
    // 网页两条路一起喊，谁先答上用谁。

    @PluginMethod
    public void overlayStatus(PluginCall call) {
        call.resolve(OverlayOps.status(getContext()));
    }

    @PluginMethod
    public void overlayEnable(PluginCall call) {
        if (getActivity() == null) {
            call.reject("App 不在前台，先回到 App 里再点一次");
            return;
        }
        OverlayOps.enable(getActivity(), call);
    }

    @PluginMethod
    public void overlayDisable(PluginCall call) {
        OverlayOps.disable(getContext(), call);
    }

    @PluginMethod
    public void overlayConsume(PluginCall call) {
        call.resolve(OverlayOps.consume(getContext()));
    }
}
