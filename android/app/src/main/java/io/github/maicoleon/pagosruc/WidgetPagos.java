package io.github.maicoleon.pagosruc;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/** Muestra cuántos días faltan para el próximo pago. Los meses y sus fechas los envía la app. */
public class WidgetPagos extends AppWidgetProvider {
    static final String TODOS = "";
    private static final String NUEVO_DIA = "io.github.maicoleon.pagosruc.NUEVO_DIA";
    private static final String PUESTO = "io.github.maicoleon.pagosruc.PUESTO";
    private static final String PERSONA = "persona";
    private static final ZoneId LIMA = ZoneId.of("America/Lima");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    static SharedPreferences guardado(Context contexto) {
        return contexto.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static JSONArray personas(Context contexto) {
        try {
            return new JSONArray(guardado(contexto).getString("personas", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Guarda lo que envió la app y vuelve a dibujar los widgets. */
    static void recibir(Context contexto, String json) {
        try {
            new JSONArray(json);
        } catch (JSONException e) {
            return;
        }
        guardado(contexto).edit().putString("personas", json).apply();
        dibujarTodos(contexto);
    }

    static void elegir(Context contexto, int id, String persona) {
        guardado(contexto).edit().putString(PERSONA + id, persona).apply();
        dibujar(contexto, id);
    }

    /** Pide al celular que ponga el widget de una persona en la pantalla de inicio. */
    static boolean poner(Context contexto, String persona) {
        AppWidgetManager widgets = AppWidgetManager.getInstance(contexto);
        if (!widgets.isRequestPinAppWidgetSupported()) return false;
        Intent aviso = new Intent(contexto, WidgetPagos.class).setAction(PUESTO).putExtra(PERSONA, persona);
        // Debe poder modificarse: el celular agrega el número del widget nuevo.
        int modificable = android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent alPoner = PendingIntent.getBroadcast(contexto, persona.hashCode(), aviso,
                PendingIntent.FLAG_UPDATE_CURRENT | modificable);
        return widgets.requestPinAppWidget(new ComponentName(contexto, WidgetPagos.class), null, alPoner);
    }

    static void dibujarTodos(Context contexto) {
        int[] ids = AppWidgetManager.getInstance(contexto)
                .getAppWidgetIds(new ComponentName(contexto, WidgetPagos.class));
        for (int id : ids) dibujar(contexto, id);
    }

    private static void dibujar(Context contexto, int id) {
        AppWidgetManager widgets = AppWidgetManager.getInstance(contexto);
        String elegida = guardado(contexto).getString(PERSONA + id, TODOS);
        Bundle medidas = widgets.getAppWidgetOptions(id);
        // Tamaño con el celular en vertical. Es 0 si el celular no lo informa.
        int ancho = medidas.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int alto = medidas.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        widgets.updateAppWidget(id, vista(contexto, elegida, LocalDate.now(LIMA), ancho, alto));
    }

    static RemoteViews vista(Context contexto, String elegida, LocalDate hoy, int ancho, int alto) {
        // Con la letra del celular más grande entra menos: cuenta como si el widget fuera más bajo.
        float letra = contexto.getResources().getConfiguration().fontScale;
        alto = (int) (alto / Math.max(1, letra));
        boolean unaFila = alto > 0 && alto < 115;
        List<RemoteViews> bloques = new ArrayList<>();
        JSONArray personas = personas(contexto);
        for (int i = 0; i < personas.length(); i++) {
            JSONObject persona = personas.optJSONObject(i);
            if (persona == null) continue;
            if (!elegida.equals(TODOS) && !elegida.equals(persona.optString("id"))) continue;
            bloques.add(bloque(contexto, persona, hoy, unaFila));
        }
        if (bloques.isEmpty()) {
            RemoteViews vacio = bloque(contexto, "Pagos RUC", "Para empezar", "Toca aquí", "Abre la app una vez.",
                    R.drawable.fondo_gris, "👋", "📅");
            vacio.setViewVisibility(R.id.etiqueta, View.GONE);
            bloques.add(vacio);
        }
        RemoteViews caja = new RemoteViews(contexto.getPackageName(), R.layout.widget);
        caja.removeAllViews(R.id.caja);
        for (RemoteViews bloque : bloques) {
            // En poco espacio se queda lo importante: de quién es, cuánto falta y cuándo vence.
            if (ancho > 0 && ancho / bloques.size() < 125) bloque.setViewVisibility(R.id.caras, View.GONE);
            if (ancho > 0) {
                // "Vence el 21/01/2027" ocupa unos 122 dp a tamaño normal: que la fecha nunca se corte.
                float cabe = (ancho / bloques.size() - 30) / 122f;
                bloque.setTextViewTextSize(R.id.detalle, TypedValue.COMPLEX_UNIT_DIP,
                        13 * Math.max(0.75f, Math.min(letra, cabe)));
            }
            if (alto > 0 && alto < 185) bloque.setViewVisibility(R.id.barra, View.GONE);
            if (alto > 0 && alto < 160) {
                bloque.setViewVisibility(R.id.etiqueta, View.GONE);
                bloque.setViewVisibility(R.id.caras, View.GONE);
                bloque.setViewVisibility(R.id.aviso, View.GONE);
            }
            if (unaFila) {
                int lado = Math.round(12 * contexto.getResources().getDisplayMetrics().density);
                bloque.setViewPadding(R.id.bloque, lado, lado / 3, lado, lado / 3);
                bloque.setInt(R.id.detalle, "setMaxLines", 1);
            }
            caja.addView(R.id.caja, bloque);
        }
        return caja;
    }

    /** Al tocar: la pantalla para pagar ese mes o, si no hay mes, el inicio de la app. */
    private static PendingIntent alTocar(Context contexto, String ruta) {
        Intent abrir = new Intent(contexto, MainActivity.class).putExtra(MainActivity.RUTA, ruta);
        return PendingIntent.getActivity(contexto, ruta.hashCode(), abrir,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews bloque(Context contexto, JSONObject persona, LocalDate hoy, boolean unaFila) {
        String nombre = persona.optString("nombre");
        if (!persona.optBoolean("digito")) {
            return bloque(contexto, nombre, "Falta un dato", "Su RUC", "Elige el último dígito en Ajustes.",
                    R.drawable.fondo_gris, "🤔", "✏️");
        }
        // Los meses vienen en orden, sin pagar. Se salta los que ya vencieron.
        JSONArray meses = persona.optJSONArray("meses");
        for (int i = 0; meses != null && i < meses.length(); i++) {
            JSONObject mes = meses.optJSONObject(i);
            LocalDate vence = LocalDate.parse(mes.optString("vence"));
            int dias = (int) ChronoUnit.DAYS.between(hoy, vence);
            if (dias < 0) continue;
            String detalle = (unaFila ? "" : mes.optString("nombre") + "\n") + "Vence el " + vence.format(FECHA);
            RemoteViews vista;
            if (dias == 0) {
                vista = bloque(contexto, nombre, "¡Último día!", "HOY", detalle, R.drawable.fondo_rojo, "🚨", "💸");
            } else if (dias == 1) {
                vista = bloque(contexto, nombre, "¡Vence mañana!", "1 día", detalle, R.drawable.fondo_rojo, "🚨", "😱");
            } else if (dias <= 7) {
                vista = bloque(contexto, nombre, "¡Ya casi! Faltan", dias + " días", detalle, R.drawable.fondo_ambar, "⏰", "😬");
            } else {
                vista = bloque(contexto, nombre, "Faltan", dias + " días", detalle, R.drawable.fondo_azul, "😎", "📅");
            }
            vista.setViewVisibility(R.id.barra, View.VISIBLE);
            vista.setProgressBar(R.id.barra, 30, Math.min(dias, 30), false);
            if (mes.has("periodo")) {
                vista.setOnClickPendingIntent(R.id.bloque, alTocar(contexto,
                        "pagar/" + persona.optString("id") + "/" + mes.optString("periodo")));
            }
            return vista;
        }
        // Solo se celebra si la app confirmó que no quedan meses vencidos.
        if (meses != null && meses.length() == 0 && persona.optInt("vencidos", -1) == 0) {
            return bloque(contexto, nombre, "¡Bien hecho!", "Al día", "SUNAT aún no da la próxima fecha.",
                    R.drawable.fondo_verde, "🎉", "🥳");
        }
        return bloque(contexto, nombre, "Próximo pago", "Sin fecha", "Toca para ver sus meses.",
                R.drawable.fondo_gris, "🤔", "📅");
    }

    private static RemoteViews bloque(Context contexto, String nombre, String aviso, String dias, String detalle,
            int fondo, String cara1, String cara2) {
        RemoteViews vista = new RemoteViews(contexto.getPackageName(), R.layout.bloque);
        vista.setTextViewText(R.id.nombre, nombre);
        vista.setTextViewText(R.id.aviso, aviso);
        vista.setTextViewText(R.id.dias, dias);
        vista.setTextViewText(R.id.detalle, detalle);
        vista.setTextViewText(R.id.cara1, cara1);
        vista.setTextViewText(R.id.cara2, cara2);
        vista.setViewVisibility(R.id.barra, View.GONE);
        vista.setInt(R.id.bloque, "setBackgroundResource", fondo);
        vista.setOnClickPendingIntent(R.id.bloque, alTocar(contexto, "inicio"));
        return vista;
    }

    /** Pide un aviso poco después de la medianoche de Lima, para cambiar la cuenta. */
    private static void programarNuevoDia(Context contexto) {
        long cuando = LocalDate.now(LIMA).plusDays(1).atTime(0, 1).atZone(LIMA).toInstant().toEpochMilli();
        PendingIntent aviso = PendingIntent.getBroadcast(contexto, 0,
                new Intent(contexto, WidgetPagos.class).setAction(NUEVO_DIA),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        contexto.getSystemService(AlarmManager.class).set(AlarmManager.RTC, cuando, aviso);
    }

    @Override
    public void onReceive(Context contexto, Intent intent) {
        if (NUEVO_DIA.equals(intent.getAction())) {
            dibujarTodos(contexto);
            programarNuevoDia(contexto);
        } else if (PUESTO.equals(intent.getAction())) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            String persona = intent.getStringExtra(PERSONA);
            if (id != AppWidgetManager.INVALID_APPWIDGET_ID && persona != null) elegir(contexto, id, persona);
        } else {
            super.onReceive(contexto, intent);
        }
    }

    @Override
    public void onUpdate(Context contexto, AppWidgetManager widgets, int[] ids) {
        for (int id : ids) dibujar(contexto, id);
        programarNuevoDia(contexto);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context contexto, AppWidgetManager widgets, int id, Bundle medidas) {
        dibujar(contexto, id);
    }

    @Override
    public void onDeleted(Context contexto, int[] ids) {
        SharedPreferences.Editor editor = guardado(contexto).edit();
        for (int id : ids) editor.remove(PERSONA + id);
        editor.apply();
    }
}
