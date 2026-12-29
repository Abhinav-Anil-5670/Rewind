package app.rewind.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.widget.RemoteViews
import app.rewind.folder.R

internal enum class Palette(val shell: Int, val screen: Int, val ink: Int, val muted: Int, val key: Int, val progress: Int, val wheelInk: Int) {
  Silver(R.drawable.rewind_silver, R.drawable.rewind_silver_display, 0xff17232b.toInt(), 0xff495965.toInt(), 0xff222d35.toInt(), 0xff416f99.toInt(), 0xff6b7275.toInt()),
  Midnight(R.drawable.rewind_midnight, R.drawable.rewind_midnight_display, Color.WHITE, 0xffb9c6cf.toInt(), 0xfff2f4f5.toInt(), 0xffe0e6ec.toInt(), 0xffd1d4d5.toInt()),
  Retro(R.drawable.rewind_retro, R.drawable.rewind_retro_display, 0xff26391f.toInt(), 0xff425431.toInt(), 0xff374127.toInt(), 0xff43582b.toInt(), 0xff676953.toInt())
}

// All player layouts expose the same display, cover, labels and transport IDs.
abstract class PlayerWidgetProvider(private val kind: WidgetType, private val layout: Int) : RewindWidgetProvider(kind) {
  internal abstract fun RemoteViews.bindDisplay(context: Context, id: Int, size: WidgetSize, state: WidgetState,
      model: MiniModel, colors: Palette)

  override fun render(context: Context, id: Int, config: WidgetConfig, size: WidgetSize, state: WidgetState): RemoteViews {
    val model = MiniModel.from(state)
    val colors = Palette.valueOf(config.theme(state).name)
    return RemoteViews(context.packageName, layout).apply {
      setInt(android.R.id.background, "setBackgroundResource", colors.shell)
      bindDisplay(context, id, size, state, model, colors)
      setTextViewText(R.id.mini_title, model.title)
      setTextViewText(R.id.mini_artist, model.artist)
      setTextColor(R.id.mini_title, colors.ink)
      setTextColor(R.id.mini_artist, colors.muted)
      setOnClickPendingIntent(R.id.mini_display, WidgetCommands.intent(context, id, model.open))
      setContentDescription(R.id.mini_display, model.title + ", " + model.artist +
        if (model.active) ", Open Now Playing" else "")
      fun show(view: Int, enabled: Boolean) = setViewVisibility(view, if (enabled) android.view.View.VISIBLE else android.view.View.GONE)
      show(R.id.mini_art, config.shows("art"))
      if (kind != WidgetType.MINI) {
        val progress = config.shows("progress")
        show(R.id.classic_progress, progress)
        show(R.id.time_strip, progress)
        if (!progress) setChronometer(R.id.classic_elapsed, 0L, null, false)
        val album = model.active && state.album.isNotBlank() && config.shows("album")
        if (kind == WidgetType.CLASSIC) {
          setTextColor(R.id.pocket_album, colors.muted)
          setTextViewText(R.id.pocket_album, state.album)
          show(R.id.pocket_album, album && (!progress || size.maxHeight >= 172))
          if (album && progress) {
            setViewPadding(R.id.classic_label, 0, 0, 0, 0)
            setViewPadding(R.id.mini_artist, 0, 0, 0, 0)
          }
        } else if (!album) show(R.id.pocket_album, false)
      }
      val art = if (model.active && config.shows("art")) WidgetCovers.get(context, state, id) { goAsync() } else null
      if (art == null) setImageViewResource(R.id.mini_art, R.drawable.rewind_record)
      else setImageViewBitmap(R.id.mini_art, art)
      val pocket = kind == WidgetType.POCKET
      fun key(view: Int, icon: Int, action: WidgetAction, description: String) {
        val glyph = requireNotNull(context.getDrawable(icon)).mutate()
        glyph.setTint(if (pocket) colors.wheelInk else colors.key)
        val bitmap = Bitmap.createBitmap(glyph.intrinsicWidth, glyph.intrinsicHeight, Bitmap.Config.ARGB_8888)
        glyph.setBounds(0, 0, bitmap.width, bitmap.height)
        glyph.draw(Canvas(bitmap))
        setImageViewBitmap(view, bitmap)
        setContentDescription(view, if (model.active) description else "Open Rewind")
        setOnClickPendingIntent(view, WidgetCommands.intent(context, id, if (model.active) action else WidgetAction.OPEN))
      }
      key(R.id.mini_previous, R.drawable.rewind_prev, WidgetAction.PREVIOUS, "Previous track")
      key(R.id.mini_next, R.drawable.rewind_next, WidgetAction.NEXT, "Next track")
      key(R.id.mini_toggle, if (pocket) R.drawable.rewind_play_pause else if (model.playing) R.drawable.rewind_pause else R.drawable.rewind_play,
        model.toggle, if (model.playing) "Pause" else "Play")
      for (view in listOf(R.id.mini_previous, R.id.mini_next))
        setInt(view, "setImageAlpha", if (model.active) 255 else 90)
    }
  }
}
