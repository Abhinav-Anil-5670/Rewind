package app.rewind.widgets

import android.app.Activity
import android.content.Context
import android.content.Intent
import expo.modules.core.BasePackage
import expo.modules.core.interfaces.ReactActivityLifecycleListener

// A retained Android task can receive onNewIntent before ReactHost has a
// context. Keep the very same validated intent for the mount-time consumer.
// A warm delivery removes its token, so the fallback cannot also play it.
class WidgetIntentPackage : BasePackage() {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> {
    val activity = activityContext as? Activity ?: return emptyList()
    return listOf(object : ReactActivityLifecycleListener {
      override fun onNewIntent(intent: Intent?): Boolean {
        if (intent != null && runCatching { WidgetCommands.destination(activity, intent) }.getOrNull() != null) {
          activity.intent = intent
        }
        return false
      }
    })
  }
}
