package io.ebonyvinyl.ofm.mobile.gateway

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import io.ebonyvinyl.ofm.mobile.MainActivity
import io.ebonyvinyl.ofm.mobile.R

class GatewayForegroundService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            GatewayServiceBridge.onStopRequestedFromNotification?.invoke()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        val port = intent?.getIntExtra(EXTRA_PORT, 18900) ?: 18900
        val isAr = intent?.getBooleanExtra(EXTRA_IS_AR, true) ?: true
        createChannelIfNeeded()
        val notification = buildNotification(port, isAr)

        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ServiceCompat.startForeground(
                    this,
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        }
        return START_STICKY
    }

    private fun createChannelIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "OFM Local API Gateway",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Keeps the local 127.0.0.1 OpenAI-compatible gateway active"
            }
            mgr.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(port: Int, isAr: Boolean): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, GatewayForegroundService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val title = if (isAr) "بوابة OFM المحلية نشطة" else "OFM Local Gateway Active"
        val body = if (isAr) {
            "تستمع على http://127.0.0.1:$port/v1"
        } else {
            "Listening on http://127.0.0.1:$port/v1"
        }
        val stopLabel = if (isAr) "إيقاف" else "Stop"

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, stopLabel, stopIntent)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "ofm_gateway_channel"
        private const val NOTIFICATION_ID = 18900
        const val ACTION_STOP = "io.ebonyvinyl.ofm.mobile.STOP_GATEWAY"
        const val EXTRA_PORT = "extra_port"
        const val EXTRA_IS_AR = "extra_is_ar"
    }
}

object GatewayServiceBridge {
    var onStopRequestedFromNotification: (() -> Unit)? = null
}
