package com.kurixutian.himigkaraoke.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.kurixutian.himigkaraoke.media.DefaultYouTubeResolver
import com.kurixutian.himigkaraoke.media.LocalMediaScanner
import com.kurixutian.himigkaraoke.network.LanProtocol
import com.kurixutian.himigkaraoke.network.SseHub
import com.kurixutian.himigkaraoke.server.LanKtvServer
import com.kurixutian.himigkaraoke.server.PairingManager
import com.kurixutian.himigkaraoke.server.PlaybackState
import com.kurixutian.himigkaraoke.server.RoomStateListener
import com.kurixutian.himigkaraoke.ui.HostTvActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class KtvHostService : Service() {
    private var nsdManager: NsdManager? = null
    private var registrationListener: NsdManager.RegistrationListener? = null
    private var multicastLock: WifiManager.MulticastLock? = null
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        startServerInternal()
        return START_STICKY
    }

    private fun startServerInternal() {
        if (activeServer != null) return
        val scanner = LocalMediaScanner(applicationContext)
        val server = LanKtvServer(
            context = applicationContext,
            pairing = PairingManager(),
            library = scanner,
            youtube = DefaultYouTubeResolver(),
            sse = SseHub(),
            onStateListener = object : RoomStateListener {
                override fun onRoomStateChanged(roomJson: String) {
                    uiListener?.onRoomStateChanged(roomJson)
                }
                override fun onPlaybackTick(tickJson: String) {
                    uiListener?.onPlaybackTick(tickJson)
                }
                override fun onNotice(noticeJson: String) {
                    uiListener?.onNotice(noticeJson)
                }
                override fun onReaction(reactionJson: String) {
                    uiListener?.onReaction(reactionJson)
                }
                override fun onPlaybackCommandFromState(playback: PlaybackState) {
                    uiListener?.onPlaybackCommandFromState(playback)
                }
            }
        )
        val port = runCatching { server.start(LanProtocol.DEFAULT_PORT) }.getOrElse {
            stopSelf()
            return
        }
        activeServer = server
        serviceScope.launch {
            scanner.scan()
            server.room.emitCurrentState()
        }

        val notification = buildNotification(server.hostUrl, server.pairing.roomCode)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        registerNsd(port)
    }

    private fun registerNsd(port: Int) {
        runCatching {
            val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            multicastLock = wifi?.createMulticastLock("himig_ktv_mdns")?.apply {
                setReferenceCounted(false)
                acquire()
            }
        }
        val manager = getSystemService(Context.NSD_SERVICE) as? NsdManager ?: return
        nsdManager = manager
        val info = NsdServiceInfo().apply {
            serviceName = "HimigKaraoke-${Build.MODEL.take(18)}"
            serviceType = LanProtocol.SERVICE_TYPE
            setPort(port)
            // Pairing token and room code are intentionally NOT broadcast in mDNS TXT records.
        }
        val listener = object : NsdManager.RegistrationListener {
            override fun onServiceRegistered(serviceInfo: NsdServiceInfo) = Unit
            override fun onRegistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) = Unit
            override fun onServiceUnregistered(serviceInfo: NsdServiceInfo) = Unit
            override fun onUnregistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) = Unit
        }
        registrationListener = listener
        runCatching { manager.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener) }
    }

    private fun buildNotification(hostUrl: String, roomCode: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, HostTvActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, KtvHostService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("Himig Karaoke Host Active")
            .setContentText("Code $roomCode · $hostUrl/remote")
            .setContentIntent(openIntent)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopIntent)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Himig Karaoke Host", NotificationManager.IMPORTANCE_LOW)
            )
        }
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        cleanup()
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            val notice = NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("Himig Karaoke Host stopped")
                .setContentText("Reached Android's background service time limit. Re-open app to resume.")
                .setAutoCancel(true)
                .build()
            nm?.notify(NOTIFICATION_ID + 1, notice)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf(startId)
        super.onTimeout(startId, fgsType)
    }

    private fun cleanup() {
        runCatching { registrationListener?.let { nsdManager?.unregisterService(it) } }
        registrationListener = null
        nsdManager = null
        runCatching { multicastLock?.takeIf { it.isHeld }?.release() }
        multicastLock = null
        activeServer?.stop()
        activeServer = null
    }

    override fun onDestroy() {
        cleanup()
        serviceScope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL_ID = "himig_karaoke_host_channel"
        private const val NOTIFICATION_ID = 2001
        private const val ACTION_STOP = "com.kurixutian.himigkaraoke.ACTION_STOP_HOST"

        @Volatile var activeServer: LanKtvServer? = null
        @Volatile var uiListener: RoomStateListener? = null

        fun start(context: Context) {
            ContextCompat.startForegroundService(context, Intent(context, KtvHostService::class.java))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, KtvHostService::class.java))
        }
    }
}
