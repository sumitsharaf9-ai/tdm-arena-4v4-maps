package com.tdmarena.game;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.Display;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

/**
 * High-frequency native Android hardware gyroscope accumulator for PUBG-style zero-lag aiming.
 * Integrates Sensor.TYPE_GYROSCOPE at hardware rate on the sensor thread and exposes atomic
 * per-frame deltas (dYawRad, dPitchRad) mapped to the current Display rotation.
 */
public final class GyroBridge implements SensorEventListener {
    private final SensorManager sensorManager;
    private final WindowManager windowManager;
    private final Context uiContext;
    private Sensor gyroSensor;

    private final Object lock = new Object();
    private boolean registered = false;
    private boolean active = true;
    private long lastTsNs = 0L;

    private double accumYawRad = 0.0;
    private double accumPitchRad = 0.0;
    private double biasX = 0.0;
    private double biasY = 0.0;
    private double biasZ = 0.0;

    public GyroBridge(Context context) {
        this.uiContext = context;
        Context app = context.getApplicationContext();
        this.sensorManager = (SensorManager) app.getSystemService(Context.SENSOR_SERVICE);
        this.windowManager = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
        if (this.sensorManager != null) {
            this.gyroSensor = this.sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        }
        registerIfNeeded();
    }

    private void registerIfNeeded() {
        if (!registered && active && sensorManager != null && gyroSensor != null) {
            lastTsNs = 0L;
            int rate = SensorManager.SENSOR_DELAY_GAME;
            registered = sensorManager.registerListener(this, gyroSensor, rate);
        }
    }

    private void unregisterIfNeeded() {
        if (registered && sensorManager != null) {
            sensorManager.unregisterListener(this);
            registered = false;
        }
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return gyroSensor != null;
    }

    @JavascriptInterface
    public void setActive(boolean enabled) {
        synchronized (lock) {
            this.active = enabled;
            if (enabled) {
                accumYawRad = 0.0;
                accumPitchRad = 0.0;
                lastTsNs = 0L;
                registerIfNeeded();
            } else {
                unregisterIfNeeded();
            }
        }
    }

    @JavascriptInterface
    public void calibrate() {
        synchronized (lock) {
            accumYawRad = 0.0;
            accumPitchRad = 0.0;
            biasX = 0.0;
            biasY = 0.0;
            biasZ = 0.0;
            lastTsNs = 0L;
        }
    }

    @JavascriptInterface
    public String consumeDelta() {
        synchronized (lock) {
            double y = accumYawRad;
            double p = accumPitchRad;
            accumYawRad = 0.0;
            accumPitchRad = 0.0;
            return y + "," + p;
        }
    }

    @SuppressWarnings("deprecation")
    private int getScreenRotation() {
        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R && uiContext != null) {
                Display d = uiContext.getDisplay();
                if (d != null) return d.getRotation();
            }
            if (windowManager != null) {
                Display d = windowManager.getDefaultDisplay();
                if (d != null) return d.getRotation();
            }
        } catch (Throwable ignored) {}
        return Surface.ROTATION_90;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!active || event == null || event.values == null || event.values.length < 3) return;

        long ts = event.timestamp;
        if (lastTsNs == 0L) {
            lastTsNs = ts;
            return;
        }
        double dt = (ts - lastTsNs) * 1e-9;
        lastTsNs = ts;
        if (dt <= 0.0 || dt > 0.08) return;

        float rawX = event.values[0];
        float rawY = event.values[1];
        float rawZ = event.values[2];

        // Adaptive stationary micro-drift bias cancellation (< ~1.4 deg/s)
        synchronized (lock) {
            if (Math.abs(rawX - biasX) < 0.025 && Math.abs(rawY - biasY) < 0.025 && Math.abs(rawZ - biasZ) < 0.025) {
                biasX = biasX * 0.97 + rawX * 0.03;
                biasY = biasY * 0.97 + rawY * 0.03;
                biasZ = biasZ * 0.97 + rawZ * 0.03;
            }
            double wx = rawX - biasX;
            double wy = rawY - biasY;

            // Subtle noise gate (0.005 rad/s ~ 0.28 deg/s) while keeping tiny micro-aim fluid
            if (Math.abs(wx) < 0.005) wx = 0.0;
            if (Math.abs(wy) < 0.005) wy = 0.0;

            int rot = getScreenRotation();

            double yawRate;
            double pitchRate;
            if (rot == Surface.ROTATION_90) {
                yawRate = wx;
                pitchRate = -wy;
            } else if (rot == Surface.ROTATION_270) {
                yawRate = -wx;
                pitchRate = wy;
            } else if (rot == Surface.ROTATION_180) {
                yawRate = -wy;
                pitchRate = -wx;
            } else {
                yawRate = wy;
                pitchRate = wx;
            }

            accumYawRad += yawRate * dt;
            accumPitchRad += pitchRate * dt;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    public void destroy() {
        setActive(false);
    }
}
