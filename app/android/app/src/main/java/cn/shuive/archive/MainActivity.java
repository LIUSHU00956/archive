package cn.shuive.archive;

import com.getcapacitor.BridgeActivity;

/**
 * 插件不用手动 registerPlugin：cap sync 会生成
 * assets/capacitor.plugins.json，BridgeActivity 按它自动加载。
 */
public class MainActivity extends BridgeActivity {}
