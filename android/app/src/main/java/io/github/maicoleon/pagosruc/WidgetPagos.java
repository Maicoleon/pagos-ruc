package io.github.maicoleon.pagosruc;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;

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
        String elegida = guardado(contexto).getString(PERSONA + id, TODOS);
        LocalDate hoy = LocalDate.now(LIMA);
        AppWidgetManager.getInstance(contexto).updateAppWidget(id, vista(contexto, elegida, hoy));
    }

    static RemoteViews vista(Context contexto, String elegida, LocalDate hoy) {
        RemoteViews caja = new RemoteViews(contexto.getPackageName(), R.layout.widget);
        caja.removeAllViews(R.id.caja);
        JSONArray personas = personas(contexto);
        boolean alguna = false;
        for (int i = 0; i < personas.length(); i++) {
            JSONObject persona = personas.optJSONObject(i);
            if (persona == null) continue;
            if (!elegida.equals(TODOS) && !elegida.equals(persona.optString("id"))) continue;
            caja.addView(R.id.caja, bloque(contexto, persona, hoy));
            alguna = true;
        }
        if (!alguna) {
            RemoteViews vacio = bloque(contexto, "Pagos RUC", "Toca aquí", "Abre la app para empezar.", R.drawable.fondo_gris);
            vacio.setViewVisibility(R.id.etiqueta, View.GONE);
            caja.addView(R.id.caja, vacio);
        }
        return caja;
    }

    /** Al tocar: la pantalla para pagar ese mes o, si no hay mes, el inicio de la app. */
    private static PendingIntent alTocar(Context contexto, String ruta) {
        Intent abrir = new Intent(contexto, MainActivity.class).putExtra(MainActivity.RUTA, ruta);
        return PendingIntent.getActivity(contexto, ruta.hashCode(), abrir,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews bloque(Context contexto, JSONObject persona, LocalDate hoy) {
        String nombre = persona.optString("nombre");
        if (!persona.optBoolean("digito")) {
            return bloque(contexto, nombre, "Falta el RUC", "Elige su último dígito en Ajustes.", R.drawable.fondo_gris);
        }
        // Los meses vienen en orden, sin pagar. Se salta los que ya vencieron.
        JSONArray meses = persona.optJSONArray("meses");
        for (int i = 0; meses != null && i < meses.length(); i++) {
            JSONObject mes = meses.optJSONObject(i);
            LocalDate vence = LocalDate.parse(mes.optString("vence"));
            long dias = ChronoUnit.DAYS.between(hoy, vence);
            if (dias < 0) continue;
            String titulo = nombre + (dias == 0 ? ": vence" : dias == 1 ? ": falta" : ": faltan");
            String faltan = dias == 0 ? "Hoy" : dias == 1 ? "1 día" : dias + " días";
            int fondo = dias <= 1 ? R.drawable.fondo_rojo : dias <= 7 ? R.drawable.fondo_ambar : R.drawable.fondo_azul;
            RemoteViews vista = bloque(contexto, titulo, faltan,
                    mes.optString("nombre") + "\nVence el " + vence.format(FECHA), fondo);
            if (mes.has("periodo")) {
                vista.setOnClickPendingIntent(R.id.bloque, alTocar(contexto,
                        "pagar/" + persona.optString("id") + "/" + mes.optString("periodo")));
            }
            return vista;
        }
        return bloque(contexto, nombre, "Sin fecha", "Aún no hay un próximo pago con fecha.", R.drawable.fondo_gris);
    }

    private static RemoteViews bloque(Context contexto, String nombre, String dias, String detalle, int fondo) {
        RemoteViews vista = new RemoteViews(contexto.getPackageName(), R.layout.bloque);
        vista.setTextViewText(R.id.nombre, nombre);
        vista.setTextViewText(R.id.dias, dias);
        vista.setTextViewText(R.id.detalle, detalle);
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
    public void onDeleted(Context contexto, int[] ids) {
        SharedPreferences.Editor editor = guardado(contexto).edit();
        for (int id : ids) editor.remove(PERSONA + id);
        editor.apply();
    }
}
