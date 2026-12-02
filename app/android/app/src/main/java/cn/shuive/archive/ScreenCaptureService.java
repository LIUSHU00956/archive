package cn.shuive.archive;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Bitmap;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.view.Display;
import android.view.accessibility.AccessibilityEvent;

import androidx.annotation.RequiresApi;

/**
 * 只做一件事：截屏。
 *
 * 为什么不用 MediaProjection（录屏授权）：
 * 那个方案要么状态栏一直挂着「正在投放」，要么每截一次弹一次系统确认框 ——
 * targetSdk 34 之后，一次授权只能对应一次会话，会话一被回收就得重新点。
 * 无障碍的 takeScreenshot() 没有这些副作用，点一下拿一张图，用完就完。
 *
 * 代价是用户要手动开「无障碍」权限，这个只能他自己去系统设置里点。
 */
public class ScreenCaptureService extends AccessibilityService {

    /** 截屏是异步的，结果从系统回调里出来 */
    public interface ShotCallback {
        void done(Bitmap bmp, String error);
    }

    private static volatile ScreenCaptureService instance;

    public static boolean isReady() {
        return instance != null;
    }

    /**
     * 必须在主线程调用：takeScreenshot 的回调走主线程 Executor。
     */
    public static void capture(ShotCallback cb) {
        ScreenCaptureService svc = instance;
        if (svc == null) {
            cb.done(null, "无障碍服务没连上");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            cb.done(null, "需要 Android 11 以上");
            return;
        }
        Shot.take(svc, cb);
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public boolean onUnbind(android.content.Intent intent) {
        instance = null;
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // 不关心界面事件，只要截屏能力
    }

    @Override
    public void onInterrupt() {
    }

    /**
     * API 30 的截图实现单独关一层类里。
     * 低版本机器上这个类不会被加载，也就不会去解析 HardwareBuffer 这些新类型。
     */
    @RequiresApi(Build.VERSION_CODES.R)
    private static final class Shot {
        static void take(AccessibilityService svc, ShotCallback cb) {
            svc.takeScreenshot(
                    Display.DEFAULT_DISPLAY,
                    svc.getMainExecutor(),
                    new AccessibilityService.TakeScreenshotCallback() {
                        @Override
                        public void onSuccess(AccessibilityService.ScreenshotResult result) {
                            Bitmap copy = null;
                            HardwareBuffer buffer = result.getHardwareBuffer();
                            try {
                                Bitmap hw = Bitmap.wrapHardwareBuffer(buffer, result.getColorSpace());
                                // wrap 出来的图是硬件缓冲，进程一放手就没了，必须拷一份
                                if (hw != null) copy = hw.copy(Bitmap.Config.ARGB_8888, false);
                            } catch (Exception e) {
                                cb.done(null, e.getClass().getSimpleName());
                                return;
                            } finally {
                                buffer.close();
                            }
                            cb.done(copy, copy == null ? "拿到的是空图" : null);
                        }

                        @Override
                        public void onFailure(int errorCode) {
                            cb.done(null, "系统拒绝截图（码 " + errorCode + "）");
                        }
                    });
        }
    }
}
