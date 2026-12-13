package ke.kabete.loanmaster;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.webkit.WebView;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Compiled only for a disposable emulator test build. Check the rendered
 * page directly because WebView accessibility nodes vary across system images. */
public final class PortalSmoke extends Instrumentation {
    private WebView web;
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        start();
    }
    private String js(String code) throws Exception {
        ArrayBlockingQueue<String> result=new ArrayBlockingQueue<>(1);
        runOnMainSync(() -> web.evaluateJavascript(code, value -> result.offer(value)));
        String answer=result.poll(6,TimeUnit.SECONDS);
        if (answer==null) throw new AssertionError("No WebView response");
        return answer;
    }
    private void expect(String label) throws Exception {
        String visible="";
        for(int i=0;i<32;i++) {
            visible=js("document.body && document.body.innerText");
            if(visible.contains(label)) return;
            SystemClock.sleep(300);
        }
        throw new AssertionError("Expected "+label+" in "+visible);
    }
    private void tap(String page) throws Exception {
        js("document.querySelector('[data-go="+page+"]').click()");
        SystemClock.sleep(400);
    }
    @Override public void onStart() {
        Bundle results=new Bundle();
        try {
            Activity activity=startActivitySync(new Intent(getTargetContext(),MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(() -> web=(WebView)((ViewGroup)activity.findViewById(android.R.id.content)).getChildAt(0));
            expect("Explore demo account");
            SystemClock.sleep(1000);
            tap("demo");
            expect("Amani");
            expect("185,000");
            if(!"true".equals(js("document.documentElement.scrollWidth<=window.innerWidth"))) {
                throw new AssertionError("Horizontal overflow");
            }
            SystemClock.sleep(3000);
            tap("savings");expect("Opening balance");
            tap("entry");expect("Balance at end of day");
            js("window.portalBack()");
            expect("Opening balance");
            js("window.portalBack()");
            expect("Hello, Amani");
            tap("loans");expect("57,500");expect("50,000");
            tap("activity");expect("entries");
            tap("account");expect("Amani Kamau");
            tap("statement");expect("Posted transactions");
            tap("privacy");expect("Reveal balances");
            tap("privacy");tap("account");tap("switch");expect("9,500.25");
            tap("loans");expect("No active loans.");
            tap("account");tap("logout");expect("Explore demo account");
            results.putString("portal","passed");
            finish(Activity.RESULT_OK,results);
        } catch(Throwable e) {
            results.putString("failure",e.toString());
            finish(Activity.RESULT_CANCELED,results);
        }
    }
}
