package io.github.maicoleon.pagosruc;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;

import org.json.JSONArray;

/** Pregunta de quién es el widget: de una persona o de todas. */
public class ElegirPersona extends Activity {
    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        Intent resultado = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        setResult(RESULT_CANCELED, resultado);
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        JSONArray personas = WidgetPagos.personas(this);
        String[] ids = new String[personas.length() + 1];
        String[] nombres = new String[personas.length() + 1];
        for (int i = 0; i < personas.length(); i++) {
            ids[i] = personas.optJSONObject(i).optString("id");
            nombres[i] = personas.optJSONObject(i).optString("nombre");
        }
        ids[personas.length()] = WidgetPagos.TODOS;
        nombres[personas.length()] = "Todos juntos";
        new AlertDialog.Builder(this)
                .setTitle("¿De quién es este widget?")
                .setItems(nombres, (dialogo, i) -> {
                    WidgetPagos.elegir(this, id, ids[i]);
                    setResult(RESULT_OK, resultado);
                })
                .setOnDismissListener(dialogo -> finish())
                .show();
    }
}
