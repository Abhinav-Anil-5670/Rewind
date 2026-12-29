package app.rewind.widgets

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock

object WidgetCommands {
  private const val ID = "widgetId"
  private const val TOKEN = "widgetToken"
  private const val GENERATION = "playerGeneration"
  private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT

  fun intent(context: Context, id: Int, action: WidgetAction, card: String? = null): PendingIntent? {
    if (id == 0) return null // Synthetic preview, never create a live capability.
    val config = requireNotNull(WidgetStore(context).read(id))
    val launch = action.navigation
    val target = if (launch) {
      requireNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    } else Intent(context, WidgetCommandReceiver::class.java)
    // Extras alone are not part of PendingIntent identity. Keep an immutable
    // action per operation and instance. Never accept a URI, file or queue.
    target.action = context.packageName + ".widgets." + action.name
    target.putExtra(ID, id).putExtra(TOKEN, config.token)
    if (card != null) target.data = Uri.fromParts("rewind-recent", card, null)
    if (launch) return PendingIntent.getActivity(context, id, target, FLAGS)
    // Preserve the old generation on already-issued controls. Updating extras
    // alone could silently retarget a stale button after a queue replacement.
    target.data = Uri.fromParts("rewind-widget", WidgetCoordinator.generation, null)
    target.putExtra(GENERATION, WidgetCoordinator.generation)
    return PendingIntent.getBroadcast(context, id, target, FLAGS)
  }

  private fun valid(context: Context, intent: Intent, action: WidgetAction): Boolean {
    val id = intent.getIntExtra(ID, -1)
    if (id <= 0) return false
    val config = WidgetStore(context).read(id) ?: return false
    return config.token == intent.getStringExtra(TOKEN) &&
      config.type.accepts(action) && installedType(context, id) == config.type
  }

  internal fun destination(context: Context, intent: Intent): WidgetAction? {
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
    val route = when (intent.action) {
      context.packageName + ".widgets.NOW_PLAYING" -> WidgetAction.NOW_PLAYING
      context.packageName + ".widgets.MAIN_MENU" -> WidgetAction.MAIN_MENU
      context.packageName + ".widgets.RECENT" -> WidgetAction.RECENT
      else -> return null
    }
    return route.takeIf { valid(context, intent, it) }
  }

  @Synchronized
  fun takeDestination(context: Context, intent: Intent?): String? {
    if (intent == null) return null
    val route = destination(context, intent) ?: return null
    intent.removeExtra(TOKEN)
    if (route == WidgetAction.RECENT && intent.data != null) {
      if (intent.scheme != "rewind-recent") return null
      val card = RecentCards.read(context).find { it.key == intent.data?.schemeSpecificPart }
      return card?.let { "CARD:" + it.song.trackId } ?: route.name
    }
    return route.name
  }

  internal fun receive(context: Context, intent: Intent) {
    val action = WidgetAction.entries.find { intent.action == context.packageName + ".widgets." + it.name } ?: return
    if (action.navigation || !valid(context, intent, action)) return
    if (intent.getStringExtra(GENERATION) != WidgetCoordinator.generation) {
      WidgetStore(context).refresh(intent.getIntExtra(ID, -1))
      return
    }
    WidgetCoordinator.execute(action, SystemClock.elapsedRealtime())
  }
}

// Explicit only. No intent filter, exported component, service start or
// deferred autoplay when Android wakes an empty process for a stale tap.
class WidgetCommandReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    runCatching { WidgetCommands.receive(context, intent) }
  }
}
