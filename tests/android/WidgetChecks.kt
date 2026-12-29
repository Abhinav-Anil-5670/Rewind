package app.rewind.widgets

import android.app.Activity
import android.app.Instrumentation
import android.os.Bundle
import org.json.JSONObject

// Run only in the separate, disposable checks APK. No production component.
class WidgetChecks : Instrumentation() {
  override fun onCreate(arguments: Bundle?) {
    super.onCreate(arguments)
    start()
  }

  override fun onStart() {
    val result = Bundle()
    try {
      val input = JSONObject().put("trackId", "d".repeat(64)).put("artwork", "../bad")
      RecentCards.publish(targetContext, "[$input,$input]")
      val card = RecentCards.read(targetContext).single()
      check(card.song.artwork == null)
      RecentCards.publish(targetContext, "[$input]")
      check(RecentCards.read(targetContext).single().key == card.key)
      RecentCards.publish(targetContext, "[]")
      check(RecentCards.read(targetContext).isEmpty())
      check(WidgetAction.RECENT.navigation)
      check(listOf(220f, 270f, 409f, 410f).map(::recentCount) == listOf(2, 3, 3, 4))
      pocketChecks()
      clockChecks()
      miniChecks()
      stateChecks()
      commandChecks()
      configurationChecks()
      result.putString("result", "PASS pocket, classic clock, mini, artwork, state, commands, configuration")
      finish(Activity.RESULT_OK, result)
    } catch (failure: Throwable) {
      result.putString("failure", failure.stackTraceToString())
      finish(Activity.RESULT_CANCELED, result)
    }
  }

  private fun pocketChecks() {
    val song = WidgetState(status = Status.PLAYING, album = "Studio")
    for (tier in PocketLayout.entries) {
      check(PocketLayout.forHeight(tier.height) == tier)
      check(tier.wheel + 28 <= tier.width && tier.wheel / 3 >= 48)
      check(tier.height - tier.wheel >= 120)
      check(tier.showAlbum(song) == (tier != PocketLayout.Compact))
      check(!tier.showAlbum(song.copy(status = Status.STALE)))
      check(!tier.showAlbum(song.copy(album = "")))
      check(!tier.showAlbum(WidgetState()))
    }
    check(PocketLayout.forHeight(0) == PocketLayout.Compact)
    check(!WidgetType.RECENT.accepts(WidgetAction.PLAY))
    check(!WidgetType.POCKET.accepts(WidgetAction.RECENT))
    check(!WidgetType.MINI.accepts(WidgetAction.MAIN_MENU))
    check(WidgetType.POCKET.accepts(WidgetAction.MAIN_MENU))
    check(WidgetType.RECENT.accepts(WidgetAction.RECENT))
    val gate = CommandGate()
    for (action in listOf(WidgetAction.MAIN_MENU, WidgetAction.NOW_PLAYING, WidgetAction.OPEN)) {
      check(action.navigation && gate.accept(action, 0, Status.PLAYING, true) == null)
    }
    for (action in listOf(WidgetAction.PREVIOUS, WidgetAction.NEXT, WidgetAction.TOGGLE)) {
      check(!action.navigation && gate.accept(action, 100, Status.PLAYING, true) != null)
    }
  }

  private fun clockChecks() {
    val live = WidgetState(status = Status.PLAYING, positionMs = 30500, durationMs = 122000)
    fun sample(state: WidgetState, now: Long = 60000) = PlaybackClock.from(state, now)
    check(sample(live) == PlaybackClock("00:30", "02:02", .25f, 29500L))
    val paused = live.copy(status = Status.PAUSED)
    check(sample(paused) == sample(paused, 90000) && sample(paused).base == null)
    check(sample(live, 90000).base == 59500L)
    val seek = sample(live.copy(positionMs = 91500))
    check(seek.elapsed == "01:31" && seek.fraction == .75f && seek.base == -31500L)
    check(sample(live.copy(positionMs = -1)).fraction == 0f)
    check(sample(live.copy(positionMs = 123000)) == PlaybackClock("02:02", "02:02", 1f, null))
    check(sample(live.copy(durationMs = 0)) == PlaybackClock("00:30", "--:--", 0f, 29500L))
    check(sample(live.copy(durationMs = 3661000)).total == "1:01:01")
    check(sample(live.copy(speed = 2f)).base == null)
    check(sample(live.copy(status = Status.ENDED)).base == null)
    for (status in listOf(Status.IDLE, Status.LOADING, Status.UNAVAILABLE, Status.EMPTY, Status.STALE)) {
      check(sample(live.copy(status = status)) == PlaybackClock("--:--", "--:--", 0f, null))
    }
  }

