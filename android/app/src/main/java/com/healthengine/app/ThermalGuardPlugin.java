package com.healthengine.app;

import android.content.Context;
import android.os.Build;
import android.os.PowerManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * ThermalGuard — нативный доступ к PowerManager.getCurrentThermalStatus() (API 29+)
 * для Live VBT / Thermal & Live Power Guard: при MODERATE+ инференс 20 FPS, 3D на паузе.
 */
@CapacitorPlugin(name = "ThermalGuard")
public class ThermalGuardPlugin extends Plugin {
    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        String status = "NONE";
        int raw = -1;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    raw = pm.getCurrentThermalStatus();
                    if (raw == PowerManager.THERMAL_STATUS_LIGHT) status = "LIGHT";
                    else if (raw == PowerManager.THERMAL_STATUS_MODERATE) status = "MODERATE";
                    else if (raw == PowerManager.THERMAL_STATUS_SEVERE) status = "SEVERE";
                    else if (raw == PowerManager.THERMAL_STATUS_CRITICAL) status = "CRITICAL";
                    else if (raw == PowerManager.THERMAL_STATUS_EMERGENCY) status = "SHUTDOWN";
                    else if (raw == PowerManager.THERMAL_STATUS_SHUTDOWN) status = "SHUTDOWN";
                }
            }
        } catch (Throwable ignored) {
            /* статус недоступен — JS использует латентностный guard */
        }
        ret.put("status", status);
        ret.put("raw", raw);
        ret.put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q);
        call.resolve(ret);
    }
}
