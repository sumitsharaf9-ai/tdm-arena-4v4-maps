package com.arenazero.game;

import android.os.Bundle;
import android.view.WindowManager;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Arena Zero host activity.
 *
 * - Registers the on-device LAN relay plugin before the bridge starts.
 * - Keeps the screen awake during matches (a game should never dim mid-round).
 * - Uses an edge-to-edge, immersive layout so the arena uses every pixel and
 *   the system bars cannot be touched by accident while aiming.
 * - Landscape-only orientation is declared in AndroidManifest.xml.
 */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LanServerPlugin.class);
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setSystemBarsBehavior(
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }
        } catch (Throwable ignored) {
            // Immersive mode is a nicety; the game still runs if a device refuses it.
        }
    }
}
