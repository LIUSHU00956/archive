import type { CapacitorConfig } from "@capacitor/cli";

/**
 * 安卓壳配置。webDir 指向 vite 产物，所以 APK 里带的是打包好的前端，
 * 不依赖线上站点；数据照样直连 Supabase（WebView 里 https 请求正常）。
 */
const config: CapacitorConfig = {
  appId: "cn.shuive.archive",
  appName: "Archive",
  webDir: "dist",
  android: {
    // 网页里用 <a href> 打开的外链交给系统浏览器，不要在 WebView 里跑
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      // 自己画一张米白底 + 山峰，别用默认白屏
      launchShowDuration: 600,
      backgroundColor: "#fbfbfaff",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      // 必须等于网页 --surface（浅色 #ffffff / 深色 #111114），
      // 否则手机上中间白、上下灰。深色由 native.ts 在 JS 侧切换
      style: "LIGHT",
      backgroundColor: "#ffffff",
      overlaysWebView: false,
    },
  },
};

export default config;
