package app.rewind.widgets

import java.util.Locale

// A stopped Chronometer can recalculate the elapsed time when RemoteViews is
// reapplied. Use literal text for every frozen or unavailable position.
internal data class PlaybackClock(val elapsed: String, val total: String, val fraction: Float, val base: Long?) {
  companion object {
    private fun time(ms: Long): String {
      val s = ms / 1000
      return if (s >= 3600) String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)
      else String.format(Locale.ROOT, "%02d:%02d", s / 60, s % 60)
    }

    fun from(state: WidgetState, now: Long): PlaybackClock {
      if (!MiniModel.from(state).active) return PlaybackClock("--:--", "--:--", 0f, null)
      val duration = state.durationMs
      val position = state.positionMs.coerceAtLeast(0).let { if (duration > 0) minOf(it, duration) else it }
      val running = state.status == Status.PLAYING && state.speed == 1f && (duration <= 0 || position < duration)
      return PlaybackClock(time(position), if (duration > 0) time(duration) else "--:--",
        if (duration > 0) position.toFloat() / duration else 0f, if (running) now - position else null)
    }
  }
}
