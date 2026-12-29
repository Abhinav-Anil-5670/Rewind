package app.rewind.widgets

// Launcher-selected dp breakpoints. The base XML also serves pre-Android 12.
internal enum class PocketLayout(val width: Int, val height: Int, val wheel: Int, val title: Int) {
  Compact(220, 264, 144, 13),
  Regular(222, 320, 164, 15),
  Tall(230, 390, 200, 16),
  Narrow(240, 450, 210, 16),
  Large(304, 462, 236, 19),
  Expanded(320, 540, 280, 21);

  fun showAlbum(state: WidgetState) = this != Compact && MiniModel.from(state).active && state.album.isNotBlank()

  companion object {
    fun forHeight(height: Int) = entries.lastOrNull { height >= it.height } ?: Compact
  }
}
