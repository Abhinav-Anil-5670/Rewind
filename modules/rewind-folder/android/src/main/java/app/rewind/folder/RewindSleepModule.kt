package app.rewind.folder

import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.sharedobjects.SharedRef

// Operates on Expo Audio's existing playlist. All player access is on its main looper.
@UnstableApi
class RewindSleepModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var token = 0
  private var deadline = 0L
  private var player: ExoPlayer? = null
  private var boundary: Player.Listener? = null

  private fun clear() {
    main.removeCallbacks(checkDeadline)
    boundary?.let { listener ->
      player?.let {
        it.removeListener(listener)
        it.setPauseAtEndOfMediaItems(false)
      }
    }
    boundary = null
    player = null
    token = 0
  }

  private fun finish(skipped: Boolean = false) {
    val id = token
    clear()
    sendEvent("expired", mapOf("token" to id, "skipped" to skipped))
  }

  private val checkDeadline = object : Runnable {
    override fun run() {
      val current = player ?: return
      if (deadline == 0L) return
      main.removeCallbacks(this)
      val left = deadline - System.currentTimeMillis()
      if (left > 0) {
        main.postDelayed(this, left)
        return
      }
      if (current.playWhenReady) current.pause()
      finish()
    }
  }

  private fun arm(current: ExoPlayer, until: Long, id: Int) {
    clear()
    token = id
    deadline = until
    player = current
    if (until > 0) {
      checkDeadline.run()
      return
    }
    val index = current.currentMediaItemIndex
    val listener = object : Player.Listener {
      override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        if (token == id && !playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM) {
          finish()
        }
      }
      override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
        if (token == id && current.currentMediaItemIndex != index) finish(true)
      }
    }
    boundary = listener
    current.addListener(listener)
    current.setPauseAtEndOfMediaItems(true)
  }

  override fun definition() = ModuleDefinition {
    Name("RewindSleep")
    Events("expired")
    Function("arm") { playlist: SharedRef<ExoPlayer>, until: Double, id: Int ->
      main.post { arm(playlist.ref, until.toLong(), id) }
      Unit
    }
    Function("cancel") { id: Int ->
      main.post { if (token == id) clear() }
      Unit
    }
    OnActivityEntersForeground { main.post(checkDeadline) }
    OnDestroy { main.post { clear() } }
  }
}
