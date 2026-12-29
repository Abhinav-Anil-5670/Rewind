package app.rewind.widgets

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File

internal object WidgetArt {
  fun decode(file: File): Bitmap? {
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true; inSampleSize = 1 }
    BitmapFactory.decodeFile(file.path, opts)
    val edge = maxOf(opts.outWidth, opts.outHeight)
    if (edge !in 1..32768 || minOf(opts.outWidth, opts.outHeight) < 1) return null
    while (edge / opts.inSampleSize > 512) opts.inSampleSize *= 2
    opts.inJustDecodeBounds = false
    val source = BitmapFactory.decodeFile(file.path, opts) ?: return null
    val side = minOf(source.width, source.height)
    val crop = Bitmap.createBitmap(source, (source.width - side) / 2, (source.height - side) / 2, side, side)
    return if (side > 320) Bitmap.createScaledBitmap(crop, 320, 320, true) else crop
  }
}
