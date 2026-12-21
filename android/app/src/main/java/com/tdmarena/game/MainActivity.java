package com.tdmarena.game;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private HotspotBridge hotspotBridge;
    private GyroBridge gyroBridge;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            hotspotBridge = new HotspotBridge(this, webView);
            gyroBridge = new GyroBridge(this);
            webView.addJavascriptInterface(hotspotBridge, "AndroidHotspot");
            webView.addJavascriptInterface(gyroBridge, "AndroidGyro");
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (gyroBridge != null) {
            gyroBridge.setActive(true);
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
