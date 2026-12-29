package app.rewind.widgets

import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import expo.modules.audio.Playable
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.sharedobjects.SharedRef
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicReference

@UnstableApi
class RewindWidgetsModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val pending = AtomicReference<String?>(null)
  private var serial = 0
  private val owner = Any()

  private fun bind(player: Playable?, raw: String, revision: Int) {
    val context = appContext.reactContext?.applicationContext ?: return
    main.post {
      runCatching {
        WidgetCoordinator.bind(WidgetCoordinator.Binding(owner, context, player, JSONObject(raw)) { action, id ->
          sendEvent("transport", mapOf("action" to action.name, "trackId" to id,
            "revision" to revision, "serial" to ++serial))
        })
      }.onFailure { WidgetCoordinator.detach(owner) }
    }
  }

  private fun detach() {
    main.post { WidgetCoordinator.detach(owner) }
  }

  private fun destination(intent: Intent?) {
    val context = appContext.reactContext ?: return
    runCatching { WidgetCommands.takeDestination(context, intent) }.getOrNull()?.let {
      pending.set(it)
      sendEvent("destination")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("RewindWidgets")
    Events("transport", "destination")
    Function("bindPlayer") { playlist: SharedRef<ExoPlayer>, raw: String, revision: Int ->
      bind(playlist as? Playable, raw, revision)
    }
    Function("idle") { raw: String, revision: Int -> bind(null, raw, revision) }
    Function("detach") { detach() }
    Function("installedWidgets") {
      val context = appContext.reactContext ?: return@Function emptyList<Map<String, String>>()
      val manager = android.appwidget.AppWidgetManager.getInstance(context)
      val store = WidgetStore(context)
      providers.flatMap { (type, provider) ->
        manager.getAppWidgetIds(android.content.ComponentName(context, provider)).sorted().mapNotNull { id ->
          if (installedType(context, id) != type) null else mapOf("id" to id.toString(),
            "title" to type.label, "theme" to (store.read(id)?.overrideTheme?.name ?: "Follow app"))
        }
      }
    }
    Function("configureWidget") { id: Int ->
      val activity = appContext.currentActivity
      if (activity != null && installedType(activity, id) != null) {
        activity.startActivity(Intent(activity, WidgetSettingsActivity::class.java)
          .putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_ID, id))
      }
    }
    Function("publishRecent") { raw: String ->
      val context = appContext.reactContext?.applicationContext
      if (context != null) main.post { runCatching { RecentCards.publish(context, raw) } }
    }
    Function("consumeDestination") {
      pending.getAndSet(null) ?: appContext.currentActivity?.let { activity ->
        runCatching { WidgetCommands.takeDestination(activity, activity.intent) }.getOrNull()
      }
    }
    OnNewIntent { intent -> destination(intent) }
    OnDestroy { detach() }
  }
}
