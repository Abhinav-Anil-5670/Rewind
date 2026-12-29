package app.rewind.widgets

import android.content.BroadcastReceiver
import android.content.Context
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import java.util.concurrent.Executors

// Main-thread cache. Workers never apply a stale RemoteViews tree. They request
// a new render against the latest state, options and instance configuration.
internal object WidgetCovers {
  private val worker = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())
  private val cache = LruCache<String, Bitmap>(5)
  private val pending = mutableMapOf<String, MutableSet<Int>>()

  fun get(context: Context, state: WidgetState, id: Int, hold: () -> BroadcastReceiver.PendingResult?): Bitmap? {
    val name = state.artwork ?: return null
    cache.get(name)?.let { return it }
    pending[name]?.let { it.add(id); return null }
    val app = context.applicationContext
    val token = hold()
    pending[name] = mutableSetOf(id)
    worker.execute {
      val image = runCatching { state.coverFile(app)?.let(WidgetArt::decode) }.getOrNull()
      main.post {
        try {
          if (image != null) cache.put(name, image)
          val ids = pending.remove(name).orEmpty()
          if (image != null && (WidgetCoordinator.read(app).artwork == name ||
              RecentCards.read(app).any { it.song.artwork == name })) {
            val store = WidgetStore(app)
            ids.filter { store.read(it) != null }.forEach(store::refresh)
          }
        } finally { token?.finish() }
      }
    }
    return null
  }
}
