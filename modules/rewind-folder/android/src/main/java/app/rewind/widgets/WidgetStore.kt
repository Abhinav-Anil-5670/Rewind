package app.rewind.widgets

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import org.json.JSONObject
import java.util.UUID

enum class WidgetType { MINI, CLASSIC, POCKET, RECENT }

data class WidgetConfig(
  val type: WidgetType,
  val overrideTheme: Finish? = null,
  val flags: Map<String, Boolean> = emptyMap(),
  internal val token: String = UUID.randomUUID().toString()
) {
  val options get() = if (type == WidgetType.CLASSIC || type == WidgetType.POCKET)
    listOf("art", "album", "progress") else listOf("art")
  fun shows(key: String) = key in options && (flags[key] ?: (key != "album" || type == WidgetType.POCKET))
  fun reset() = copy(overrideTheme = null, flags = emptyMap())
  fun theme(state: WidgetState) = overrideTheme ?: state.theme
}

data class WidgetSize(val minWidth: Int, val minHeight: Int, val maxWidth: Int, val maxHeight: Int) {
  companion object {
    fun from(options: Bundle) = WidgetSize(options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
        options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT),
        options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
        options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT))
  }
}

internal fun storage(context: Context) = context.getSharedPreferences("rewind.widgets.v1", Context.MODE_PRIVATE)

// Receiver callbacks and mutations run on the app main looper. One JSON value
// per instance keeps a resize or theme change independent of other widgets.
class WidgetStore(private val context: Context) {
  private val prefs = storage(context)
  private fun key(id: Int) = "instance.$id"

  fun read(id: Int): WidgetConfig? = runCatching {
    val data = JSONObject(requireNotNull(prefs.getString(key(id), null)))
    val flags = data.optJSONObject("flags") ?: JSONObject()
    WidgetConfig(WidgetType.valueOf(data.getString("type")),
      Finish.entries.find { it.name == data.optString("theme") },
      flags.keys().asSequence().filter { flags.opt(it) is Boolean }.associateWith { flags.getBoolean(it) },
      UUID.fromString(data.getString("token")).toString())
  }.getOrNull()

  internal fun ensure(id: Int, type: WidgetType): WidgetConfig =
    read(id)?.takeIf { it.type == type } ?: WidgetConfig(type).also { save(id, it) }

  internal fun restore(old: Int, new: Int, type: WidgetType) = restore(listOf(old to new), type)

  internal fun restore(ids: List<Pair<Int, Int>>, type: WidgetType) {
    // Read the whole batch first. Restored IDs can overlap the old range.
    val moves = ids.mapNotNull { (old, new) ->
      if (old <= 0 || new <= 0) return@mapNotNull null
      val config = read(old)?.takeIf { it.type == type } ?: return@mapNotNull null
      Triple(old, new, config.copy(token = UUID.randomUUID().toString()))
    }
    val edit = prefs.edit()
    moves.forEach { (old, _, _) -> edit.remove(key(old)) }
    moves.forEach { (_, new, config) -> edit.putString(key(new), encode(config)) }
    edit.apply()
  }

  private fun encode(config: WidgetConfig) = JSONObject().put("type", config.type.name)
    .put("theme", config.overrideTheme?.name).put("flags", JSONObject(config.flags))
    .put("token", config.token).toString()

  private fun save(id: Int, config: WidgetConfig) {
    require(id > 0)
    prefs.edit().putString(key(id), encode(config)).apply()
  }

  fun configure(id: Int, theme: Finish?, flags: Map<String, Boolean>) {
    val config = read(id) ?: return
    save(id, config.copy(overrideTheme = theme, flags = flags.filterKeys { it in config.options }))
    refresh(id)
  }

  internal fun ids() = prefs.all.keys.filter { it.startsWith("instance.") }
    .mapNotNull { it.substringAfter('.').toIntOrNull() }

  internal fun remove(id: Int) {
    val edit = prefs.edit().remove(key(id))
    if (ids().none { it != id }) edit.remove("snapshot")
    edit.apply()
  }

  internal fun refresh(id: Int) {
    val provider = AppWidgetManager.getInstance(context).getAppWidgetInfo(id)?.provider ?: return
    if (provider.packageName != context.packageName) return
    context.sendBroadcast(Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(provider)
      .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, intArrayOf(id)))
  }
}