  private fun miniChecks() {
    val track = WidgetState(title = "Long title ".repeat(24), artist = "")
    for (status in Status.entries) {
      val model = MiniModel.from(track.copy(status = status))
      check(model.playing == (status == Status.PLAYING))
      if (status in listOf(Status.PLAYING, Status.PAUSED, Status.ENDED)) {
        check(model.active && model.title == track.title && model.artist == "Unknown Artist")
        check(model.open == WidgetAction.NOW_PLAYING && model.toggle == WidgetAction.TOGGLE)
      } else {
        check(!model.active && model.open == WidgetAction.OPEN && model.toggle == WidgetAction.OPEN)
        check(model.title != track.title)
      }
    }
    check(MiniModel.from(WidgetState()).title == "Library empty")
    val file = java.io.File(targetContext.cacheDir, "synthetic.png")
    try {
      file.writeText("broken")
      check(WidgetArt.decode(file) == null)
      val art = android.graphics.Bitmap.createBitmap(2048, 1536, android.graphics.Bitmap.Config.ARGB_8888)
      file.outputStream().use { art.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
      val cover = checkNotNull(WidgetArt.decode(file))
      check(cover.width == cover.height && cover.width in 1..320)
    } finally {
      file.delete()
    }
  }

  private fun stateChecks() {
    val input = JSONObject().put("version", 1).put("library", true).put("trackId", "a".repeat(64))
      .put("artwork", "../private.jpg").put("theme", "Midnight").put("repeat", "all")
    val state = WidgetState.metadata(input)
    check(state.artwork == null && state.artist == "Unknown Artist")
    val live = state.copy(status = Status.PLAYING, positionMs = 123, durationMs = 456, updatedAt = 500)
    val restored = WidgetState.restore(live.cached(), 510)
    check(restored == live.copy(status = Status.STALE))
    check(WidgetState.restore(live.cached(), 499).trackId == null)
    check(WidgetState.restore(live.cached(), 90000000).trackId == null)
    check(WidgetState.restore("invalid").status == Status.STALE)
    check(WidgetState.metadata(input.put("library", false)).trackId == null)
    check(live.copy(artwork = "b".repeat(64) + ".png").coverFile(targetContext) == null)
  }

  private fun commandChecks() {
    check(!WidgetType.RECENT.accepts(WidgetAction.PLAY))
    check(!WidgetType.POCKET.accepts(WidgetAction.RECENT))
    check(!WidgetType.MINI.accepts(WidgetAction.MAIN_MENU))
    check(WidgetType.POCKET.accepts(WidgetAction.MAIN_MENU))
    check(WidgetType.RECENT.accepts(WidgetAction.RECENT))
    val gate = CommandGate()
    check(gate.accept(WidgetAction.TOGGLE, 0, Status.PAUSED, false) == WidgetAction.PLAY)
    check(gate.accept(WidgetAction.TOGGLE, 30, Status.PLAYING, true) == null)
    check(gate.accept(WidgetAction.TOGGLE, 400, Status.PLAYING, true) == WidgetAction.PAUSE)
    check(gate.accept(WidgetAction.PLAY, 405, Status.PLAYING, true) == null)
    check(gate.accept(WidgetAction.NEXT, 501, Status.PLAYING, true) == WidgetAction.NEXT)
    check(gate.accept(WidgetAction.NEXT, 505, Status.PLAYING, true) == null)
    check(gate.accept(WidgetAction.PREVIOUS, 510, Status.PLAYING, true) == WidgetAction.PREVIOUS)
    for (status in listOf(Status.STALE, Status.EMPTY, Status.UNAVAILABLE, Status.LOADING)) {
      check(gate.accept(WidgetAction.PLAY, 900, status, false) == null)
    }
  }

  private fun configurationChecks() {
    val store = WidgetStore(targetContext)
    val classic = store.ensure(601, WidgetType.CLASSIC)
    check(classic.shows("art") && !classic.shows("album") && classic.shows("progress"))
    check(WidgetConfig(WidgetType.POCKET).shows("album"))
    check(WidgetConfig(WidgetType.RECENT).options == listOf("art"))
    val draft = classic.copy(overrideTheme = Finish.Silver, flags = mapOf("progress" to false))
    check(store.read(601) == classic && draft.reset() == classic)
    store.configure(601, draft.overrideTheme, draft.flags + ("bogus" to true))
    check(store.read(601) == draft)
    store.restore(601, -1, WidgetType.CLASSIC)
    check(store.read(601) == draft)
    store.restore(601, 602, WidgetType.CLASSIC)
    val moved = checkNotNull(store.read(602))
    check(moved.token != draft.token && moved.copy(token = draft.token) == draft)
    check(store.read(601) == null)
    store.ensure(603, WidgetType.CLASSIC)
    store.configure(603, Finish.Retro, emptyMap())
    store.restore(listOf(602 to 603, 603 to 602), WidgetType.CLASSIC)
    check(store.read(602)?.overrideTheme == Finish.Retro)
    check(store.read(603)?.overrideTheme == Finish.Silver)
    check(store.read(603)?.token != moved.token)
    store.remove(603)
    store.remove(602)
    val one = store.ensure(501, WidgetType.MINI)
    val two = store.ensure(502, WidgetType.CLASSIC)
    val other = store.ensure(503, WidgetType.RECENT)
    val pocket = store.ensure(504, WidgetType.POCKET)
    val second = store.ensure(505, WidgetType.POCKET)
    check(pocket.token != second.token)
    for (finish in Finish.entries) {
      val state = WidgetState(theme = finish)
      check(listOf(one, two, other, pocket, second).all { it.theme(state) == finish })
    }
    store.configure(504, Finish.Retro, emptyMap())
    check(store.read(504)?.theme(WidgetState()) == Finish.Retro)
    check(store.read(505)?.theme(WidgetState()) == Finish.Silver)
    store.remove(504)
    check(store.read(504) == null && store.read(505) == second)
    store.remove(505)
    check(two.token != other.token)
    store.remove(503)
    check(store.read(502) == two)
    check(one.token != two.token)
    store.configure(501, Finish.Retro, mapOf("art" to false))
    val reopened = WidgetStore(targetContext)
    val app = WidgetState(theme = Finish.Midnight)
    check(reopened.read(501)?.theme(app) == Finish.Retro)
    check(reopened.read(501)?.flags?.get("art") == false)
    check(reopened.read(502)?.theme(app) == Finish.Midnight)
    storage(targetContext).edit().putString("snapshot", "saved").apply()
    reopened.remove(501)
    check(store.read(501) == null && store.read(502) == two)
    check(storage(targetContext).contains("snapshot"))
    reopened.remove(502)
    check(!storage(targetContext).contains("snapshot"))
  }
}
