package ar.frangaflix.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.view.View;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.IOException;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONException;
import org.json.JSONObject;

/** Contenedor TV: la lógica de catálogo y reproducción sigue siendo la misma web. */
public class MainActivity extends Activity {
    private static final int PICK_FILE = 41;
    private static final int SAVE_FILE = 42;
    private WebView web;
    private FrameLayout root;
    private LinearLayout errorPanel;
    private View fullScreen;
    private WebChromeClient.CustomViewCallback fullScreenCallback;
    private ValueCallback<Uri[]> fileChooser;
    private JavaScriptReplyProxy downloadReply;
    private OutputStream downloadStream;
    private Uri downloadUri;
    private boolean pageFailed;
    private final String origin = Uri.parse(BuildConfig.APP_URL).buildUpon().path("").build().toString();

    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,
            WindowManager.LayoutParams.FLAG_FULLSCREEN);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        setContentView(root);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.setBackgroundColor(Color.BLACK);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        // Los URI elegidos en el selector de subtítulos llevan un permiso Android individual.
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " Android TV FrangaflixTV/0.1");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Los recursos multimedia externos siguen pudiendo cargar; la navegación no sale de la app.
                return request.isForMainFrame() && !sameOrigin(request.getUrl());
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                cancelDownload();
                pageFailed = false;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (sameOrigin(Uri.parse(url)) && !pageFailed) {
                    if (errorPanel != null) root.removeView(errorPanel);
                    try (java.io.InputStream input = getAssets().open("downloads.js")) {
                        ByteArrayOutputStream script = new ByteArrayOutputStream();
                        byte[] buffer = new byte[4096];
                        int count;
                        while ((count = input.read(buffer)) != -1) script.write(buffer, 0, count);
                        web.evaluateJavascript(new String(script.toByteArray(), StandardCharsets.UTF_8), null);
                    } catch (IOException error) {
                        toast("No se pudo preparar el guardado de archivos.");
                    }
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    pageFailed = true;
                    showError("No se pudo conectar. Revisá Internet y volvé a intentar.");
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (fileChooser != null) fileChooser.onReceiveValue(null);
                fileChooser = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException error) {
                    fileChooser.onReceiveValue(null);
                    fileChooser = null;
                    toast("Instalá un selector de archivos para cargar subtítulos.");
                }
                return true;
            }
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullScreen != null) { callback.onCustomViewHidden(); return; }
                fullScreen = view;
                fullScreenCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
            }
            @Override public void onHideCustomView() { closeFullScreen(); }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "FrangaFiles", Collections.singleton(origin),
                (view, message, sourceOrigin, isMainFrame, reply) -> {
                    if (isMainFrame && sameOrigin(sourceOrigin)) receiveDownload(message.getData(), reply);
                });
        }
        if (state == null || web.restoreState(state) == null)
            web.loadUrl(BuildConfig.APP_URL + "?tv=1");
        web.requestFocus();
    }

    private boolean sameOrigin(Uri uri) {
        return "https".equals(uri.getScheme()) && uri.getHost() != null &&
            uri.getHost().equals(Uri.parse(BuildConfig.APP_URL).getHost()) &&
            (uri.getPort() == -1 || uri.getPort() == 443) && uri.getUserInfo() == null;
    }

    private void showError(String message) {
        if (errorPanel != null) root.removeView(errorPanel);
        errorPanel = new LinearLayout(this);
        errorPanel.setOrientation(LinearLayout.VERTICAL);
        errorPanel.setGravity(android.view.Gravity.CENTER);
        errorPanel.setBackgroundColor(Color.rgb(24, 24, 27));
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextColor(Color.WHITE);
        text.setTextSize(22);
        Button retry = new Button(this);
        retry.setText("Volver a intentar");
        retry.setOnClickListener(view -> web.reload());
        Button exit = new Button(this);
        exit.setText("Salir");
        exit.setOnClickListener(view -> finish());
        errorPanel.addView(text);
        errorPanel.addView(retry);
        errorPanel.addView(exit);
        root.addView(errorPanel, new FrameLayout.LayoutParams(-1, -1));
        retry.requestFocus();
    }

    private void closeFullScreen() {
        if (fullScreen == null) return;
        root.removeView(fullScreen);
        fullScreen = null;
        fullScreenCallback.onCustomViewHidden();
        fullScreenCallback = null;
        web.requestFocus();
    }

    @Override public void onBackPressed() {
        if (fullScreen != null) { closeFullScreen(); return; }
        web.evaluateJavascript("(() => { const e = new KeyboardEvent('keydown', {key:'BrowserBack'," +
            "bubbles:true,cancelable:true}); return !document.dispatchEvent(e); })()", handled -> {
                if ("true".equals(handled)) return;
                if (web.canGoBack()) web.goBack();
                else new AlertDialog.Builder(this).setMessage("¿Querés salir de Frangaflix?")
                    .setNegativeButton("Seguir viendo", null)
                    .setPositiveButton("Salir", (dialog, which) -> finish()).show();
            });
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        String key;
        switch (event.getKeyCode()) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: key = "MediaPlayPause"; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY: key = "MediaPlay"; break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: key = "MediaPause"; break;
            case KeyEvent.KEYCODE_MEDIA_REWIND: key = "MediaRewind"; break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: key = "MediaFastForward"; break;
            case KeyEvent.KEYCODE_BUTTON_A: key = "Enter"; break;
            case KeyEvent.KEYCODE_BUTTON_B:
                if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) onBackPressed();
                return true;
            default: return super.dispatchKeyEvent(event);
        }
        if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0 && web != null)
            web.evaluateJavascript("(document.activeElement || document).dispatchEvent(new KeyboardEvent('keydown'," +
                "{key:'" + key + "',bubbles:true,cancelable:true}))", null);
        // El volumen y Home siempre quedan en manos de Android.
        return true;
    }

    private void receiveDownload(String data, JavaScriptReplyProxy reply) {
        try {
            if (data == null || data.length() > 70000) { reply.postMessage("error"); return; }
            JSONObject message = new JSONObject(data);
            switch (message.getString("op")) {
                case "start":
                    if (downloadReply != null) { reply.postMessage("busy"); return; }
                    downloadReply = reply;
                    String filename = message.optString("name", "Frangaflix")
                        .replaceAll("[^\\p{L}\\p{N} ._()-]", "_");
                    filename = filename.substring(0, Math.min(120, filename.length()));
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream")
                        .putExtra(Intent.EXTRA_TITLE, filename);
                    try { startActivityForResult(intent, SAVE_FILE); }
                    catch (ActivityNotFoundException error) {
                        cancelDownload();
                        toast("Instalá un administrador de archivos con selector de destino para guardar descargas.");
                    }
                    break;
                case "chunk":
                    String chunk = message.getString("data");
                    if (downloadStream == null || chunk.length() > 65536) throw new IOException();
                    downloadStream.write(Base64.decode(chunk, Base64.NO_WRAP));
                    reply.postMessage("next");
                    break;
                case "end":
                    if (downloadStream == null) throw new IOException();
                    downloadStream.close();
                    downloadStream = null;
                    downloadUri = null;
                    downloadReply = null;
                    reply.postMessage("saved");
                    toast("Archivo guardado.");
                    break;
                case "cancel": cancelDownload(); break;
                default: reply.postMessage("error");
            }
        } catch (JSONException | IOException | IllegalArgumentException error) {
            cancelDownload();
            reply.postMessage("error");
            toast("No se pudo guardar el archivo. Volvé a intentar desde Descargas.");
        }
    }

    private void cancelDownload() {
        if (downloadStream != null) {
            try { downloadStream.close(); } catch (IOException error) { toast("No se pudo cerrar el archivo."); }
            downloadStream = null;
        }
        if (downloadUri != null) {
            try { DocumentsContract.deleteDocument(getContentResolver(), downloadUri); }
            catch (Exception error) { toast("El archivo incompleto puede seguir en el destino elegido."); }
            downloadUri = null;
        }
        if (downloadReply != null) downloadReply.postMessage("cancelled");
        downloadReply = null;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILE && fileChooser != null) {
            fileChooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileChooser = null;
        } else if (request == SAVE_FILE && downloadReply != null) {
            if (result != RESULT_OK || data == null || data.getData() == null) { cancelDownload(); return; }
            downloadUri = data.getData();
            try {
                downloadStream = getContentResolver().openOutputStream(downloadUri, "w");
                if (downloadStream == null) throw new IOException();
                downloadReply.postMessage("ready");
            } catch (IOException error) { cancelDownload(); }
        }
    }
    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }
    @Override protected void onSaveInstanceState(Bundle state) { web.saveState(state); super.onSaveInstanceState(state); }
    @Override protected void onPause() {
        // No cortar una descarga al mostrar el selector de archivos del sistema.
        web.evaluateJavascript("document.querySelectorAll('video').forEach(v => v.pause())", null);
        CookieManager.getInstance().flush();
        super.onPause();
    }
    @Override protected void onDestroy() {
        cancelDownload();
        if (fileChooser != null) fileChooser.onReceiveValue(null);
        web.destroy();
        super.onDestroy();
    }
}
