package app.rewind.widgets

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Player
import expo.modules.audio.Playable
import org.json.JSONObject
import java.util.UUID

// Process-local, main looper only. No activity reference, independent queue,
// decoder, session, or per-second progress work.
internal object WidgetCoordinator : Player.Listener {
  private val main = Handler(Looper.getMainLooper())
  private var session: Binding? = null
  private var live: WidgetState? = null
  private val gate = CommandGate()
  var generation = UUID.randomUUID().toString()
    private set

  class Binding(
    val owner: Any, val context: Context, val player: Playable?, val data: JSONObject,
    val forward: (WidgetAction, String) -> Unit
  ) {
    val base = WidgetState.metadata(data)
  }

  fun bind(next: Binding) {
    val previous = session
    if (previous?.player !== next.player) {
      previous?.player?.player?.removeListener(this)
      next.player?.player?.addListener(this)
      generation = UUID.randomUUID().toString()
      gate.reset()
    }
    session = next
    publish(next)
  }

  fun detach(owner: Any) {
    val current = session ?: return
    if (current.owner !== owner) return
    session = null
    current.player?.player?.removeListener(this)
    generation = UUID.randomUUID().toString()
    live = null
    schedule(current.context)
  }

  // A resize or addition may come minutes after the last transition.
  // Sample on demand without creating a refresh loop.
  fun read(context: Context): WidgetState = session?.let(::snapshot)
    ?: WidgetState.restore(storage(context).getString("snapshot", null))

  override fun onEvents(player: Player, events: Player.Events) {
    val current = session ?: return
    if (player !== current.player?.player) return
    if (events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_PLAYBACK_STATE_CHANGED,
        Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_POSITION_DISCONTINUITY, Player.EVENT_PLAYER_ERROR,
        Player.EVENT_PLAYBACK_PARAMETERS_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED,
        Player.EVENT_TIMELINE_CHANGED)) publish(current)
  }

  private fun snapshot(binding: Binding): WidgetState {
    val p = binding.player?.player
    val base = binding.base
    val next = when {
      p == null || base.trackId == null -> base
      p.playerError != null -> base.copy(status = Status.UNAVAILABLE)
      // The decoder can move before the JS catalog maps the new index.
      // Never pair the old title or cover with the new clock.
      p.currentMediaItemIndex != binding.data.optInt("index", -1) ->
        base.copy(trackId = null, title = "", artist = "", album = "", artwork = null)
      else -> base.copy(
        status = when {
          binding.data.optBoolean("ended") || p.playbackState == Player.STATE_ENDED -> Status.ENDED
          p.isPlaying -> Status.PLAYING
          p.playbackState != Player.STATE_READY || binding.data.optBoolean("loading") -> Status.LOADING
          else -> Status.PAUSED
        },
        positionMs = p.currentPosition.coerceAtLeast(0),
        durationMs = p.duration.coerceAtLeast(0),
        speed = p.playbackParameters.speed
      )
    }
    return next.copy(updatedAt = System.currentTimeMillis())
  }

  private fun publish(binding: Binding) {
    val next = snapshot(binding)
    if (next.trackId != live?.trackId) generation = UUID.randomUUID().toString()
    live = next
    schedule(binding.context)
  }

  private var scheduled = false
  private var recentMarker: Pair<Finish, String?>? = null
  private fun schedule(context: Context) {
    if (scheduled) return
    scheduled = true
    main.postDelayed({
      scheduled = false
      val store = WidgetStore(context)
      val ids = store.ids()
      if (ids.isNotEmpty()) {
        live?.let { storage(context).edit().putString("snapshot", it.cached()).apply() }
        // History and cover changes already refresh cards directly. A seek
        // alone must not resend up to four bitmaps to every history widget.
        val marker = live?.let { it.theme to (if (it.status == Status.PLAYING) it.trackId else null) }
        ids.forEach { id ->
          if (marker != recentMarker || store.read(id)?.type != WidgetType.RECENT) {
            runCatching { store.refresh(id) }
          }
        }
        recentMarker = marker
      }
    }, 100)
  }

  fun execute(action: WidgetAction, now: Long) {
    val current = session ?: return
    val playable = current.player ?: return
    val p = playable.player
    val state = live ?: return
    val id = state.trackId ?: return
    if (p.playerError != null || p.currentMediaItemIndex != current.data.optInt("index", -1)) return
    val playing = p.playWhenReady && state.status != Status.ENDED
    val command = gate.accept(action, now, state.status, playing) ?: return
    when (command) {
      WidgetAction.PAUSE -> {
        playable.isPaused = false
        if (playing) playable.pause()
      }
      WidgetAction.PLAY -> if (!playing) {
        // Expo installs onPlayRequest to perform its audio-focus checks.
        // Initial lock-screen activation and ended replay belong to Playback.
        if (state.status == Status.ENDED || !current.data.optBoolean("controls")) current.forward(command, id)
        else playable.onPlayRequest?.invoke()
      }
      WidgetAction.NEXT, WidgetAction.PREVIOUS -> {
        if (state.status == Status.ENDED || current.data.optBoolean("boundary")) {
          current.forward(command, id)
          return
        }
        val delta = if (command == WidgetAction.NEXT) 1 else -1
        val index = p.currentMediaItemIndex + delta
        val count = p.mediaItemCount
        when {
          index in 0 until count -> p.seekToDefaultPosition(index)
          state.repeat == "all" && count > 0 -> p.seekToDefaultPosition((index + count) % count)
          delta < 0 -> p.seekTo(0)
        }
      }
      else -> Unit
    }
  }
}
