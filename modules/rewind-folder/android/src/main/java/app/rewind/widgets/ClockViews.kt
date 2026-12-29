package app.rewind.widgets

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import app.rewind.folder.R

internal fun RemoteViews.bindClock(state: WidgetState, colors: Palette) {
  val clock = PlaybackClock.from(state, SystemClock.elapsedRealtime())
  for (view in listOf(R.id.classic_elapsed, R.id.classic_fixed, R.id.classic_total)) setTextColor(view, colors.ink)
  setTextViewText(R.id.classic_total, clock.total)
  setTextViewText(R.id.classic_fixed, clock.elapsed)
  val live = clock.base != null
  setChronometer(R.id.classic_elapsed, clock.base ?: 0L, null, live)
  setViewVisibility(R.id.classic_elapsed, if (live) View.VISIBLE else View.GONE)
  setViewVisibility(R.id.classic_fixed, if (live) View.GONE else View.VISIBLE)
  // A small stretched strip avoids API-specific progress tint methods.
  val strip = Bitmap.createBitmap(512, 8, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(strip)
  val ink = Paint(Paint.ANTI_ALIAS_FLAG)
  ink.color = colors.ink
  ink.alpha = 48
  canvas.drawRoundRect(0f, 0f, 512f, 8f, 4f, 4f, ink)
  ink.color = colors.progress
  canvas.drawRoundRect(0f, 0f, 512f * clock.fraction, 8f, 4f, 4f, ink)
  setImageViewBitmap(R.id.classic_progress, strip)
}
