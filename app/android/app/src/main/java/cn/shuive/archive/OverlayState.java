package cn.shuive.archive;

/**
 * 球到底活着没。
 *
 * 单独拎一个极轻的类出来，是为了让「查状态」这个动作不去加载整个 OverlayService：
 * 那个类里有 ML Kit 的识别器、悬浮窗、前台服务，任何一个环节在用户机器上出问题，
 * 都不该连带把「设置页能不能显示状态」也拖死 —— 否则页面只会卡在「读取中」。
 */
final class OverlayState {

    static volatile boolean running = false;

    /** 上次启动失败的原因，给设置页显示，省得用户只看到一个不动的「读取中」 */
    static volatile String lastError = null;

    private OverlayState() {
    }
}
