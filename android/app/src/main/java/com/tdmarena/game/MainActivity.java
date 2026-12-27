package com.tdmarena.game;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private HotspotBridge hotspotBridge;
    private GyroBridge gyroBridge;
    private boolean immersiveFullscreen = true;

    private final class DisplayBridge {
        @JavascriptInterface
        public void enterFullscreen() {
            runOnUiThread(() -> applyImmersiveFullscreen(true));
        }

        @JavascriptInterface
        public void exitFullscreen() {
            runOnUiThread(() -> applyImmersiveFullscreen(false));
        }

        @JavascriptInterface
        public boolean isFullscreen() {
            return immersiveFullscreen;
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveFullscreen(boolean enable) {
        immersiveFullscreen = enable;
        Window window = getWindow();
        if (window == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = enable
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
            window.setAttributes(lp);
        }

        if (enable) {
            window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(!enable);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                if (enable) {
                    controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                }
            }
        } else {
            View decor = window.getDecorView();
            if (decor != null) {
                if (enable) {
                    decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                    );
                } else {
                    decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                }
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyImmersiveFullscreen(immersiveFullscreen);
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            hotspotBridge = new HotspotBridge(this, webView);
            gyroBridge = new GyroBridge(this);
            webView.addJavascriptInterface(hotspotBridge, "AndroidHotspot");
            webView.addJavascriptInterface(gyroBridge, "AndroidGyro");
            webView.addJavascriptInterface(new DisplayBridge(), "AndroidDisplay");
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveFullscreen(immersiveFullscreen);
        if (gyroBridge != null) {
            gyroBridge.setActive(true);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && immersiveFullscreen) {
            applyImmersiveFullscreen(true);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (immersiveFullscreen) {
            applyImmersiveFullscreen(true);
        }
    }

    @Override
    public void onPause() {
        if (gyroBridge != null) {
            gyroBridge.setActive(false);
        }
        super.onPause();
    }

    @Override
    public void onDestroy() {
        if (hotspotBridge != null) {
            hotspotBridge.destroy();
        }
        if (gyroBridge != null) {
            gyroBridge.destroy();
        }
        super.onDestroy();
    }
}
