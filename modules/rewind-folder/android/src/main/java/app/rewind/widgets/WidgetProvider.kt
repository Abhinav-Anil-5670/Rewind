package app.rewind.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import android.widget.RemoteViews

abstract class RewindWidgetProvider(private val type: WidgetType) : AppWidgetProvider() {
  abstract fun render(context: Context, id: Int, config: WidgetConfig, size: WidgetSize, state: WidgetState): RemoteViews

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val store = WidgetStore(context)
    val state = WidgetCoordinator.read(context)
    for (id in ids) {
      val owner = manager.getAppWidgetInfo(id)?.provider ?: continue
      if (owner.packageName != context.packageName || owner.className != javaClass.name) continue
      val config = store.ensure(id, type)
      if (state.status != Status.STALE && !storage(context).contains("snapshot")) {
        storage(context).edit().putString("snapshot", state.cached()).apply()
      }
      val size = WidgetSize.from(manager.getAppWidgetOptions(id))
      manager.updateAppWidget(id, render(context, id, config, size, state))
    }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    onUpdate(context, manager, intArrayOf(id))

  override fun onRestored(context: Context, oldIds: IntArray, newIds: IntArray) {
    val store = WidgetStore(context)
    val moves = oldIds.zip(newIds).filter { (_, new) -> installedType(context, new) == type }
    store.restore(moves, type)
    if (android.os.Build.VERSION.SDK_INT >= 30) {
      val manager = AppWidgetManager.getInstance(context)
      moves.forEach { (_, id) ->
        manager.updateAppWidgetOptions(id, Bundle().apply {
          putBoolean(AppWidgetManager.OPTION_APPWIDGET_RESTORE_COMPLETED, true)
        })
      }
    }
  }

  override fun onDeleted(context: Context, ids: IntArray) {
    val store = WidgetStore(context)
    ids.forEach(store::remove)
  }
}
