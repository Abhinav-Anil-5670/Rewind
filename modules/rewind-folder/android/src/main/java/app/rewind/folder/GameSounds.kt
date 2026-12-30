package app.rewind.folder

import android.media.AudioAttributes
import android.media.SoundPool
import android.os.SystemClock
import android.util.Log
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin

// Short original PCM effects only. Never acquire audio focus or register a session.
internal class GameSounds {
  private val samples = mutableMapOf<String, Int>()
  private val ready = mutableSetOf<Int>()
  private data class Pending(val event: String, val level: Float, val time: Long)
  private val waiting = mutableListOf<Pending>()
  private var bank: SoundPool? = null
  private var closed = false

  @Synchronized fun prepare(cache: File) {
    if (bank != null || closed) return
    val pool = SoundPool.Builder().setMaxStreams(2).setAudioAttributes(
      AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    ).build()
    bank = pool
    pool.setOnLoadCompleteListener { source, id, status ->
      synchronized(this) {
        if (source !== bank) return@synchronized
        if (status == 0) ready.add(id)
        waiting.removeAll { request ->
          val expired = SystemClock.elapsedRealtime() - request.time > 250
          val match = samples[request.event] == id
          if (match && !expired && status == 0) emit(source, id, request)
          expired || match
        }
      }
    }
    try {
      val events = listOf("start", "over", "food", "food-record", "food-level",
        "food-level-record", "food-victory", "food-victory-record")
      for (name in events) {
        val file = File.createTempFile("lcd", ".wav", cache)
        try {
          file.writeBytes(clip(name))
          val id = pool.load(file.absolutePath, 1)
          check(id != 0)
          samples[name] = id
        } finally {
          file.delete()
        }
      }
    } catch (error: Exception) {
      release()
      throw error
    }
  }

  @Synchronized fun play(event: String, gain: Double) {
    if (closed || !gain.isFinite() || gain <= 0) return
    val request = Pending(event, gain.coerceAtMost(1.0).toFloat(), SystemClock.elapsedRealtime())
    val id = samples[event]
    val pool = bank
    if (pool != null && id != null && id in ready) emit(pool, id, request)
    else {
      // Include a first press racing asynchronous preparation. Never replay stale cues.
      if (waiting.size == 4) waiting.removeAt(0)
      waiting.add(request)
    }
  }

  private fun emit(pool: SoundPool, id: Int, request: Pending) {
    val stream = pool.play(id, request.level, request.level, 1, 0, 1f)
    if (Log.isLoggable("RewindGame", Log.DEBUG)) {
      Log.d("RewindGame", "${request.event} gain=${request.level} stream=$stream")
    }
  }

  private fun release() {
    bank?.release()
    bank = null
    waiting.clear()
    ready.clear()
    samples.clear()
  }

  @Synchronized fun close() {
    closed = true
    release()
  }

  // An apple and its accents share a single sample. Soft envelopes taper each
  // pulse at both ends and keep the worst-case peak below half scale.
  private data class Tone(val start: Int, val end: Int, val ms: Int)
  private fun clip(event: String): ByteArray {
    val tones = when (event) {
      "start" -> mutableListOf(Tone(360, 545, 95))
      "over" -> mutableListOf(Tone(340, 100, 230))
      else -> mutableListOf(Tone(620, 925, 72))
    }
    if ("level" in event) tones.add(Tone(480, 825, 98))
    if ("record" in event) tones.add(Tone(815, 1100, 110))
    if ("victory" in event) tones.addAll(listOf(Tone(540, 540, 65), Tone(875, 875, 78), Tone(720, 980, 146)))
    val rate = 22050
    val count = tones.sumOf { rate * it.ms / 1000 }
    val data = ByteBuffer.allocate(44 + count * 2).order(ByteOrder.LITTLE_ENDIAN)
    data.put("RIFF".toByteArray()).putInt(36 + count * 2).put("WAVEfmt ".toByteArray())
    data.putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
    data.put("data".toByteArray()).putInt(count * 2)
    for (tone in tones) {
      var phase = 0.0
      val length = rate * tone.ms / 1000
      repeat(length) { i ->
        val t = i.toDouble() / (length - 1)
        phase += 2 * PI * (tone.start + (tone.end - tone.start) * t) / rate
        val envelope = sin(PI * t)
        data.putShort((14500 * (sin(phase) + 0.1 * sin(2 * phase)) * envelope * envelope).toInt().toShort())
      }
    }
    return data.array()
  }
}
