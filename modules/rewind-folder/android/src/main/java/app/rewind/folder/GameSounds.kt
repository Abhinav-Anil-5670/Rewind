package app.rewind.folder

import android.media.AudioAttributes
import android.media.SoundPool
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin

// A bounded bank of short, original pitch sweeps. No audio focus or media session.
internal class GameSounds {
  private val samples = mutableMapOf<String, Int>()
  private var bank: SoundPool? = null
  private var closed = false

  @Synchronized fun prepare(cache: File) {
    if (bank != null || closed) return
    val pool = SoundPool.Builder().setMaxStreams(2).setAudioAttributes(
      AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    ).build()
    try {
      fun load(name: String, start: Int, end: Int, ms: Int, pulses: Int) {
        val file = File.createTempFile("lcd", ".wav", cache)
        try {
          file.writeBytes(sweep(start, end, ms, pulses))
          samples[name] = pool.load(file.absolutePath, 1)
        } finally {
          file.delete()
        }
      }
      load("food", 570, 990, 68, 1)
      load("over", 315, 92, 290, 2)
      load("record", 660, 1260, 175, 2)
      load("victory", 415, 1480, 390, 4)
      bank = pool
    } catch (error: Exception) {
      pool.release()
      throw error
    }
  }

  @Synchronized fun play(event: String, gain: Double) {
    val id = samples[event] ?: return
    val level = gain.coerceIn(0.0, 1.0).toFloat()
    bank?.play(id, level, level, 1, 0, 1f)
  }

  @Synchronized fun close() {
    closed = true
    bank?.release()
    bank = null
  }

  private fun sweep(start: Int, end: Int, ms: Int, pulses: Int): ByteArray {
    val rate = 22050
    val count = rate * ms / 1000
    val data = ByteBuffer.allocate(44 + count * 2).order(ByteOrder.LITTLE_ENDIAN)
    data.put("RIFF".toByteArray()).putInt(36 + count * 2).put("WAVEfmt ".toByteArray())
    data.putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
    data.put("data".toByteArray()).putInt(count * 2)
    var phase = 0.0
    repeat(count) { i ->
      val t = i.toDouble() / count
      phase += 2 * PI * (start + (end - start) * t) / rate
      val envelope = sin(PI * pulses * t)
      val tone = sin(phase) + 0.22 * sin(3 * phase)
      data.putShort((14500 * tone * envelope * envelope).toInt().toShort())
    }
    return data.array()
  }
}
