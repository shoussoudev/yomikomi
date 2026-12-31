package dev.shoussou.yomikomi;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the Yomikomi page from the app's own files, and gives it what a browser cannot: buttons, files, full screen. */
public class MainActivity extends Activity {
    static final String HOST = "yomikomi.app.internal", HOME = "https://" + HOST + "/index.html";
    static final int OLDEST = 103, PICK = 1, SAVE = 2, FOLDER = 3; // the page needs Chromium 103 or newer
    private WebView web;
    private final TreeSet<String> keys = new TreeSet<>(), sticks = new TreeSet<>();
    private String sent = "", picking = "";
    private volatile Uri picked;
    private volatile List<Uri> found = new ArrayList<>();
    private byte[] saving;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xff17120f);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setUseWideViewPort(true);
        web.addJavascriptInterface(new Bridge(), "YomikomiApp");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.i("Yomikomi", m.messageLevel() + " " + m.message() + " @" + m.sourceId() + ":" + m.lineNumber()); return true; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? serve(r.getUrl()) : null; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { if (HOST.equals(r.getUrl().getHost())) return false; browse(r.getUrl()); return true; }
        });
        if (!tooOld()) web.loadUrl(HOME);
        web.requestFocus();
    }

    private boolean tooOld() {
        PackageInfo p = WebView.getCurrentWebViewPackage(); int v = 0;
        try { v = Integer.parseInt(p.versionName.split("\\.")[0]); } catch (RuntimeException e) { /* unknown */ }
        Log.i("Yomikomi", "WebView " + v);
        if (v == 0 || v >= OLDEST) return false;
        String name = p.packageName;
        new AlertDialog.Builder(this).setTitle("One update first")
            .setMessage("Yomikomi needs a newer Android System WebView (this one is version " + v + ", it needs " + OLDEST + "). Update it in the Play Store, then open Yomikomi again.")
            .setPositiveButton("Open the Play Store", (d, w) -> { browse(Uri.parse("https://play.google.com/store/apps/details?id=" + name)); finish(); })
            .setNegativeButton("Close", (d, w) -> finish()).setCancelable(false).show();
        return true;
    }

    private void browse(Uri u) { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { Toast.makeText(this, "No browser found", Toast.LENGTH_SHORT).show(); } }

    /* ---------- the page's files ---------- */
    private WebResourceResponse serve(Uri u) {
        String p = u.getPath() == null ? "" : u.getPath().substring(1);
        try {
            if (p.equals("picked")) { String n = u.getQueryParameter("i"); Uri f = n == null ? picked : found.get(Integer.parseInt(n)); if (f == null) throw new IOException("nothing picked"); return answer("application/octet-stream", getContentResolver().openInputStream(f)); }
            return answer(type(p), getAssets().open("www/" + (p.isEmpty() ? "index.html" : p.endsWith(".gz") ? p + ".bin" : p)));
        } catch (IOException | RuntimeException e) {
            Log.w("Yomikomi", "missing " + p + " " + e); return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
        }
    }
    private static WebResourceResponse answer(String type, InputStream in) { return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK", Map.of("Cache-Control", "no-cache"), in); }
    private static String type(String p) {
        switch (p.substring(p.lastIndexOf('.') + 1)) {
            case "html": return "text/html"; case "js": return "text/javascript"; case "css": return "text/css"; case "json": return "application/json";
            case "svg": return "image/svg+xml"; case "png": return "image/png"; case "wasm": return "application/wasm"; case "woff2": return "font/woff2"; case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }

    /* ---------- what the page can ask for ---------- */
    private class Bridge {
        @JavascriptInterface public void pick(String what) { runOnUiThread(() -> { picking = what; if (what.equals("folder")) { ask(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), FOLDER); return; } ask(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK); }); }
        @JavascriptInterface public void save(String name, String base64) { byte[] d = Base64.decode(base64, Base64.DEFAULT); runOnUiThread(() -> { saving = d; ask(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name), SAVE); }); }
        @JavascriptInterface public void open(String url) { Uri u = Uri.parse(url); if ("https".equals(u.getScheme())) runOnUiThread(() -> browse(u)); }
        @JavascriptInterface public void keyboard() { runOnUiThread(() -> { web.requestFocus(); getSystemService(InputMethodManager.class).showSoftInput(web, 0); }); }
        /** Reminder of word reviews at a time in milliseconds; 0 turns it off. */
        @JavascriptInterface public void remind(double at, String text) {
            Reminder.set(MainActivity.this, (long) at, text);
            if (at > 0 && android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) runOnUiThread(() -> requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 4));
        }
        @JavascriptInterface public void leave() { runOnUiThread(() -> moveTaskToBack(true)); }
    }
    private void ask(Intent i, int code) { try { startActivityForResult(i, code); } catch (ActivityNotFoundException e) { Toast.makeText(this, "No file app found", Toast.LENGTH_LONG).show(); } }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK && u != null) { picked = u; js("yomiPicked(" + JSONObject.quote(picking) + "," + JSONObject.quote(nameOf(u)) + ")"); }
        if (code == FOLDER && u != null) new Thread(() -> scan(u)).start();
        if (code == SAVE) {
            byte[] d = saving; saving = null; if (u == null || d == null) return; boolean ok = true;
            try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(d); } catch (IOException | RuntimeException e) { ok = false; }
            js("yomiSaved(" + ok + ")");
        }
    }
    /** Lists the game files of a folder and the folders inside it. */
    private void scan(Uri tree) {
        List<Uri> files = new ArrayList<>(); JSONArray list = new JSONArray(); ArrayDeque<String[]> todo = new ArrayDeque<>();
        String[] what = { DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE };
        todo.add(new String[] { DocumentsContract.getTreeDocumentId(tree), "0" });
        while (!todo.isEmpty() && files.size() < 2000) {
            String[] dir = todo.poll(); int depth = Integer.parseInt(dir[1]);
            try (Cursor c = getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir[0]), what, null, null, null)) {
                while (c != null && c.moveToNext()) {
                    String id = c.getString(0), name = c.getString(1); if (name == null) continue;
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2))) { if (depth < 5) todo.add(new String[] { id, String.valueOf(depth + 1) }); }
                    else if (name.toLowerCase(java.util.Locale.ROOT).matches(".*\\.(sfc|smc|swc|fig|nes|zip)")) { list.put(new JSONObject().put("name", name).put("size", c.getLong(3))); files.add(DocumentsContract.buildDocumentUriUsingTree(tree, id)); }
                }
            } catch (RuntimeException | JSONException e) { Log.w("Yomikomi", "folder " + e); }
        }
        found = files; runOnUiThread(() -> js("yomiFolder(" + list + ")"));
    }
    private String nameOf(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0); } catch (RuntimeException e) { /* fall through */ }
        String p = u.getLastPathSegment(); return p == null ? "game" : p.substring(p.lastIndexOf('/') + 1);
    }

    /* ---------- buttons ---------- */
    private static String button(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_BUTTON_A: return "a"; case KeyEvent.KEYCODE_BUTTON_B: return "b"; case KeyEvent.KEYCODE_BUTTON_X: return "x"; case KeyEvent.KEYCODE_BUTTON_Y: return "y";
            case KeyEvent.KEYCODE_BUTTON_L1: return "l"; case KeyEvent.KEYCODE_BUTTON_R1: return "r"; case KeyEvent.KEYCODE_BUTTON_L2: return "l2"; case KeyEvent.KEYCODE_BUTTON_R2: return "r2";
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return "l3"; case KeyEvent.KEYCODE_BUTTON_THUMBR: return "r3"; case KeyEvent.KEYCODE_BUTTON_START: return "start"; case KeyEvent.KEYCODE_BUTTON_SELECT: return "select";
            case KeyEvent.KEYCODE_BUTTON_MODE: case KeyEvent.KEYCODE_BACK: return "menu";
            case KeyEvent.KEYCODE_DPAD_UP: return "up"; case KeyEvent.KEYCODE_DPAD_DOWN: return "down"; case KeyEvent.KEYCODE_DPAD_LEFT: return "left"; case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            default: return null;
        }
    }
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        String b = button(e.getKeyCode()); if (b == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) { if (e.getRepeatCount() == 0) keys.add(b); } else if (e.getAction() == KeyEvent.ACTION_UP) keys.remove(b);
        tell(); return true;
    }
    @Override public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.getAction() != MotionEvent.ACTION_MOVE) return super.dispatchGenericMotionEvent(e);
        sticks.clear();
        float x = e.getAxisValue(MotionEvent.AXIS_X), y = e.getAxisValue(MotionEvent.AXIS_Y), hx = e.getAxisValue(MotionEvent.AXIS_HAT_X), hy = e.getAxisValue(MotionEvent.AXIS_HAT_Y), ry = e.getAxisValue(MotionEvent.AXIS_RZ);
        if (x < -.5f || hx < -.5f) sticks.add("left"); if (x > .5f || hx > .5f) sticks.add("right"); if (y < -.5f || hy < -.5f) sticks.add("up"); if (y > .5f || hy > .5f) sticks.add("down");
        if (ry < -.6f) sticks.add("older"); if (ry > .6f) sticks.add("newer");
        if (Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE)) > .4f) sticks.add("l2");
        if (Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS)) > .4f) sticks.add("r2");
        tell(); return true;
    }
    private void tell() { TreeSet<String> all = new TreeSet<>(keys); all.addAll(sticks); String now = String.join(",", all); if (!now.equals(sent)) { sent = now; js("yomiPad('" + now + "')"); } }
    private void js(String code) { web.evaluateJavascript("globalThis.yomiPad && " + code, null); }

    /* ---------- coming and going ---------- */
    @Override public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        else { keys.clear(); sticks.clear(); tell(); }
    }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
