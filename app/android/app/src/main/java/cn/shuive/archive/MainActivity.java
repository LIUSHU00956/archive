package cn.shuive.archive;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

/**
 * npm 里的 Capacitor 插件由 cap sync 写进 assets/capacitor.plugins.json 自动加载，
 * 项目自己写的 ChromePlugin 不在这份清单里，必须手动注册。
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ChromePlugin.class);
        registerPlugin(OverlayPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
