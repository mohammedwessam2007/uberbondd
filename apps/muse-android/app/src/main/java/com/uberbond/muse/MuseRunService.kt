package com.uberbond.muse

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat

/**
 * Keeps an agent task alive while he leaves the app or turns the screen off (ColorOS otherwise freezes it),
 * with a progress notification. The work itself runs in the process-wide scope; this service only holds priority.
 */
class MuseRunService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val text = intent?.getStringExtra("text") ?: "Working…"
        val n = notification(this, text)
        runCatching { startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) }.onFailure { stopSelf() }
        return START_NOT_STICKY
    }

    companion object {
        private const val ID = 4207

        private fun notification(ctx: Context, text: String): Notification {
            AndroidPhone.channel(ctx)
            val open = PendingIntent.getActivity(ctx, 1, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
            return NotificationCompat.Builder(ctx, AndroidPhone.CHANNEL).setSmallIcon(android.R.drawable.stat_notify_sync)
                .setContentTitle("Muse is working").setContentText(text.take(120)).setOngoing(true).setOnlyAlertOnce(true)
                .setSilent(true).setContentIntent(open).build()
        }

        fun start(ctx: Context, text: String) = runCatching {
            ctx.startForegroundService(Intent(ctx, MuseRunService::class.java).putExtra("text", text))
        }

        fun stop(ctx: Context) = runCatching { ctx.stopService(Intent(ctx, MuseRunService::class.java)) }
    }
}
