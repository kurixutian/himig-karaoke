package com.kurixutian.himigkaraoke.ui

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.SurfaceView
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ImageView
import android.widget.TextView
import com.kurixutian.himigkaraoke.R
import com.kurixutian.himigkaraoke.media.ExoPlayerController
import com.kurixutian.himigkaraoke.server.PlaybackState
import com.kurixutian.himigkaraoke.server.RoomStateListener
import com.kurixutian.himigkaraoke.service.KtvHostService
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class HostTvActivity : Activity(), RoomStateListener {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var exo: ExoPlayerController? = null
    private var hostClientId: String? = null
    private var lastPlayedKey: String? = null

    private lateinit var surfaceView: SurfaceView
    private lateinit var webFallback: WebView
    private lateinit var splashContainer: View
    private lateinit var hudTop: View
    private lateinit var txtNowPlaying: TextView
    private lateinit var txtKeyBadge: TextView
    private lateinit var txtRoomCode: TextView
    private lateinit var txtUrl: TextView
    private lateinit var txtClock: TextView
    private lateinit var txtUpNext: TextView
    private lateinit var txtTrackCount: TextView
    private lateinit var txtToast: TextView
    private lateinit var imgQr: ImageView

    private val hideHudRunnable = Runnable { hudTop.visibility = View.GONE }
    private val hideToastRunnable = Runnable { txtToast.visibility = View.GONE }
    private val tickRunnable = object : Runnable {
        override fun run() {
            txtClock.text = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
            val srv = KtvHostService.activeServer
            val cid = hostClientId
            val player = exo
            if (srv != null && cid != null && player != null) {
                srv.room.heartbeat(cid, player.currentPositionSec(), player.durationSec(), player.isPlaying())
            }
            mainHandler.postDelayed(this, 1500L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_host_tv)

        surfaceView = findViewById(R.id.video_surface)
        webFallback = findViewById(R.id.yt_fallback_web)
        splashContainer = findViewById(R.id.splash_container)
        hudTop = findViewById(R.id.hud_top)
        txtNowPlaying = findViewById(R.id.txt_now_playing)
        txtKeyBadge = findViewById(R.id.txt_key_badge)
        txtRoomCode = findViewById(R.id.txt_room_code)
        txtUrl = findViewById(R.id.txt_url)
        txtClock = findViewById(R.id.txt_clock)
        txtUpNext = findViewById(R.id.txt_up_next)
        txtTrackCount = findViewById(R.id.txt_track_count)
        txtToast = findViewById(R.id.txt_toast)
        imgQr = findViewById(R.id.img_qr)

        setupWebFallback()
        exo = ExoPlayerController(
            context = this,
            onEnded = { itemId -> KtvHostService.activeServer?.room?.ended(itemId) },
            onError = { itemId, reason -> KtvHostService.activeServer?.room?.reportFailure(itemId, reason) }
        ).also { it.attachSurface(surfaceView) }

        KtvHostService.start(this)
        KtvHostService.uiListener = this
        mainHandler.postDelayed({ bindToServer() }, 350L)
        mainHandler.post(tickRunnable)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        KtvHostService.uiListener = null
        exo?.release()
        exo = null
        super.onDestroy()
    }

    private fun setupWebFallback() {
        webFallback.settings.javaScriptEnabled = true
        webFallback.settings.mediaPlaybackRequiresUserGesture = false
        webFallback.webChromeClient = WebChromeClient()
        webFallback.webViewClient = WebViewClient()
    }

    private fun bindToServer() {
        val srv = KtvHostService.activeServer
        if (srv == null) {
            mainHandler.postDelayed({ bindToServer() }, 350L)
            return
        }
        if (hostClientId == null) {
            val hostSession = srv.pairing.createLocalHostSession("TV98 Host")
            hostClientId = hostSession.clientId
            srv.room.claimPlayer(hostSession.clientId, "tv", "Host TV", true)
        }
        renderSplash(JSONObject(srv.room.snapshotJson()))
    }

    private fun renderSplash(room: JSONObject) {
        val srv = KtvHostService.activeServer ?: return
        txtRoomCode.text = srv.pairing.roomCode
        txtUrl.text = "${srv.hostUrl}/remote"
        txtTrackCount.text = "Local tracks: ${srv.library.count}"
        QrBitmap.generate(srv.remoteQrUrl, 480)?.let { imgQr.setImageBitmap(it) }

        val queue = room.optJSONArray("queue")
        txtUpNext.text = if (queue != null && queue.length() > 0) {
            val first = queue.getJSONObject(0)
            "Up Next (${queue.length()}): ${first.optString("singerName")} — ${first.optString("title")}"
        } else {
            "Queue empty — scan QR to add songs!"
        }
    }

    override fun onRoomStateChanged(roomJson: String) {
        mainHandler.post { runCatching { renderSplash(JSONObject(roomJson)) } }
    }

    override fun onPlaybackTick(tickJson: String) = Unit

    override fun onNotice(noticeJson: String) {
        mainHandler.post {
            val msg = runCatching { JSONObject(noticeJson).optString("message") }.getOrDefault("")
            if (msg.isNotEmpty()) showToast(msg, 5000L)
        }
    }

    override fun onReaction(reactionJson: String) {
        mainHandler.post {
            val j = runCatching { JSONObject(reactionJson) }.getOrNull() ?: return@post
            showToast("${j.optString("kind").uppercase(Locale.ROOT)} · ${j.optString("singerName")}", 2500L)
        }
    }

    override fun onPlaybackCommandFromState(playback: PlaybackState) {
        mainHandler.post { syncPlayback(playback) }
    }

    private fun syncPlayback(pb: PlaybackState) {
        val srv = KtvHostService.activeServer ?: return
        val item = pb.currentItem
        val player = exo ?: return

        if (item == null) {
            lastPlayedKey = null
            player.stop()
            webFallback.loadUrl("about:blank")
            webFallback.visibility = View.GONE
            surfaceView.visibility = View.GONE
            hudTop.visibility = View.GONE
            splashContainer.visibility = View.VISIBLE
            return
        }

        splashContainer.visibility = View.GONE
        txtNowPlaying.text = "${item.singerName} — ${item.title}"
        txtKeyBadge.text = if (pb.pitch == 0) "Key 0" else "Key ${if (pb.pitch > 0) "+" else ""}${pb.pitch}"
        showHudTransient()

        val key = "${item.itemId}:${pb.streamNonce}"
        if (lastPlayedKey != key) {
            lastPlayedKey = key
            if (item.source == "local") {
                val track = srv.library.getById(item.trackId)
                if (track == null) {
                    srv.room.reportFailure(item.itemId, "Local file missing")
                    return
                }
                webFallback.visibility = View.GONE
                surfaceView.visibility = View.VISIBLE
                player.playLocalFile(item.itemId, track.absolutePath, pb.pitch, pb.tempo.toFloat(), pb.volume.toFloat())
            } else {
                val videoId = item.trackId.removePrefix("yt_")
                val expectedKey = key
                kotlin.concurrent.thread(name = "yt-resolve") {
                    val resolved = runCatching { srv.youtube.resolve(videoId) }.getOrNull()
                    mainHandler.post {
                        if (lastPlayedKey != expectedKey) return@post
                        if (resolved != null && !resolved.videoUrl.isNullOrBlank()) {
                            webFallback.visibility = View.GONE
                            surfaceView.visibility = View.VISIBLE
                            player.playRemoteStream(item.itemId, resolved.videoUrl, resolved.audioUrl, pb.pitch, pb.tempo.toFloat(), pb.volume.toFloat())
                        } else {
                            player.stop()
                            surfaceView.visibility = View.GONE
                            webFallback.visibility = View.VISIBLE
                            showToast("Using YouTube embed fallback (pitch shift unavailable)", 3500L)
                            webFallback.loadUrl("https://www.youtube.com/embed/$videoId?autoplay=1&rel=0")
                        }
                    }
                }
            }
        } else {
            player.applyParams(pb.pitch, pb.tempo.toFloat(), pb.volume.toFloat())
            player.setPlaying(pb.isPlaying)
        }
    }

    private fun showHudTransient() {
        hudTop.visibility = View.VISIBLE
        mainHandler.removeCallbacks(hideHudRunnable)
        mainHandler.postDelayed(hideHudRunnable, 5500L)
    }

    private fun showToast(text: String, durationMs: Long) {
        txtToast.text = text
        txtToast.visibility = View.VISIBLE
        mainHandler.removeCallbacks(hideToastRunnable)
        mainHandler.postDelayed(hideToastRunnable, durationMs)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val srv = KtvHostService.activeServer ?: return super.onKeyDown(keyCode, event)
        when (keyCode) {
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                srv.room.setPlaying(!srv.room.playback.isPlaying)
                showHudTransient()
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_MEDIA_NEXT -> {
                srv.room.skip()
                return true
            }
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_MEDIA_PREVIOUS -> {
                srv.room.seek(0.0)
                exo?.seekToMs(0L)
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP -> {
                srv.room.setPitch(srv.room.playback.pitch + 1)
                return true
            }
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                srv.room.setPitch(srv.room.playback.pitch - 1)
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }
}
