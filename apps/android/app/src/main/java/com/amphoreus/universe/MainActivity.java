package com.amphoreus.universe;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {

    private static final String PORTAL_URL = "https://amphoreus-site.vercel.app/";
    private static final List<String> INTERNAL_HOSTS = Arrays.asList(
            "amphoreus-site.vercel.app",
            "discord.com",
            "discordapp.com",
            "accounts.google.com",
            "gstatic.com",
            "appleid.apple.com",
            "challenges.cloudflare.com",
            "hcaptcha.com"
    );

    private WebView webView;
    private ProgressBar topProgressBar;
    private LinearLayout splashOverlay;
    private LinearLayout offlineOverlay;
    private TextView offlineMessage;

    private ValueCallback<Uri[]> pendingFileCallback;
    private boolean mainFrameFailed = false;
    private boolean firstPaintDone = false;
    private long lastBackPressAt = 0L;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (pendingFileCallback == null) return;
                Uri[] results = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    results = WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), data);
                    if (results == null) {
                        if (data.getClipData() != null) {
                            ClipData clip = data.getClipData();
                            results = new Uri[clip.getItemCount()];
                            for (int i = 0; i < clip.getItemCount(); i++) {
                                results[i] = clip.getItemAt(i).getUri();
                            }
                        } else if (data.getData() != null) {
                            results = new Uri[]{data.getData()};
                        }
                    }
                }
                pendingFileCallback.onReceiveValue(results);
                pendingFileCallback = null;
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);

        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        View rootContainer = findViewById(R.id.rootContainer);
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (v, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        webView = findViewById(R.id.amphoreusWebView);
        topProgressBar = findViewById(R.id.topProgressBar);
        splashOverlay = findViewById(R.id.splashOverlay);
        offlineOverlay = findViewById(R.id.offlineOverlay);
        offlineMessage = findViewById(R.id.offlineMessage);
        Button retryButton = findViewById(R.id.retryButton);
        retryButton.setOnClickListener(v -> reloadPortal());

        configureWebView();
        registerBackNavigation();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            String launchUrl = resolveLaunchUrl(getIntent());
            webView.loadUrl(launchUrl);
        }
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String launchUrl = resolveLaunchUrl(intent);
        if (!PORTAL_URL.equals(launchUrl) && webView != null) {
            webView.loadUrl(launchUrl);
        }
    }

    @NonNull
    private String resolveLaunchUrl(Intent intent) {
        if (intent != null && intent.getData() != null) {
            String incoming = intent.getData().toString();
            if (isInternalUrl(incoming)) {
                return incoming;
            }
        }
        return PORTAL_URL;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        webView.setBackgroundColor(Color.parseColor("#0D1017"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);

        String ua = settings.getUserAgentString();
        if (ua != null) {
            // Strip "; wv" marker so Discord and Google OAuth treat the embedded client normally
            ua = ua.replace("; wv)", ")")
                    .replace("; wv;", ";")
                    .replace("Version/4.0 ", "");
            settings.setUserAgentString(ua);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                openExternalUri(url);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return false;
                return routeUrl(request.getUrl().toString());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                mainFrameFailed = false;
                offlineOverlay.setVisibility(View.GONE);
                topProgressBar.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                topProgressBar.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
                if (!mainFrameFailed) {
                    offlineOverlay.setVisibility(View.GONE);
                    dismissSplash();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    mainFrameFailed = true;
                    topProgressBar.setVisibility(View.GONE);
                    dismissSplash();
                    if (error != null && error.getDescription() != null) {
                        offlineMessage.setText(getString(R.string.offline_desc));
                    }
                    offlineOverlay.setVisibility(View.VISIBLE);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                topProgressBar.setProgress(newProgress);
                if (newProgress >= 85) {
                    dismissSplash();
                }
                if (newProgress >= 100) {
                    topProgressBar.setVisibility(View.GONE);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback,
                                             FileChooserParams fileChooserParams) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                    pendingFileCallback = null;
                }
                pendingFileCallback = filePathCallback;
                try {
                    Intent chooserIntent = fileChooserParams != null
                            ? fileChooserParams.createIntent()
                            : new Intent(Intent.ACTION_GET_CONTENT).setType("image/*");
                    fileChooserLauncher.launch(
                            Intent.createChooser(chooserIntent, getString(R.string.chooser_image_title)));
                    return true;
                } catch (ActivityNotFoundException e) {
                    pendingFileCallback.onReceiveValue(null);
                    pendingFileCallback = null;
                    return false;
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture,
                                          Message resultMsg) {
                if (resultMsg == null) return false;
                WebView transportView = new WebView(MainActivity.this);
                transportView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView childView, WebResourceRequest request) {
                        if (request == null || request.getUrl() == null) return true;
                        String targetUrl = request.getUrl().toString();
                        if (isInternalUrl(targetUrl)) {
                            webView.loadUrl(targetUrl);
                        } else {
                            openExternalUri(targetUrl);
                        }
                        childView.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(transportView);
                resultMsg.sendToTarget();
                return true;
            }
        });
    }

    private boolean routeUrl(String url) {
        if (url == null || url.isEmpty()) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        if (lower.startsWith("http://") || lower.startsWith("https://")) {
            if (isInternalUrl(url)) {
                return false;
            }
            openExternalUri(url);
            return true;
        }
        openExternalUri(url);
        return true;
    }

    private boolean isInternalUrl(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        String host = uri.getHost();
        if (host == null) return false;
        String lowerHost = host.toLowerCase(Locale.ROOT);
        if ("discord.gg".equals(lowerHost) || lowerHost.endsWith(".discord.gg")) {
            return false;
        }
        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
        if ("discord.com".equals(lowerHost) && path.startsWith("/invite/")) {
            return false;
        }
        for (String allowed : INTERNAL_HOSTS) {
            if (lowerHost.equals(allowed) || lowerHost.endsWith("." + allowed)) {
                return true;
            }
        }
        return false;
    }

    private void openExternalUri(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "Tidak ada aplikasi untuk membuka tautan ini.", Toast.LENGTH_SHORT).show();
        }
    }

    private void dismissSplash() {
        if (firstPaintDone || splashOverlay.getVisibility() != View.VISIBLE) return;
        firstPaintDone = true;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(220)
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    private void reloadPortal() {
        mainFrameFailed = false;
        offlineOverlay.setVisibility(View.GONE);
        String current = webView.getUrl();
        if (current == null || current.isEmpty() || "about:blank".equals(current)) {
            webView.loadUrl(PORTAL_URL);
        } else {
            webView.reload();
        }
    }

    private void registerBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressAt < 2000L) {
                    finish();
                } else {
                    lastBackPressAt = now;
                    Toast.makeText(MainActivity.this, R.string.back_exit_hint, Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
