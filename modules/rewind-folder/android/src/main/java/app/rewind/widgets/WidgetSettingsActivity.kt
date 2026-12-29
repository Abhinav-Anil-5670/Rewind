package app.rewind.widgets

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.*

internal val providers = mapOf(
  WidgetType.MINI to MiniPlayerProvider::class.java,
  WidgetType.CLASSIC to ClassicPlayerProvider::class.java,
  WidgetType.POCKET to PocketPlayerProvider::class.java,
  WidgetType.RECENT to RecentPlayerProvider::class.java
)

internal fun installedType(context: Context, id: Int): WidgetType? {
  if (id <= 0) return null
  val owner = AppWidgetManager.getInstance(context).getAppWidgetInfo(id)?.provider ?: return null
  return providers.entries.find { ComponentName(context, it.value) == owner }?.key
}

internal val WidgetType.label get() = when (this) {
  WidgetType.MINI -> "Mini Player"
  WidgetType.CLASSIC -> "Classic Now Playing"
  WidgetType.POCKET -> "Pocket iPod"
  WidgetType.RECENT -> "Recently Played"
  else -> ""
}

class WidgetSettingsActivity : Activity() {
  private fun dp(value: Int) = (resources.displayMetrics.density * value).toInt()
  private val ink = 0xff182833.toInt()
  private val blue = 0xff245c94.toInt()
  private fun panel(color: Int) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(14).toFloat()
  }
  private lateinit var draft: WidgetConfig
  private lateinit var preview: FrameLayout
  private val themes = mutableMapOf<Finish?, Button>()
  private val checks = mutableMapOf<String, Switch>()
  private val store by lazy { WidgetStore(this) }

  override fun onCreate(saved: Bundle?) {
    super.onCreate(saved)
    setResult(RESULT_CANCELED)
    val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)
    val type = installedType(this, id) ?: return finish()
    val original = store.read(id)?.takeIf { it.type == type }
    draft = original ?: WidgetConfig(type)
    if (saved != null) draft = draft.copy(overrideTheme = Finish.entries.find { it.name == saved.getString("finish") },
      flags = draft.options.associateWith { saved.getBoolean(it, draft.shows(it)) })

    val body = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(20), dp(22), dp(20), dp(24))
    }
    val scroll = ScrollView(this).apply {
      setBackgroundColor(0xffedf0f1.toInt())
      addView(body)
      setOnApplyWindowInsetsListener { view, insets ->
        view.setPadding(0, insets.systemWindowInsetTop, 0, insets.systemWindowInsetBottom)
        insets
      }
    }
    fun label(value: String, size: Float, color: Int = ink) {
      body.addView(TextView(this).apply {
        text = value
        textSize = size
        setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        setTextColor(color)
        setPadding(0, dp(8), 0, dp(8))
      })
    }
    fun row() = LinearLayout(this).also { body.addView(it) }
    fun button(row: LinearLayout, title: String, click: () -> Unit): Button {
      val button = Button(this).apply {
        text = title
        isAllCaps = false
        textSize = 15f
        setTextColor(ink)
        background = panel(0xffffffff.toInt())
        setOnClickListener { click() }
      }
      row.addView(button, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(dp(3), dp(3), dp(3), dp(3)) })
      return button
    }
    label("R E W I N D    /    WIDGETS", 12f, blue)
    label(type.label, 25f)
    preview = FrameLayout(this).apply {
      background = panel(0xffcad3da.toInt())
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }
    body.addView(preview, -1, dp(if (type == WidgetType.POCKET) 298 else 204))
    label("Sample preview  ·  Size depends on your launcher", 12f, 0xff516272.toInt())
    label("Theme", 18f)
    listOf(null, Finish.Silver, Finish.Midnight, Finish.Retro).chunked(2).forEach { pair ->
      val line = row()
      pair.forEach { finish ->
        themes[finish] = button(line, finish?.name ?: "Follow app") {
          draft = draft.copy(overrideTheme = finish)
          update()
        }
      }
    }
    label("Display", 18f)
    draft.options.forEach { key ->
      val toggle = Switch(this).apply {
        text = when (key) { "art" -> "Album artwork"; "album" -> "Album name"; else -> "Progress and time" }
        textSize = 16f
        setTextColor(ink)
        minHeight = dp(48)
        setOnCheckedChangeListener { _, checked ->
          if (checked != draft.shows(key)) {
            draft = draft.copy(flags = draft.flags + (key to checked))
            update()
          }
        }
      }
      checks[key] = toggle
      body.addView(toggle)
    }
    button(row(), "Reset to defaults") { draft = draft.reset(); update() }
    val actions = row()
    button(actions, "Cancel") { finish() }
    button(actions, "Save") {
      if (installedType(this, id) != type) return@button finish()
      val current = store.ensure(id, type)
      if (original != null && current.token != original.token) return@button finish()
      store.configure(id, draft.overrideTheme, draft.flags)
      setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
      finish()
    }.apply { background = panel(blue); setTextColor(-1) }
    setContentView(scroll)
    preview.post { update() }
  }

  override fun onSaveInstanceState(out: Bundle) {
    super.onSaveInstanceState(out)
    if (!::draft.isInitialized) return
    out.putString("finish", draft.overrideTheme?.name)
    draft.options.forEach { out.putBoolean(it, draft.shows(it)) }
  }

  private fun update() {
    themes.forEach { (theme, button) ->
      button.isSelected = theme == draft.overrideTheme
      button.background = panel(if (button.isSelected) blue else -1)
      button.setTextColor(if (button.isSelected) -1 else ink)
    }
    checks.forEach { (key, toggle) -> toggle.isChecked = draft.shows(key) }
    val state = WidgetState(theme = WidgetCoordinator.read(this).theme, status = Status.PAUSED,
      title = "First Light", artist = "Rewind Studio", album = "Tidal Forms", positionMs = 47000, durationMs = 185000)
    val provider = when (draft.type) {
      WidgetType.MINI -> MiniPlayerProvider()
      WidgetType.CLASSIC -> ClassicPlayerProvider()
      WidgetType.POCKET -> PocketPlayerProvider()
      WidgetType.RECENT -> RecentPlayerProvider()
      else -> return
    }
    val height = if (draft.type == WidgetType.POCKET) 390 else 182
    val width = if (draft.type == WidgetType.MINI) 160 else 320
    val view = provider.render(this, 0, draft, WidgetSize(width, height, width, height), state).apply(this, preview)
    val scale = minOf(1f, (preview.width - dp(16)).toFloat() / dp(width), (preview.height - dp(16)).toFloat() / dp(height))
    view.scaleX = scale
    view.scaleY = scale
    preview.removeAllViews()
    preview.addView(view, FrameLayout.LayoutParams(dp(width), dp(height), Gravity.CENTER))
  }
}
