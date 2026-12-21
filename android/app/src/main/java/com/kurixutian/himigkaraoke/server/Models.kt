package com.kurixutian.himigkaraoke.server

import org.json.JSONArray
import org.json.JSONObject

data class LocalTrack(
    val id: String,
    val title: String,
    val artist: String,
    val folder: String,
    val ext: String,
    val sizeBytes: Long,
    val isVideo: Boolean,
    val songbookNumber: String,
    val absolutePath: String
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("source", "local")
        .put("title", title)
        .put("artist", artist)
        .put("folder", folder)
        .put("ext", ext)
        .put("sizeBytes", sizeBytes)
        .put("durationSec", JSONObject.NULL)
        .put("isVideo", isVideo)
        .put("songbookNumber", songbookNumber)
}

data class QueueItem(
    val itemId: String,
    val trackId: String,
    val source: String,
    val title: String,
    val subtitle: String,
    var singerName: String,
    val ownerClientId: String,
    val durationSec: Int?,
    val isVideo: Boolean,
    val thumbnailUrl: String?,
    val addedAt: Long,
    var resolveStatus: String,
    var resolveError: String? = null,
    var songbookNumber: String? = null,
    var vocalChannel: String? = null
) {
    fun toJson(): JSONObject = JSONObject()
        .put("itemId", itemId)
        .put("trackId", trackId)
        .put("source", source)
        .put("title", title)
        .put("subtitle", subtitle)
        .put("singerName", singerName)
        .put("ownerClientId", ownerClientId)
        .put("durationSec", durationSec ?: JSONObject.NULL)
        .put("isVideo", isVideo)
        .apply {
            if (thumbnailUrl != null) put("thumbnailUrl", thumbnailUrl)
            if (resolveError != null) put("resolveError", resolveError)
            if (songbookNumber != null) put("songbookNumber", songbookNumber)
            if (vocalChannel != null) put("vocalChannel", vocalChannel)
        }
        .put("addedAt", addedAt)
        .put("resolveStatus", resolveStatus)
}

data class ActivePlayerInfo(
    val clientId: String,
    val kind: String,
    val label: String,
    val claimedAt: Long,
    var lastHeartbeatAt: Long
) {
    fun toJson(): JSONObject = JSONObject()
        .put("clientId", clientId)
        .put("kind", kind)
        .put("label", label)
        .put("claimedAt", claimedAt)
        .put("lastHeartbeatAt", lastHeartbeatAt)
}

data class PlaybackState(
    var currentItem: QueueItem? = null,
    var isPlaying: Boolean = false,
    var positionSec: Double = 0.0,
    var durationSec: Double = 0.0,
    var volume: Double = 1.0,
    var pitch: Int = 0,
    var tempo: Double = 1.0,
    var vocalChannel: String = "both",
    var mediaUrl: String? = null,
    var streamNonce: Long = 1L,
    var updatedAt: Long = System.currentTimeMillis()
) {
    fun toJson(): JSONObject = JSONObject()
        .put("currentItem", currentItem?.toJson() ?: JSONObject.NULL)
        .put("isPlaying", isPlaying)
        .put("positionSec", positionSec)
        .put("durationSec", durationSec)
        .put("volume", volume)
        .put("pitch", pitch)
        .put("tempo", tempo)
        .put("vocalChannel", vocalChannel)
        .put("mediaUrl", mediaUrl ?: JSONObject.NULL)
        .put("streamNonce", streamNonce)
        .put("updatedAt", updatedAt)
}

data class RoomSettings(
    var partyMode: Boolean = false,
    var adminPinEnabled: Boolean = false,
    var cachePolicy: String = "on_demand",
    var fairRotation: Boolean = false,
    var maxSongsPerGuest: Int = 0,
    var showSplashClock: Boolean = true,
    var hideSplashUrl: Boolean = false
) {
    fun toJson(): JSONObject = JSONObject()
        .put("partyMode", partyMode)
        .put("adminPinEnabled", adminPinEnabled)
        .put("cachePolicy", cachePolicy)
        .put("fairRotation", fairRotation)
        .put("maxSongsPerGuest", maxSongsPerGuest)
        .put("showSplashClock", showSplashClock)
        .put("hideSplashUrl", hideSplashUrl)
}

data class HistoryEntry(
    val itemId: String,
    val trackId: String,
    val source: String,
    val title: String,
    val singerName: String,
    val completedAt: Long,
    val skipped: Boolean,
    val failed: Boolean
) {
    fun toJson(): JSONObject = JSONObject()
        .put("itemId", itemId)
        .put("trackId", trackId)
        .put("source", source)
        .put("title", title)
        .put("singerName", singerName)
        .put("completedAt", completedAt)
        .put("skipped", skipped)
        .put("failed", failed)
}

object JsonHelpers {
    fun errorJson(code: String, message: String): String =
        JSONObject().put("error", JSONObject().put("code", code).put("message", message)).toString()

    fun queueArray(items: List<QueueItem>): JSONArray =
        JSONArray().apply { items.forEach { put(it.toJson()) } }
}
