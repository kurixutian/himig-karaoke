package com.kurixutian.himigkaraoke.media

import android.content.Context
import android.net.Uri
import android.view.SurfaceView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.MergingMediaSource
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import com.kurixutian.himigkaraoke.network.LanProtocol

/**
 * Budget-TV-friendly Media3 / ExoPlayer wrapper:
 * - Renders directly onto an unclipped SurfaceView (hardware decode on TV98 Cortex-A53 / Mali-450).
 * - Uses MergingMediaSource for adaptive H.264 video + AAC audio streams.
 * - Live key/pitch shifting via PlaybackParameters (near-zero CPU, no FFmpeg transcoding).
 */
class ExoPlayerController(
    context: Context,
    private val onEnded: (String) -> Unit,
    private val onError: (String, String) -> Unit
) {
    private val appContext = context.applicationContext
    private val player: ExoPlayer = ExoPlayer.Builder(appContext).build()
    private var currentItemId: String? = null
    private var surfaceView: SurfaceView? = null

    init {
        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) {
                    currentItemId?.let { onEnded(it) }
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                currentItemId?.let { onError(it, error.message ?: "ExoPlayer decode error") }
            }
        })
    }

    fun attachSurface(view: SurfaceView) {
        surfaceView = view
        player.setVideoSurfaceView(view)
    }

    fun playLocalFile(itemId: String, filePath: String, pitchSemitones: Int, tempo: Float, volume: Float) {
        currentItemId = itemId
        val mediaItem = MediaItem.fromUri(Uri.fromFile(java.io.File(filePath)))
        player.setMediaItem(mediaItem)
        applyParams(pitchSemitones, tempo, volume)
        player.prepare()
        player.playWhenReady = true
    }

    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun playRemoteStream(
        itemId: String,
        videoUrl: String,
        audioUrl: String?,
        pitchSemitones: Int,
        tempo: Float,
        volume: Float
    ) {
        currentItemId = itemId
        if (!audioUrl.isNullOrBlank()) {
            val dataSourceFactory = DefaultDataSource.Factory(appContext)
            val videoSource = ProgressiveMediaSource.Factory(dataSourceFactory)
                .createMediaSource(MediaItem.fromUri(Uri.parse(videoUrl)))
            val audioSource = ProgressiveMediaSource.Factory(dataSourceFactory)
                .createMediaSource(MediaItem.fromUri(Uri.parse(audioUrl)))
            player.setMediaSource(MergingMediaSource(videoSource, audioSource))
        } else {
            player.setMediaItem(MediaItem.fromUri(Uri.parse(videoUrl)))
        }
        applyParams(pitchSemitones, tempo, volume)
        player.prepare()
        player.playWhenReady = true
    }

    fun applyParams(pitchSemitones: Int, tempo: Float, volume: Float) {
        val ratio = LanProtocol.semitonesToPitchRatio(pitchSemitones)
        val safeTempo = tempo.coerceIn(0.75f, 1.25f)
        player.playbackParameters = PlaybackParameters(safeTempo, ratio)
        player.volume = volume.coerceIn(0f, 1f)
    }

    fun setPlaying(playing: Boolean) {
        player.playWhenReady = playing
    }

    fun seekToMs(ms: Long) {
        player.seekTo(ms.coerceAtLeast(0L))
    }

    fun stop() {
        currentItemId = null
        player.stop()
        player.clearMediaItems()
    }

    fun currentPositionSec(): Double = (player.currentPosition.coerceAtLeast(0L)) / 1000.0
    fun durationSec(): Double = (player.duration.takeIf { it > 0L } ?: 0L) / 1000.0
    fun isPlaying(): Boolean = player.isPlaying

    fun release() {
        surfaceView?.let { player.clearVideoSurfaceView(it) }
        surfaceView = null
        player.release()
    }
}
