package io.github.maicoleon.pagosruc;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Muestra la app web publicada. SUNAT y los demás enlaces se abren en el navegador, nunca aquí. */
public class MainActivity extends Activity {
    static final String RUTA = "ruta";
    private static final int ELEGIR = 1;
    private static final int CREAR = 2;

    private WebView web;
    private ValueCallback<Uri[]> alElegir;
    private String porGuardar;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fondo));
        WebSettings ajustes = web.getSettings();
        ajustes.setJavaScriptEnabled(true);
        ajustes.setDomStorageEnabled(true);
        ajustes.setAllowFileAccess(false);
        ajustes.setAllowContentAccess(false);
        web.addJavascriptInterface(new Puente(), "PagosRucAndroid");
        web.setWebViewClient(new Paginas());
        web.setWebChromeClient(new Archivos());
        setContentView(web);
        if (estado == null || web.restoreState(estado) == null) web.loadUrl(BuildConfig.INICIO + ruta(getIntent()));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String ruta = ruta(intent);
        if (!ruta.isEmpty()) web.loadUrl(BuildConfig.INICIO + ruta);
    }

    /** Pantalla que pidió el widget. Solo se aceptan las de pagar un mes y el inicio. */
    private static String ruta(Intent intent) {
        boolean desdeRecientes = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        String ruta = intent.getStringExtra(RUTA);
        if (desdeRecientes || ruta == null || !ruta.matches("inicio|pagar/[A-Za-z0-9-]+/\\d{4}-\\d{2}")) return "";
        return "#" + ruta;
    }

    @Override
    protected void onSaveInstanceState(Bundle estado) {
        super.onSaveInstanceState(estado);
        web.saveState(estado);
    }

    @Override
    public void onWindowFocusChanged(boolean enfocada) {
        super.onWindowFocusChanged(enfocada);
        // Avisa a la app que se volvió de SUNAT. Android solo deja leer lo copiado con la ventana enfocada.
        if (enfocada) web.evaluateJavascript("window.dispatchEvent(new Event('focus'))", null);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent datos) {
        Uri archivo = resultado == RESULT_OK && datos != null ? datos.getData() : null;
        if (pedido == ELEGIR && alElegir != null) {
            alElegir.onReceiveValue(archivo == null ? null : new Uri[] { archivo });
            alElegir = null;
        } else if (pedido == CREAR && porGuardar != null) {
            if (archivo != null) escribir(archivo, porGuardar);
            porGuardar = null;
        }
    }

    private void escribir(Uri archivo, String texto) {
        try (OutputStream salida = getContentResolver().openOutputStream(archivo, "wt")) {
            salida.write(texto.getBytes(StandardCharsets.UTF_8));
            decir("Archivo guardado.");
        } catch (IOException | NullPointerException | SecurityException e) {
            decir("No se pudo guardar el archivo.");
        }
    }

    private void decir(String texto) {
        Toast.makeText(this, texto, Toast.LENGTH_LONG).show();
    }

    private void abrir(Intent intent, int pedido) {
        try {
            if (pedido == 0) startActivity(intent);
            else startActivityForResult(intent, pedido);
        } catch (ActivityNotFoundException e) {
            decir("No hay una app para abrir esto.");
        }
    }

    /** Lo que la app web puede pedirle al celular. Aquí solo se carga la dirección de la app. */
    private class Puente {
        @JavascriptInterface
        public void actualizarWidget(String json) {
            WidgetPagos.recibir(getApplicationContext(), json);
        }

        @JavascriptInterface
        public void ponerWidget(String persona) {
            runOnUiThread(() -> {
                if (!WidgetPagos.poner(MainActivity.this, persona)) {
                    decir("Mantén el dedo en la pantalla de inicio, toca Widgets y busca Pagos RUC.");
                }
            });
        }

        @JavascriptInterface
        public String leerCopiado() {
            ClipData copiado = getSystemService(ClipboardManager.class).getPrimaryClip();
            if (copiado == null || copiado.getItemCount() == 0) return "";
            CharSequence texto = copiado.getItemAt(0).getText();
            return texto == null ? "" : texto.toString();
        }

        @JavascriptInterface
        public void guardarArchivo(String nombre, String tipo, String texto) {
            runOnUiThread(() -> {
                porGuardar = texto;
                abrir(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(tipo)
                        .putExtra(Intent.EXTRA_TITLE, nombre), CREAR);
            });
        }
    }

    private class Paginas extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView vista, WebResourceRequest pedido) {
            Uri direccion = pedido.getUrl();
            if (direccion.toString().startsWith(BuildConfig.INICIO)) return false;
            if ("https".equals(direccion.getScheme())) abrir(new Intent(Intent.ACTION_VIEW, direccion), 0);
            return true;
        }

        @Override
        public void onReceivedError(WebView vista, WebResourceRequest pedido, WebResourceError error) {
            if (!pedido.isForMainFrame()) return;
            String pagina = "<meta name=viewport content='width=device-width'><body style='font:18px sans-serif;padding:24px'>"
                    + "<h2>No hay internet</h2><p>La primera vez se necesita internet para abrir la app.</p>"
                    + "<p><a href='" + BuildConfig.INICIO + "'>Intentar otra vez</a></p>";
            vista.loadDataWithBaseURL(null, pagina, "text/html", "utf-8", null);
        }
    }

    private class Archivos extends WebChromeClient {
        /** La misma pregunta, sin mostrar la dirección de la página. */
        @Override
        public boolean onJsConfirm(WebView vista, String direccion, String mensaje, JsResult respuesta) {
            new AlertDialog.Builder(MainActivity.this)
                    .setMessage(mensaje)
                    .setPositiveButton("Sí", (dialogo, boton) -> respuesta.confirm())
                    .setNegativeButton("No", (dialogo, boton) -> respuesta.cancel())
                    .setOnCancelListener(dialogo -> respuesta.cancel())
                    .show();
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView vista, ValueCallback<Uri[]> respuesta, FileChooserParams opciones) {
            if (alElegir != null) alElegir.onReceiveValue(null);
            alElegir = respuesta;
            // Las copias que llegan por WhatsApp a veces no dicen que son JSON: se muestran todos los archivos.
            abrir(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), ELEGIR);
            return true;
        }
    }
}
