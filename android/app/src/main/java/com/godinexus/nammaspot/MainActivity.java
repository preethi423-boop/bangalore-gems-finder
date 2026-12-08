package com.godinexus.nammaspot;

import android.Manifest;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int LOCATION_PERMISSION_REQUEST_CODE = 1001;
    private static final String STATE_REQUESTED_LOCATION = "requested_location_on_launch";
    private static final String DEFAULT_APP_ORIGIN = "https://godinexus.com/";

    private boolean hasRequestedLocationOnLaunch = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            hasRequestedLocationOnLaunch = savedInstanceState.getBoolean(
                STATE_REQUESTED_LOCATION,
                false
            );
        }
    }

    @Override
    public void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean(STATE_REQUESTED_LOCATION, hasRequestedLocationOnLaunch);
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.getSettings().setTextZoom(90);
            webView.getSettings().setGeolocationEnabled(true);
        }
        syncGeolocationPermissionsAndRequestIfNeeded();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == LOCATION_PERMISSION_REQUEST_CODE) {
            syncWebViewGeolocationOrigin(hasLocationPermission());
        }
    }

    private boolean hasLocationPermission() {
        boolean fineGranted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        boolean coarseGranted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        return fineGranted || coarseGranted;
    }

    private String getAppOrigin() {
        String serverUrl = (this.bridge != null) ? this.bridge.getServerUrl() : null;
        if (serverUrl != null && !serverUrl.trim().isEmpty()) {
            Uri parsed = Uri.parse(serverUrl.trim());
            String scheme = parsed.getScheme();
            String authority = parsed.getEncodedAuthority();
            if (scheme != null && authority != null && !authority.isEmpty()) {
                return scheme + "://" + authority + "/";
            }
        }
        return DEFAULT_APP_ORIGIN;
    }

    private void syncWebViewGeolocationOrigin(boolean granted) {
        if (this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }
        String origin = getAppOrigin();
        GeolocationPermissions geoPermissions = GeolocationPermissions.getInstance();
        if (granted) {
            geoPermissions.allow(origin);
        } else {
            geoPermissions.clear(origin);
        }
    }

    private void syncGeolocationPermissionsAndRequestIfNeeded() {
        if (hasLocationPermission()) {
            syncWebViewGeolocationOrigin(true);
            return;
        }

        syncWebViewGeolocationOrigin(false);
        if (!hasRequestedLocationOnLaunch) {
            hasRequestedLocationOnLaunch = true;
            ActivityCompat.requestPermissions(
                this,
                new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                },
                LOCATION_PERMISSION_REQUEST_CODE
            );
        }
    }
}
