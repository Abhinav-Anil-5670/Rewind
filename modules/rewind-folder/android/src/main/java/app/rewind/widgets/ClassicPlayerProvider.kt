package app.rewind.widgets

import android.content.Context
import android.util.TypedValue
import android.widget.RemoteViews
import app.rewind.folder.R

class ClassicPlayerProvider : PlayerWidgetProvider(WidgetType.CLASSIC, R.layout.rewind_classic) {
  internal override fun RemoteViews.bindDisplay(context: Context, id: Int, size: WidgetSize, state: WidgetState,
      model: MiniModel, colors: Palette) {
    setInt(R.id.classic_screen, "setBackgroundResource", colors.screen)
    setOnClickPendingIntent(R.id.mini_art, WidgetCommands.intent(context, id, model.open))
    setContentDescription(R.id.mini_art, if (model.active) "Open Now Playing" else "Open Rewind")

    // Reset padding and type on every render, including launcher reapply after resize.
    val roomy = size.maxHeight >= 186
    val compact = size.maxHeight < 156
    val scale = context.resources.configuration.fontScale.coerceIn(1f, if (roomy) 1.25f else 1f)
    val pad = (context.resources.displayMetrics.density * when {
      roomy -> 8
      compact -> 0
      else -> 3
    }).toInt()
    setViewPadding(R.id.classic_label, 0, pad, 0, pad)
    setViewPadding(R.id.mini_artist, 0, 0, 0, pad)
    setViewPadding(R.id.mini_display, 0, 0, 0, pad)
    fun type(view: Int, small: Int, normal: Int, large: Int) {
      val dp = if (roomy) large else if (compact) small else normal
      setTextViewTextSize(view, TypedValue.COMPLEX_UNIT_DIP, dp * scale)
    }
    type(R.id.mini_title, 12, 14, 18)
    type(R.id.mini_artist, 10, 12, 14)
    type(R.id.classic_label, 10, 11, 12)
    type(R.id.classic_elapsed, 10, 11, 12)
    type(R.id.classic_fixed, 10, 11, 12)
    type(R.id.classic_total, 10, 11, 12)
    setTextColor(R.id.classic_label, colors.muted)
    bindClock(state, colors)
  }
}
