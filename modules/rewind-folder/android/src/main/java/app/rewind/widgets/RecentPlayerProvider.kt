package app.rewind.widgets

import android.content.Context
import android.os.Build
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import app.rewind.folder.R

class RecentPlayerProvider : RewindWidgetProvider(WidgetType.RECENT) {
  override fun render(context: Context, id: Int, config: WidgetConfig, size: WidgetSize, state: WidgetState): RemoteViews {
    val cards = if (id == 0) listOf("First Light", "Morning", "Afterglow").map {
      RecentCard(state.copy(title = it), it)
    } else RecentCards.read(context)
    val palette = Palette.valueOf(config.theme(state).name)
    val art = cards.map { if (!config.shows("art")) null else WidgetCovers.get(context, it.song, id) { goAsync() } }
    val all = WidgetCommands.intent(context, id, WidgetAction.RECENT)
    val taps = cards.map { WidgetCommands.intent(context, id, WidgetAction.RECENT, it.key) }
    fun layout(count: Int, height: Float = 182f) = RemoteViews(context.packageName, R.layout.rewind_recent).apply {
      setInt(android.R.id.background, "setBackgroundResource", palette.shell)
      setInt(R.id.recent_screen, "setBackgroundResource", palette.screen)
      setTextColor(R.id.recent_title, palette.ink)
      setTextColor(R.id.recent_all, palette.progress)
      setOnClickPendingIntent(R.id.recent_all, all)
      setTextColor(R.id.recent_empty, palette.muted)
      setViewVisibility(R.id.recent_empty, if (cards.isEmpty()) View.VISIBLE else View.GONE)
      setOnClickPendingIntent(R.id.recent_empty, WidgetCommands.intent(context, id, WidgetAction.OPEN))
      if (Build.VERSION.SDK_INT >= 31) {
        // Center the cards in tall cells. Always reset the height on host reapply.
        val row = (height - 66f).coerceIn(52f, 164f)
        setViewLayoutHeight(R.id.recent_row, row, android.util.TypedValue.COMPLEX_UNIT_DIP)
      }
      removeAllViews(R.id.recent_row)
      cards.take(count).forEachIndexed { i, card ->
        val song = card.song
        val playing = state.status == Status.PLAYING && state.trackId == song.trackId
        addView(R.id.recent_row, RemoteViews(context.packageName, R.layout.recent_card).apply {
          setTextViewText(R.id.card_title, song.title)
          setTextViewText(R.id.card_artist, song.artist)
          setTextColor(R.id.card_title, if (playing) palette.progress else palette.ink)
          setTextColor(R.id.card_artist, palette.muted)
          setImageViewResource(R.id.card_mark, if (playing) R.drawable.recent_playing else R.drawable.recent_play)
          setViewVisibility(R.id.art_box, if (config.shows("art")) View.VISIBLE else View.GONE)
          setViewVisibility(R.id.text_mark, if (config.shows("art")) View.GONE else View.VISIBLE)
          setImageViewResource(R.id.text_mark, if (playing) R.drawable.recent_playing else R.drawable.recent_play)
          val cover = art[i]
          if (cover != null) setImageViewBitmap(R.id.card_art, cover)
          else setImageViewResource(R.id.card_art, R.drawable.rewind_record)
          setContentDescription(R.id.card, (if (playing) "Playing, " else "Open, ") + song.title + ", " + song.artist)
          setOnClickPendingIntent(R.id.card, taps[i])
        })
      }
    }
    if (id != 0 && Build.VERSION.SDK_INT >= 31) {
      val manager = android.appwidget.AppWidgetManager.getInstance(context)
      @Suppress("DEPRECATION")
      val sizes = manager.getAppWidgetOptions(id)
        .getParcelableArrayList<SizeF>(android.appwidget.AppWidgetManager.OPTION_APPWIDGET_SIZES)
      if (!sizes.isNullOrEmpty() && sizes.size <= 16) {
        return RemoteViews(sizes.associateWith { layout(recentCount(it.width), it.height) })
      }
    }
    return if (id != 0 && Build.VERSION.SDK_INT >= 31) RemoteViews(mapOf(
      SizeF(180f, 110f) to layout(2), SizeF(270f, 110f) to layout(3), SizeF(410f, 110f) to layout(4)
    )) else layout(if (size.minWidth in 1..269) 2 else 3)
  }
}
