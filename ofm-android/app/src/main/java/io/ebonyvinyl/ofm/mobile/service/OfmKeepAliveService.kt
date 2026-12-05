package io.ebonyvinyl.ofm.mobile.service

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
import android.os.PowerManager
import androidx.core.content.ContextCompat
import io.ebonyvinyl.ofm.mobile.MainActivity

/** Pure decision logic (unit-testable, no Android types). */
object KeepAlivePolicy {
    const val OFF = "off"
    const val TASKS = "tasks"
    const val ALWAYS = "always"

    fun normalize(mode: String): String = if (mode == OFF || mode == TASKS || mode == ALWAYS) mode else TASKS

    /** tasks = only while a chat reply is streaming; always = also while the local gateway is running. */
    fun shouldRun(mode: String, streamingChat: Boolean, gatewayRunning: Boolean): Boolean = when (normalize(mode)) {
        ALWAYS -> streamingChat || gatewayRunning
        TASKS -> streamingChat
        else -> false
    }
}

/**
 * Foreground service that keeps the app process alive (and the CPU awake) while a long reply is
 * streaming or the local gateway is serving, so Android does not kill the work when the screen turns off.
 */
class OfmKeepAliveService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        val text = intent?.getStringExtra(EXTRA_TEXT).orEmpty().ifBlank { "OFM" }
        createChannel()
        val notification = buildNotification(text)
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                startForeground(NOTIF_ID, notification)
            }
        } catch (_: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        acquireWakeLock()
        return START_NOT_STICKY
    }

    /** Android 15 limits dataSync foreground services to ~6 h; stop cleanly instead of being crashed. */
    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelf()
    }

    override fun onDestroy() {
        runCatching { wakeLock?.takeIf { it.isHeld }?.release() }
        wakeLock = null
        super.onDestroy()
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ofm:keepalive").apply {
            setReferenceCounted(false)
            acquire(WAKELOCK_TIMEOUT_MS)
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "OFM background work", NotificationManager.IMPORTANCE_LOW)
            )
        }
    }

    private fun buildNotification(text: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, OfmKeepAliveService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
        return builder
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("Our Free Model")
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopIntent)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "ofm_keepalive"
        private const val NOTIF_ID = 2908
        private const val WAKELOCK_TIMEOUT_MS = 3L * 60L * 60L * 1000L
        const val ACTION_STOP = "io.ebonyvinyl.ofm.mobile.action.STOP_KEEPALIVE"
        const val EXTRA_TEXT = "text"

        /** Must be called while the app is visible (user action); failures are swallowed on purpose. */
        fun start(context: Context, text: String) {
            runCatching {
                ContextCompat.startForegroundService(
                    context,
                    Intent(context, OfmKeepAliveService::class.java).putExtra(EXTRA_TEXT, text)
                )
            }
        }

        fun stop(context: Context) {
            runCatching { context.stopService(Intent(context, OfmKeepAliveService::class.java)) }
        }
    }
}
