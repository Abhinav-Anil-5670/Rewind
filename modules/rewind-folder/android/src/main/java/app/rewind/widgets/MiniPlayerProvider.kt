package app.rewind.widgets

import android.content.Context
import android.util.TypedValue
import android.widget.RemoteViews
import app.rewind.folder.R

class MiniPlayerProvider : PlayerWidgetProvider(WidgetType.MINI, R.layout.rewind_mini) {
  internal override fun RemoteViews.bindDisplay(context: Context, id: Int, size: WidgetSize, state: WidgetState,
      model: MiniModel, colors: Palette) {
    setInt(R.id.mini_display, "setBackgroundResource", colors.screen)
    val compact = size.minWidth in 1..139 || size.maxHeight in 1..139
    val scale = context.resources.configuration.fontScale.coerceIn(1f, 1.25f)
    setTextViewTextSize(R.id.mini_title, TypedValue.COMPLEX_UNIT_DIP, scale * (if (compact) 12 else 14))
    setTextViewTextSize(R.id.mini_artist, TypedValue.COMPLEX_UNIT_DIP, scale * (if (compact) 10 else 12))
  }
}
