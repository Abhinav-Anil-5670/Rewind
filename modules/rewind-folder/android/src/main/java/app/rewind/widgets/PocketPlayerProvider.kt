package app.rewind.widgets

import android.content.Context
import android.os.Build
import android.util.SizeF
import android.util.TypedValue.COMPLEX_UNIT_DIP
import android.view.View
import android.widget.RemoteViews
import app.rewind.folder.R

private enum class Case(val shell: Int, val bezel: Int, val header: Int, val wheel: Int, val center: Int) {
  Silver(R.drawable.pocket_silver, R.drawable.pocket_silver_bezel, R.drawable.pocket_silver_header,
    R.drawable.pocket_silver_wheel, R.drawable.pocket_silver_center),
  Midnight(R.drawable.pocket_midnight, R.drawable.pocket_midnight_bezel, R.drawable.pocket_midnight_header,
    R.drawable.pocket_midnight_wheel, R.drawable.pocket_midnight_center),
  Retro(R.drawable.pocket_retro, R.drawable.pocket_retro_bezel, R.drawable.pocket_retro_header,
    R.drawable.pocket_retro_wheel, R.drawable.pocket_retro_center)
}

class PocketPlayerProvider : PlayerWidgetProvider(WidgetType.POCKET, R.layout.rewind_pocket) {
  override fun render(context: Context, id: Int, config: WidgetConfig, size: WidgetSize, state: WidgetState): RemoteViews {
    if (id == 0) return super.render(context, id, config, size, state)
    if (Build.VERSION.SDK_INT < 31) return super.render(context, id, config, size.copy(maxHeight = 264), state)
    // Let the host choose again on rotation, even without an options callback.
    return RemoteViews(PocketLayout.entries.associate { tier ->
      SizeF(tier.width.toFloat(), tier.height.toFloat()) to
        super.render(context, id, config, size.copy(maxHeight = tier.height), state)
    })
  }

  internal override fun RemoteViews.bindDisplay(context: Context, id: Int, size: WidgetSize, state: WidgetState,
      model: MiniModel, colors: Palette) {
    val tier = PocketLayout.forHeight(size.maxHeight)
    val finish = Case.valueOf(colors.name)
    val compact = tier == PocketLayout.Compact
    val scale = context.resources.configuration.fontScale.coerceIn(1f, if (compact) 1f else 1.2f)
    fun text(view: Int, dp: Int, ink: Int) {
      setTextViewTextSize(view, COMPLEX_UNIT_DIP, dp * scale)
      setTextColor(view, ink)
    }
    fun paint(view: Int, drawable: Int) = setInt(view, "setBackgroundResource", drawable)
    paint(android.R.id.background, finish.shell)
    paint(R.id.mini_display, finish.bezel)
    paint(R.id.pocket_header, finish.header)
    paint(R.id.pocket_wheel, finish.wheel)
    paint(R.id.pocket_center, finish.center)
    if (Build.VERSION.SDK_INT >= 31) {
      val gap = when (tier) {
        PocketLayout.Compact, PocketLayout.Regular -> 7f
        PocketLayout.Tall -> 12f
        PocketLayout.Narrow -> 26f
        else -> 18f
      }
      setViewLayoutHeight(R.id.pocket_brand, gap + 12f, COMPLEX_UNIT_DIP)
      setViewLayoutMargin(R.id.pocket_wheel, RemoteViews.MARGIN_TOP, gap, COMPLEX_UNIT_DIP)
      setViewLayoutMargin(R.id.pocket_wheel, RemoteViews.MARGIN_BOTTOM, gap, COMPLEX_UNIT_DIP)
      setViewLayoutWidth(R.id.pocket_wheel, tier.wheel.toFloat(), COMPLEX_UNIT_DIP)
      setViewLayoutHeight(R.id.pocket_wheel, tier.wheel.toFloat(), COMPLEX_UNIT_DIP)
    }
    val pad = (context.resources.displayMetrics.density * (if (compact) 2 else 6)).toInt()
    setViewPadding(R.id.pocket_body, 0, pad, 0, pad)
    setTextColor(R.id.pocket_brand, colors.muted)
    text(R.id.pocket_menu, if (tier.wheel >= 200) 13 else 11, colors.wheelInk)
    for (view in listOf(R.id.classic_elapsed, R.id.classic_fixed, R.id.classic_total)) {
      text(view, if (tier.wheel >= 200) 13 else 10, colors.ink)
    }
    text(R.id.classic_label, tier.title - 2, colors.ink)
    text(R.id.mini_title, tier.title, colors.ink)
    text(R.id.mini_artist, tier.title - 2, colors.muted)
    text(R.id.pocket_album, tier.title - 3, colors.muted)
    setTextViewText(R.id.pocket_album, if (model.active) state.album else "")
    setViewVisibility(R.id.pocket_album, if (tier.showAlbum(state)) View.VISIBLE else View.GONE)
    setTextViewText(R.id.pocket_status, when {
      !model.active -> ""
      model.playing -> "▶"
      else -> "Ⅱ"
    })
    setTextColor(R.id.pocket_status, colors.ink)
    bindClock(state, colors)
    setOnClickPendingIntent(R.id.pocket_menu, WidgetCommands.intent(context, id, WidgetAction.MAIN_MENU))
    setOnClickPendingIntent(R.id.pocket_center, WidgetCommands.intent(context, id, WidgetAction.NOW_PLAYING))
  }
}
