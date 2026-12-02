package cn.shuive.archive;

import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 网页和原生之间的开关面板。
 *
 * 网页只关心三件事：现在是什么状态、帮我打开、把刚才截到的东西给我。
 * 具体怎么判断权限、怎么起服务都在 OverlayOps 里，这里只负责把调用转过去 ——
 * 同样的四个方法在 ChromePlugin 上也挂了一份，桥不通时可以换条路走。
 */
@CapacitorPlugin(name = "Overlay")
public class OverlayPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(OverlayOps.status(getContext()));
    }

    @PluginMethod
    public void enable(PluginCall call) {
        if (getActivity() == null) {
            call.reject("App 不在前台，先回到 App 里再点一次");
            return;
        }
        OverlayOps.enable(getActivity(), call);
    }

    @PluginMethod
    public void disable(PluginCall call) {
        OverlayOps.disable(getContext(), call);
    }

    @PluginMethod
    public void consume(PluginCall call) {
        call.resolve(OverlayOps.consume(getContext()));
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        OverlayOps.openOverlaySettings(getContext());
        call.resolve();
    }

    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        OverlayOps.openAccessibilitySettings(getContext());
        call.resolve();
    }
}
