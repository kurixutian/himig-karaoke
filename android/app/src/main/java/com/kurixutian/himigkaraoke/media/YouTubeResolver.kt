package com.kurixutian.himigkaraoke.media

import org.json.JSONArray
import org.json.JSONObject

data class ResolvedStream(
    val videoId: String,
    val videoUrl: String?,
    val audioUrl: String?,
    val embedFallback: Boolean
)

data class YouTubeSearchItem(
    val videoId: String,
    val title: String,
    val channel: String,
    val durationSec: Int?
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", "yt_$videoId")
        .put("videoId", videoId)
        .put("source", "youtube")
        .put("title", title)
        .put("channel", channel)
        .put("durationSec", durationSec ?: JSONObject.NULL)
        .put("thumbnailUrl", "https://i.ytimg.com/vi/$videoId/hqdefault.jpg")
}

/**
 * Clean plug-in seam for YouTube search & stream resolution on Android.
 * Milestone 2 ships with a safe fallback resolver (never crashes if YouTube changes signatures)
 * so NewPipeExtractor / InnerTube updates can drop in cleanly via sideloaded APK updates.
 */
interface YouTubeResolver {
    val isAvailable: Boolean
    fun search(query: String, limit: Int = 10): List<YouTubeSearchItem>
    fun resolve(videoId: String): ResolvedStream
}

class DefaultYouTubeResolver : YouTubeResolver {
    override val isAvailable: Boolean = true

    override fun search(query: String, limit: Int): List<YouTubeSearchItem> {
        // Placeholder empty result when no external extractor plugin is bundled yet.
        // Mode A (Node + yt-dlp) provides live search; update this adapter with NewPipeExtractor
        // for standalone offline-APK YouTube search.
        return emptyList()
    }

    override fun resolve(videoId: String): ResolvedStream {
        return ResolvedStream(
            videoId = videoId,
            videoUrl = null,
            audioUrl = null,
            embedFallback = true
        )
    }

    companion object {
        fun resultsToJson(items: List<YouTubeSearchItem>): JSONArray =
            JSONArray().apply { items.forEach { put(it.toJson()) } }
    }
}
