package com.uberbond.muse

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONObject
import kotlin.coroutines.resume

/**
 * Lets the agent see and operate any app, the way a person does: read the screen as numbered elements, tap, type,
 * scroll and navigate. Only active after he turns it on in Android's Accessibility settings.
 */
class MuseAccessibility : AccessibilityService() {
    companion object { @Volatile var instance: MuseAccessibility? = null; private set }

    private var elements: List<AccessibilityNodeInfo> = emptyList()

    override fun onServiceConnected() { instance = this }
    override fun onDestroy() { instance = null; super.onDestroy() }
    override fun onUnbind(intent: android.content.Intent?): Boolean { instance = null; return super.onUnbind(intent) }
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    /** The visible screen as numbered, actionable elements. */
    fun read(): String {
        val root = rootInActiveWindow ?: return "Can't read the screen right now (it may be locked or a secure app)."
        val out = mutableListOf<AccessibilityNodeInfo>(); val lines = StringBuilder()
        lines.append("App: ${root.packageName}\n")
        fun walk(n: AccessibilityNodeInfo?, depth: Int) {
            if (n == null || depth > 40 || out.size >= 180) return
            if (!n.isVisibleToUser) return
            val text = n.text?.toString()?.trim().orEmpty(); val desc = n.contentDescription?.toString()?.trim().orEmpty()
            val hint = n.hintText?.toString()?.trim().orEmpty()
            val useful = text.isNotEmpty() || desc.isNotEmpty() || n.isClickable || n.isEditable || n.isScrollable || n.isCheckable
            if (useful) {
                out += n
                val kind = n.className?.toString()?.substringAfterLast('.').orEmpty()
                val flags = listOfNotNull("tap".takeIf { n.isClickable }, "edit".takeIf { n.isEditable }, "scroll".takeIf { n.isScrollable },
                    (if (n.isChecked) "on" else "off").takeIf { n.isCheckable }, "selected".takeIf { n.isSelected }, "disabled".takeIf { !n.isEnabled })
                lines.append("[${out.size}] $kind")
                if (text.isNotEmpty()) lines.append(" \"").append(text.take(120)).append('"')
                if (desc.isNotEmpty() && desc != text) lines.append(" (").append(desc.take(80)).append(')')
                if (hint.isNotEmpty() && text.isEmpty()) lines.append(" hint: ").append(hint.take(60))
                if (flags.isNotEmpty()) lines.append(" {").append(flags.joinToString()).append('}')
                lines.append('\n')
            }
            for (i in 0 until n.childCount) walk(n.getChild(i), depth + 1)
        }
        walk(root, 0)
        elements = out
        if (out.size >= 180) lines.append("(more elements below; scroll to see them)\n")
        return lines.toString()
    }

    private fun target(args: JSONObject): AccessibilityNodeInfo? {
        if (args.has("n")) return elements.getOrNull(args.optInt("n") - 1)
        val t = args.optString("text").trim().lowercase(); if (t.isEmpty()) return null
        if (elements.isEmpty()) read()
        fun label(n: AccessibilityNodeInfo) = (n.text?.toString() ?: n.contentDescription?.toString() ?: "").trim().lowercase()
        return elements.firstOrNull { label(it) == t } ?: elements.firstOrNull { label(it).contains(t) }
    }

    private fun clickable(n: AccessibilityNodeInfo): AccessibilityNodeInfo? { var c: AccessibilityNodeInfo? = n; while (c != null && !c.isClickable) c = c.parent; return c }

    private suspend fun gesture(path: Path, ms: Long): Boolean = suspendCancellableCoroutine { cont ->
        val ok = dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, ms)).build(), object : GestureResultCallback() {
            override fun onCompleted(g: GestureDescription?) { if (cont.isActive) cont.resume(true) }
            override fun onCancelled(g: GestureDescription?) { if (cont.isActive) cont.resume(false) }
        }, null)
        if (!ok && cont.isActive) cont.resume(false)
    }

    private suspend fun tapAt(n: AccessibilityNodeInfo, long: Boolean): Boolean {
        val r = Rect(); n.getBoundsInScreen(r)
        return gesture(Path().apply { moveTo(r.exactCenterX(), r.exactCenterY()) }, if (long) 700 else 60)
    }

    private fun label(n: AccessibilityNodeInfo) = (n.text ?: n.contentDescription ?: n.className?.toString()?.substringAfterLast('.') ?: "").toString().take(60)

    suspend fun run(action: String, args: JSONObject): String = withContext(Dispatchers.Main) {
        val result: String = when (action.lowercase().trim()) {
            "read" -> return@withContext read()
            "tap", "click" -> {
                val n = target(args) ?: return@withContext "No element ${args.optString("n", args.optString("text"))}. Read the screen first."
                val c = clickable(n)
                if (c != null && c.performAction(AccessibilityNodeInfo.ACTION_CLICK)) "Tapped \"${label(n)}\"." else if (tapAt(n, false)) "Tapped \"${label(n)}\" (gesture)." else "Tap failed."
            }
            "long_press" -> {
                val n = target(args) ?: return@withContext "No such element. Read the screen first."
                if (clickable(n)?.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK) == true || tapAt(n, true)) "Long-pressed \"${label(n)}\"." else "Long press failed."
            }
            "type" -> {
                val n = (if (args.has("n")) target(args) else null) ?: rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                    ?: elements.firstOrNull { it.isEditable } ?: return@withContext "No text field found. Tap one first."
                n.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
                val ok = n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply {
                    putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, args.optString("text")) })
                if (ok && args.optBoolean("enter")) n.performAction(android.R.id.accessibilityActionImeEnter)
                if (ok) "Typed \"${args.optString("text").take(60)}\"${if (args.optBoolean("enter")) " and pressed enter" else ""}." else "Typing failed (field may not accept text)."
            }
            "scroll", "swipe" -> {
                val dir = args.optString("direction", "down").lowercase()
                val n = (if (args.has("n")) target(args) else null) ?: elements.firstOrNull { it.isScrollable }
                val act = if (dir == "up" || dir == "left") AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD else AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                if (n != null && (dir == "up" || dir == "down") && n.performAction(act)) "Scrolled $dir." else {
                    val m = resources.displayMetrics; val w = m.widthPixels.toFloat(); val h = m.heightPixels.toFloat()
                    val p = Path().apply { when (dir) {
                        "up" -> { moveTo(w / 2, h * 0.3f); lineTo(w / 2, h * 0.75f) }; "left" -> { moveTo(w * 0.2f, h / 2); lineTo(w * 0.8f, h / 2) }
                        "right" -> { moveTo(w * 0.8f, h / 2); lineTo(w * 0.2f, h / 2) }; else -> { moveTo(w / 2, h * 0.75f); lineTo(w / 2, h * 0.3f) } } }
                    if (gesture(p, 350)) "Swiped $dir." else "Scroll failed."
                }
            }
            "back" -> if (performGlobalAction(GLOBAL_ACTION_BACK)) "Went back." else "Back failed."
            "home" -> if (performGlobalAction(GLOBAL_ACTION_HOME)) "Went home." else "Home failed."
            "recents" -> if (performGlobalAction(GLOBAL_ACTION_RECENTS)) "Opened recent apps." else "Failed."
            "notifications" -> if (performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)) "Opened notifications." else "Failed."
            "wait" -> { delay(args.optLong("ms", 1000).coerceIn(100, 10_000)); "Waited." }
            else -> return@withContext "Unknown screen action \"$action\"."
        }
        delay(900)
        "$result\n\nScreen now:\n${read()}"
    }
}
