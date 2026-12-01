package cn.shuive.archive;

import android.graphics.Color;
import android.os.Build;
import android.view.Window;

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
                window.setNavigationBarColor(Color.parseColor(color));

                // 导航栏图标的明暗从 API 26 起才可调；低版本保持系统默认
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    window.setNavigationBarDividerColor(Color.parseColor(color));
                    WindowCompat.getInsetsController(window, window.getDecorView())
                            .setAppearanceLightNavigationBars(darkIcons);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("设置导航栏失败: " + e.getMessage());
            }
        });
    }
}
