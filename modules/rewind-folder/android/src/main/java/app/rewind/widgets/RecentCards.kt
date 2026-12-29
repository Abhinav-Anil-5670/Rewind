package app.rewind.widgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal data class RecentCard(val song: WidgetState, val key: String)

internal object RecentCards {
  private const val KEY = "recent.cards"
  fun read(context: Context): List<RecentCard> = runCatching {
    val rows = JSONArray(storage(context).getString(KEY, "[]"))
    (0 until minOf(4, rows.length())).mapNotNull {
      val row = rows.getJSONObject(it)
      val song = WidgetState.metadata(row)
      if (song.trackId == null) null else RecentCard(song, UUID.fromString(row.getString("key")).toString())
    }
  }.getOrDefault(emptyList())

  // Keep opaque shortcuts stable across moves, retire them on removal or clear.
  fun publish(context: Context, raw: String) {
    val old = read(context).associateBy { it.song.trackId }
    val rows = JSONArray(raw)
    val out = JSONArray()
    val seen = mutableSetOf<String>()
    for (i in 0 until minOf(4, rows.length())) {
      val song = WidgetState.metadata(rows.getJSONObject(i).put("version", 1).put("library", true))
      val id = song.trackId ?: continue
      if (!seen.add(id)) continue
      out.put(JSONObject().put("version", 1).put("library", true).put("trackId", id)
        .put("title", song.title).put("artist", song.artist).put("artwork", song.artwork)
        .put("key", old[id]?.key ?: UUID.randomUUID().toString()))
    }
    val prefs = storage(context)
    if (prefs.getString(KEY, null) == out.toString()) return
    prefs.edit().putString(KEY, out.toString()).apply()
    val store = WidgetStore(context)
    store.ids().filter { store.read(it)?.type == WidgetType.RECENT }.forEach(store::refresh)
  }
}

internal fun recentCount(width: Float) = when {
  width >= 410 -> 4
  width >= 270 -> 3
  else -> 2
}
