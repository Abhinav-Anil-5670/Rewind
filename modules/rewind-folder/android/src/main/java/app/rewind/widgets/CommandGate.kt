package app.rewind.widgets

enum class WidgetAction { PLAY, PAUSE, TOGGLE, PREVIOUS, NEXT, OPEN, NOW_PLAYING, MAIN_MENU, RECENT;

  val navigation get() = this == OPEN || this == NOW_PLAYING || this == MAIN_MENU || this == RECENT
}

internal fun WidgetType.accepts(action: WidgetAction) = when (action) {
  WidgetAction.OPEN -> true
  WidgetAction.RECENT -> this == WidgetType.RECENT
  WidgetAction.MAIN_MENU -> this == WidgetType.POCKET
  else -> this != WidgetType.RECENT
}

// Main-looper serialization plus a short guard for repeated deliveries.
// Opposite explicit actions (e.g. play then pause) are never collapsed.
internal class CommandGate {
  private var previous: WidgetAction? = null
  private var timestamp = 0L

  fun reset() { previous = null }

  fun accept(action: WidgetAction, now: Long, status: Status, playing: Boolean): WidgetAction? {
    if (status == Status.EMPTY || status == Status.STALE || status == Status.UNAVAILABLE || status == Status.IDLE) return null
    if (action.navigation) return null
    if (previous == action && now - timestamp < 220) return null
    val command = if (action == WidgetAction.TOGGLE) {
      if (playing) WidgetAction.PAUSE else WidgetAction.PLAY
    } else action
    if (command == WidgetAction.PLAY && playing) return null
    if (status == Status.LOADING && !(playing && command == WidgetAction.PAUSE)) return null
    previous = action
    timestamp = now
    return command
  }
}
