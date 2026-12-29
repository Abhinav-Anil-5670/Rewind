package app.rewind.widgets

import android.content.Context
import org.json.JSONObject
import java.io.File

enum class Finish { Silver, Midnight, Retro }
enum class Status { EMPTY, IDLE, UNAVAILABLE, LOADING, PLAYING, PAUSED, ENDED, STALE }

private val digest = Regex("[a-f0-9]{64}")
private val image = Regex("[a-f0-9]{64}\\.(jpg|png|webp)")

// Immutable, path-free read model. Only the player can supply a live clock.
data class WidgetState(
  val trackId: String? = null,
  val title: String = "",
  val artist: String = "",
  val album: String = "",
  val artwork: String? = null,
  val status: Status = Status.EMPTY,
  val positionMs: Long = 0,
  val durationMs: Long = 0,
  val speed: Float = 1f,
  val shuffled: Boolean = false,
  val repeat: String = "none",
  val theme: Finish = Finish.Silver,
  val library: Boolean = false,
  val updatedAt: Long = 0
) {
  // Decode a sampled bitmap off the main thread in the eventual renderer.
  // Never pass file URIs or content grants to the launcher.
  fun coverFile(context: Context): File? {
    val name = artwork?.takeIf(image::matches) ?: return null
    return File(context.filesDir, "rewind-v1/$name").takeIf { it.isFile && it.length() > 0 }
  }

  fun cached(): String = JSONObject()
    .put("version", 1).put("trackId", trackId).put("title", title).put("artist", artist)
    .put("album", album).put("artwork", artwork).put("shuffled", shuffled).put("repeat", repeat)
    .put("theme", theme.name).put("library", library).put("position", positionMs)
    .put("duration", durationMs).put("speed", speed).put("updated", updatedAt).toString()

  companion object {
    fun metadata(data: JSONObject): WidgetState {
      require(data.getInt("version") == 1)
      val library = data.getBoolean("library")
      val id = data.optString("trackId").takeIf { library && digest.matches(it) }
      fun label(key: String, fallback: String) = if (id == null) "" else
        (data.opt(key) as? String)?.trim()?.take(200)?.ifBlank { fallback } ?: fallback
      return WidgetState(
        trackId = id, title = label("title", "Unknown Title"), artist = label("artist", "Unknown Artist"),
        album = label("album", "Unknown Album"),
        artwork = data.optString("artwork").takeIf { id != null && image.matches(it) },
        shuffled = data.optBoolean("shuffled"),
        repeat = data.optString("repeat").takeIf { it in listOf("none", "all", "single") } ?: "none",
        theme = Finish.entries.find { it.name == data.optString("theme") } ?: Finish.Silver,
        library = library,
        status = when {
          data.optBoolean("unavailable") -> Status.UNAVAILABLE
          !library -> Status.EMPTY
          id == null -> Status.IDLE
          else -> Status.LOADING
        }
      )
    }

    // No persisted snapshot can assert active playback after process death.
    fun restore(raw: String?, now: Long = System.currentTimeMillis()): WidgetState = runCatching {
      val data = JSONObject(requireNotNull(raw))
      val at = data.getLong("updated")
      require(at > 0 && now - at in 0L..86_400_000L)
      val duration = data.getLong("duration").coerceAtLeast(0)
      metadata(data).copy(status = Status.STALE, updatedAt = at, durationMs = duration,
        positionMs = data.getLong("position").coerceIn(0, duration),
        speed = data.getDouble("speed").toFloat().takeIf { it in 0.1f..8f } ?: 1f)
    }.getOrElse { WidgetState(status = Status.STALE) }
  }
}
