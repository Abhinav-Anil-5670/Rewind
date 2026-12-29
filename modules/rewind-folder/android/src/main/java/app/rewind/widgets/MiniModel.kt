package app.rewind.widgets

data class MiniModel(val title: String, val artist: String, val active: Boolean, val playing: Boolean = false) {
  val open get() = if (active) WidgetAction.NOW_PLAYING else WidgetAction.OPEN
  val toggle get() = if (active) WidgetAction.TOGGLE else WidgetAction.OPEN

  companion object {
    fun from(state: WidgetState): MiniModel = when (state.status) {
      Status.EMPTY -> MiniModel("Library empty", "Open Rewind", false)
      Status.UNAVAILABLE -> MiniModel("Song unavailable", "Open Rewind", false)
      Status.STALE -> MiniModel("Rewind", "Open Rewind", false)
      Status.IDLE -> MiniModel("Choose a song", "Open Rewind", false)
      Status.LOADING -> MiniModel("Loading…", state.title.ifBlank { "Open Rewind" }, false)
      else -> MiniModel(state.title.ifBlank { "Unknown Title" }, state.artist.ifBlank { "Unknown Artist" },
        true, state.status == Status.PLAYING)
    }
  }
}
