package ke.kabete.loanmaster;

import android.app.Activity;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.print.PrintManager;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.util.Collections;

/** Local assets only. No external navigation, file URLs, JS bridge or disk sessions. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final long BACKGROUND_LIMIT_MS = 60_000L;
    private FrameLayout hostView;
    private WebView web;
    private boolean demo;
    private long stoppedAt;

    @Override protected void onCreate(Bundle saved) {
        // WebView derives prefers-color-scheme from the host Activity's theme.
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
        if (dark) setTheme(android.R.style.Theme_Material_NoActionBar);
        super.onCreate(saved);
        demo = getPackageName().endsWith(".demo");
        if (!demo) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        hostView = new FrameLayout(this);
        hostView.setBackgroundColor(dark ? 0xff0c1b28 : 0xffffffff);
        web = new WebView(this) {
            @Override public InputConnection onCreateInputConnection(EditorInfo info) {
                InputConnection connection = super.onCreateInputConnection(info);
                info.imeOptions |= EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING;
                return connection;
            }
        };
        web.setSaveEnabled(false);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if (Build.VERSION.SDK_INT >= 29) {
            web.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        }
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptCookie(false);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            // Inset the WebView's viewport itself. Padding a WebView can leave
            // position:fixed controls underneath gesture bars and the IME.
            hostView.setOnApplyWindowInsetsListener((view,insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                    | WindowInsets.Type.mandatorySystemGestures());
                view.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (req.isForMainFrame() && req.getUrl().toString().equals("https://" + HOST + "/print")) {
                    // A queued print request must not survive hiding or signing out.
                    view.evaluateJavascript("!!(document.querySelector('#statement') && " +
                        "document.querySelector('[data-go=print]:enabled'))", result -> {
                        if (!"true".equals(result) || isFinishing() || isDestroyed()) return;
                        PrintManager manager = getSystemService(PrintManager.class);
                        if (manager != null) manager.print("Member statement",
                            view.createPrintDocumentAdapter("Member statement"), null);
                    });
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                // loadDataWithBaseURL starts with a data: document. Let WebView
                // read its embedded HTML and icon without a network request.
                if (demo) return "data".equals(uri.getScheme()) ? null : denied();
                if (!"https".equals(uri.getScheme())) return denied();
                String host = uri.getAuthority();
                if (("firestore.googleapis.com".equals(host) ||
                      "identitytoolkit.googleapis.com".equals(host)) && !req.isForMainFrame()) return null;
                String path = uri.getPath();
                if (!HOST.equals(host) || path == null || !path.matches("/[a-z0-9-]+[.][a-z]+")) return denied();
                String mime;
                switch (path.substring(path.lastIndexOf('.')+1)) {
                    case "js": mime="application/javascript"; break;
                    case "css": mime="text/css"; break;
                    case "svg": mime="image/svg+xml"; break;
                    case "png": mime="image/png"; break;
                    case "webmanifest": mime="application/manifest+json"; break;
                    case "json": mime="application/json"; break;
                    case "html": mime="text/html"; break;
                    default: return denied();
                }
                try {
                    return new WebResourceResponse(mime,"UTF-8",200,"OK",
                        Collections.singletonMap("Cache-Control","no-store"),getAssets().open(path.substring(1)));
                } catch (IOException e) { return denied(); }
            }
            private WebResourceResponse denied() {
                return new WebResourceResponse("text/plain","UTF-8",404,"Not found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        hostView.addView(web);
        setContentView(hostView);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::portalBack);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            int lightBars = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : lightBars, lightBars);
        }
        if (demo) {
            // No INTERNET permission. Render one embedded page without requests.
            try (InputStream in = getAssets().open("LoanMaster-Demo.html")) {
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n=in.read(buf))!=-1) bytes.write(buf,0,n);
                web.loadDataWithBaseURL("https://" + HOST + "/", bytes.toString("UTF-8"),
                    "text/html","UTF-8",null);
            } catch (IOException e) { throw new IllegalStateException("Missing demo",e); }
        } else {
            web.loadUrl("https://" + HOST + "/index.html");
        }
    }
    @Override protected void onStart() {
        super.onStart();
        // The JS clock may have been suspended. Discard the entire live
        // renderer before it can display the old account on a late return.
        if (stoppedAt != 0 && SystemClock.elapsedRealtime() - stoppedAt >= BACKGROUND_LIMIT_MS) {
            web.setVisibility(View.INVISIBLE);
            recreate();
        }
        stoppedAt = 0;
    }
    @Override protected void onResume() {
        super.onResume();
        web.onResume();
    }
    @Override protected void onPause() {
        web.onPause();
        super.onPause();
    }
    @Override protected void onStop() {
        if (!demo) stoppedAt = SystemClock.elapsedRealtime();
        super.onStop();
    }
    private void portalBack() {
        web.evaluateJavascript("typeof window.portalBack === 'function' && window.portalBack()", result -> {
            if (!"true".equals(result) && !isFinishing() && !isDestroyed()) moveTaskToBack(true);
        });
    }
    @Override public void onBackPressed() { portalBack(); }
    @Override protected void onDestroy() {
        web.stopLoading();
        hostView.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
