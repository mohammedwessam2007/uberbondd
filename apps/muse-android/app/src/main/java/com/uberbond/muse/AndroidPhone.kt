package com.uberbond.muse

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.media.MediaScannerConnection
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.StatFs
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.Settings as AndroidSettings
import android.view.KeyEvent
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.URLEncoder
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Base64

/** Android implementation of the agent's phone tools. */
class AndroidPhone(
    private val ctx: Context,
    private val workspace: () -> Workspace,
    private val baseUrl: String,
    private val apiKey: String,
    private val http: Http,
    private val imagePrices: Map<String, Double>,
) : Phone {
    override val screenReady get() = MuseAccessibility.instance != null

    private fun start(i: Intent): String = runCatching {
        ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); "ok"
    }.getOrElse { "failed: ${it.message}" }

    data class App(val label: String, val pkg: String)

    fun apps(): List<App> {
        val pm = ctx.packageManager
        return pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { App(it.loadLabel(pm).toString(), it.activityInfo.packageName) }.distinctBy { it.pkg }.sortedBy { it.label.lowercase() }
    }

    fun findApp(name: String): App? {
        val n = name.trim().lowercase(); val all = apps()
        return all.firstOrNull { it.label.lowercase() == n || it.pkg == n } ?: all.firstOrNull { it.label.lowercase().startsWith(n) }
            ?: all.firstOrNull { it.label.lowercase().contains(n) } ?: all.firstOrNull { it.pkg.contains(n.replace(" ", "")) }
    }

    fun launch(name: String): String {
        val app = findApp(name) ?: return "No app called \"$name\". Use list_apps to see what's installed."
        val i = ctx.packageManager.getLaunchIntentForPackage(app.pkg) ?: return "${app.label} can't be opened directly."
        val r = start(i)
        return if (r == "ok") "Opened ${app.label}." else "Could not open ${app.label}: $r"
    }

    private fun time(s: String): Long? = runCatching { LocalDateTime.parse(s.trim().removeSuffix("Z").take(19)).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() }.getOrNull()
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

    override suspend fun act(action: String, args: JSONObject): String = withContext(Dispatchers.Main) {
        fun s(k: String) = args.optString(k)
        when (action.lowercase().trim()) {
            "open_app" -> launch(s("name"))
            "list_apps" -> apps().filter { s("query").isBlank() || it.label.contains(s("query"), true) }.joinToString("\n") { "${it.label} (${it.pkg})" }.ifBlank { "No matching apps." }
            "open_url" -> start(Intent(Intent.ACTION_VIEW, Uri.parse(s("url")))).let { if (it == "ok") "Opened ${s("url")}" else it }
            "set_alarm" -> start(Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, args.optInt("hour")).putExtra(AlarmClock.EXTRA_MINUTES, args.optInt("minute"))
                .putExtra(AlarmClock.EXTRA_MESSAGE, s("label").ifBlank { "Muse" }).putExtra(AlarmClock.EXTRA_SKIP_UI, true).apply {
                    args.optJSONArray("days")?.let { d -> putExtra(AlarmClock.EXTRA_DAYS, ArrayList((0 until d.length()).map { d.getInt(it) })) }
                }).let { if (it == "ok") "Alarm set for %02d:%02d.".format(java.util.Locale.ROOT, args.optInt("hour"), args.optInt("minute")) else it }
            "set_timer" -> start(Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, args.optInt("seconds"))
                .putExtra(AlarmClock.EXTRA_MESSAGE, s("label").ifBlank { "Muse" }).putExtra(AlarmClock.EXTRA_SKIP_UI, true)).let { if (it == "ok") "Timer started: ${args.optInt("seconds")} s." else it }
            "clipboard_get" -> (ctx.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.coerceToText(ctx)?.toString())
                ?.let { "Clipboard: $it" } ?: "Clipboard is empty or unreadable while Muse is in the background."
            "clipboard_set" -> { ctx.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Muse", s("text"))); "Copied to clipboard." }
            "sms" -> start(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + s("to"))).putExtra("sms_body", s("text"))).let { if (it == "ok") "Message ready in the SMS app; he presses send." else it }
            "email" -> start(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")).putExtra(Intent.EXTRA_EMAIL, arrayOf(s("to")))
                .putExtra(Intent.EXTRA_SUBJECT, s("subject")).putExtra(Intent.EXTRA_TEXT, s("body"))).let { if (it == "ok") "Email drafted; he presses send." else it }
            "whatsapp" -> start(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + s("to").filter { it.isDigit() } + "?text=" + enc(s("text")))))
                .let { if (it == "ok") "WhatsApp opened with the message; he presses send." else it }
            "share" -> start(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, s("text")), "Share")).let { if (it == "ok") "Share sheet opened." else it }
            "call" -> start(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + s("number")))).let { if (it == "ok") "Dialer opened with ${s("number")}; he presses call." else it }
            "calendar_add" -> {
                val b = time(s("start")) ?: return@withContext "start must be ISO like 2026-12-05T15:00"
                start(Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE, s("title"))
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, b).putExtra(CalendarContract.EXTRA_EVENT_END_TIME, time(s("end")) ?: (b + 3_600_000))
                    .putExtra(CalendarContract.Events.EVENT_LOCATION, s("location")).putExtra(CalendarContract.Events.DESCRIPTION, s("description")))
                    .let { if (it == "ok") "Calendar opened with the event filled in; he taps save." else it }
            }
            "maps" -> start(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + enc(s("query"))))).let { if (it == "ok") "Maps opened for ${s("query")}." else it }
            "device_info" -> deviceInfo()
            "notify" -> { notify(ctx, s("title").ifBlank { "Muse" }, s("text")); "Notification posted." }
            "flashlight" -> runCatching {
                val cm = ctx.getSystemService(CameraManager::class.java)
                val id = cm.cameraIdList.first { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
                cm.setTorchMode(id, args.optBoolean("on", true)); "Flashlight ${if (args.optBoolean("on", true)) "on" else "off"}."
            }.getOrElse { "Flashlight failed: ${it.message}" }
            "media" -> {
                val key = when (s("command").lowercase()) { "play" -> KeyEvent.KEYCODE_MEDIA_PLAY; "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE; "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
                    "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS; else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE }
                val am = ctx.getSystemService(AudioManager::class.java)
                am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, key)); am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, key)); "Media: ${s("command")}."
            }
            "volume" -> runCatching {
                val am = ctx.getSystemService(AudioManager::class.java); val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                am.setStreamVolume(AudioManager.STREAM_MUSIC, (args.optInt("level", 50).coerceIn(0, 100) * max + 50) / 100, 0); "Media volume ${args.optInt("level", 50)}%."
            }.getOrElse { "Volume change blocked: ${it.message}" }
            "settings" -> start(Intent(when (s("page").lowercase()) {
                "wifi" -> AndroidSettings.ACTION_WIFI_SETTINGS; "bluetooth" -> AndroidSettings.ACTION_BLUETOOTH_SETTINGS
                "battery" -> Intent.ACTION_POWER_USAGE_SUMMARY; "display" -> AndroidSettings.ACTION_DISPLAY_SETTINGS
                "apps" -> AndroidSettings.ACTION_APPLICATION_SETTINGS; "location" -> AndroidSettings.ACTION_LOCATION_SOURCE_SETTINGS
                else -> AndroidSettings.ACTION_SETTINGS })).let { if (it == "ok") "Settings opened." else it }
            else -> "Unknown phone action \"$action\". Actions: ${PhoneSpec.ACTIONS.joinToString { it.substringBefore(' ') }}"
        }
    }

    private fun deviceInfo(): String {
        val bm = ctx.getSystemService(BatteryManager::class.java)
        val st = StatFs("/storage/emulated/0")
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        val caps = runCatching { cm.getNetworkCapabilities(cm.activeNetwork) }.getOrNull()
        val net = when { caps == null -> "offline"; caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile data"; else -> "connected" }
        return buildString {
            append("Device: ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}\n")
            append("Battery: ${bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)}%${if (bm.isCharging) " (charging)" else ""}\n")
            append("Storage free: ${Workspace.human(st.availableBytes)} of ${Workspace.human(st.totalBytes)}\n")
            append("Network: $net\nTime zone: ${ZoneId.systemDefault()}, now ${LocalDateTime.now().withNano(0)}\nLanguage: ${java.util.Locale.getDefault()}")
        }
    }

    override suspend fun screen(action: String, args: JSONObject): String {
        if (action == "open_app") return withContext(Dispatchers.Main) { launch(args.optString("name")) }.let { r ->
            if (MuseAccessibility.instance != null) { kotlinx.coroutines.delay(1500); r + "\n\n" + MuseAccessibility.instance!!.read() } else r
        }
        val svc = MuseAccessibility.instance ?: return "Screen control is off. Turn on Muse in Settings → Accessibility (Settings → Computer access shows how)."
        return svc.run(action, args)
    }

    override fun imagePrice(model: String) = imagePrices[model] ?: 0.02

    override suspend fun image(prompt: String, model: String, width: Int, height: Int): String = withContext(Dispatchers.IO) {
        if (!baseUrl.contains("venice.ai")) return@withContext "Error: image generation needs the Venice provider."
        val body = JSONObject().put("model", model).put("prompt", prompt.take(1500)).put("width", width).put("height", height)
            .put("format", "png").put("safe_mode", false).put("hide_watermark", true).put("return_binary", false)
        val r = http.post(baseUrl.trimEnd('/') + "/image/generate", mapOf("Authorization" to "Bearer $apiKey"), body.toString(), 180_000)
            ?: return@withContext "Error: could not reach the image service."
        if (r.first !in 200..299) return@withContext "Error ${r.first}: ${r.second.take(200)}"
        val b64 = runCatching { JSONObject(r.second).getJSONArray("images").getString(0) }.getOrNull() ?: return@withContext "Error: no image in the reply."
        val dir = workspace().resolve("images").apply { mkdirs() }
        val f = File(dir, "img-${System.currentTimeMillis()}.png")
        f.writeBytes(Base64.getDecoder().decode(b64.substringAfter("base64,")))
        if (f.path.startsWith("/storage/")) MediaScannerConnection.scanFile(ctx, arrayOf(f.path), arrayOf("image/png"), null)
        f.path
    }

    companion object {
        const val CHANNEL = "muse_agent"
        fun channel(ctx: Context) {
            ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, "Muse agent", NotificationManager.IMPORTANCE_DEFAULT).apply { description = "Task progress and results" })
        }
        fun notify(ctx: Context, title: String, text: String, id: Int = (System.currentTimeMillis() % 100000).toInt()) {
            if (ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
            channel(ctx)
            val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
            ctx.getSystemService(NotificationManager::class.java).notify(id, NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle(title).setContentText(text.take(200))
                .setStyle(NotificationCompat.BigTextStyle().bigText(text.take(1000))).setContentIntent(open).setAutoCancel(true).build())
        }
    }
}
