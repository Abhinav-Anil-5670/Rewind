package app.rewind.folder

import android.media.AudioAttributes
import android.media.SoundPool
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// UI effects never request audio focus or register a MediaSession.
class RewindClickModule : Module() {
  private val games = GameSounds()
  private var pool: SoundPool? = null
  @Volatile private var sample = 0

  private fun dispose() {
    pool?.release()
    pool = null
    sample = 0
  }

  override fun definition() = ModuleDefinition {
    Name("RewindClick")
    Function("prepare") { uri: String ->
      dispose()
      val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      val sound = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(attributes).build()
      pool = sound
      sound.setOnLoadCompleteListener { loaded, id, status ->
        if (loaded === pool && status == 0) sample = id
      }
      check(sound.load(requireNotNull(Uri.parse(uri).path), 1) != 0)
    }
    Function("tick") { gain: Double ->
      val level = gain.toFloat().coerceIn(0f, 0.28f)
      if (sample != 0) pool?.play(sample, level, level, 1, 0, 1f)
      Unit
    }
    Function("dispose") { dispose() }
    AsyncFunction("prepareGame") {
      games.prepare(requireNotNull(appContext.reactContext).cacheDir)
    }
    AsyncFunction("gameEffect") { event: String, gain: Double -> games.play(event, gain) }
    OnDestroy {
      games.close()
      dispose()
    }
  }
}
