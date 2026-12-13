package ke.kabete.loanmaster;

import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintManager;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.*;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.util.Collections;

/** Local assets only. No external navigation, file URLs, JS bridge or disk sessions. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (!getPackageName().endsWith(".demo")) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        web = new WebView(this);
        web.setSaveEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptCookie(false);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            web.setOnApplyWindowInsetsListener((view,insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (req.isForMainFrame() && req.getUrl().toString().equals("https://" + HOST + "/print")) {
                    PrintManager manager = getSystemService(PrintManager.class);
                    if (manager != null) manager.print("Member statement",
                        view.createPrintDocumentAdapter("Member statement"), null);
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                // loadDataWithBaseURL starts with a data: document. Let WebView
                // read its embedded HTML and icon without a network request.
                if (getPackageName().endsWith(".demo") && "data".equals(uri.getScheme())) return null;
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
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::portalBack);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().getInsetsController().setSystemBarsAppearance(
                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        if (getPackageName().endsWith(".demo")) {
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
    private void portalBack() {
        web.evaluateJavascript("typeof window.portalBack === 'function' && window.portalBack()", result -> {
            if (!"true".equals(result) && !isFinishing() && !isDestroyed()) moveTaskToBack(true);
        });
    }
    @Override public void onBackPressed() { portalBack(); }
    @Override protected void onDestroy() {
        web.stopLoading();
        web.destroy();
        super.onDestroy();
    }
}
