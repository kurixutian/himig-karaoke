package com.kurixutian.himigkaraoke.server

import com.kurixutian.himigkaraoke.network.LanProtocol
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

interface RoomStateListener {
    fun onRoomStateChanged(roomJson: String)
    fun onPlaybackTick(tickJson: String)
    fun onNotice(noticeJson: String)
    fun onReaction(reactionJson: String)
    fun onPlaybackCommandFromState(playback: PlaybackState)
}

class RoomStateManager(
    val roomCode: String,
    private val hostUrlProvider: () -> String,
    private val qrUrlProvider: () -> String,
    private val capabilitiesProvider: () -> JSONObject,
    private val connectedClientsProvider: () -> Int,
    private val listener: RoomStateListener
) {
    private val lock = Any()
    private val queue = mutableListOf<QueueItem>()
    private val history = mutableListOf<HistoryEntry>()
    private val lastReactionByClient = HashMap<String, Long>()
    val settings = RoomSettings()
    val playback = PlaybackState()
    var activePlayer: ActivePlayerInfo? = null
        private set
    private var revision = 1L

    fun snapshotJson(): String = synchronized(lock) { buildSnapshotLocked().toString() }
    fun currentQueueSize(): Int = synchronized(lock) { queue.size }

    fun addItem(
        source: String,
        trackId: String,
        title: String,
        subtitle: String,
        singerName: String,
        ownerClientId: String,
        durationSec: Int?,
        isVideo: Boolean,
        thumbnailUrl: String?,
        playNext: Boolean,
        songbookNumber: String?
    ): QueueItem? = synchronized(lock) {
        if (queue.size >= 200) return null
        val item = QueueItem(
            itemId = "q_${LanProtocol.generateToken(5)}",
            trackId = trackId,
            source = source,
            title = title.trim().take(140).ifEmpty { "Untitled" },
            subtitle = subtitle.take(80),
            singerName = singerName.trim().take(32).ifEmpty { "Guest" },
            ownerClientId = ownerClientId,
            durationSec = durationSec,
            isVideo = isVideo,
            thumbnailUrl = thumbnailUrl,
            addedAt = System.currentTimeMillis(),
            resolveStatus = if (source == "local") "ready" else "idle",
            songbookNumber = songbookNumber
        )
        if (playNext) {
            queue.add(0, item)
        } else {
            queue.add(item)
            if (settings.fairRotation && queue.size > 2) {
                val rotated = interleaveFairRotation(queue)
                queue.clear()
                queue.addAll(rotated)
            }
        }
        if (playback.currentItem == null) advanceLocked(skipped = false, failed = false)
        else emitStateLocked()
        item
    }

    fun findItem(itemId: String): QueueItem? = synchronized(lock) {
        queue.firstOrNull { it.itemId == itemId }
    }

    fun patchItem(itemId: String, singerName: String?, vocalChannel: String?): QueueItem? = synchronized(lock) {
        val item = queue.firstOrNull { it.itemId == itemId } ?: return null
        if (singerName != null) {
            val clean = singerName.trim().take(32)
            if (clean.isNotEmpty()) item.singerName = clean
        }
        if (vocalChannel in setOf("both", "left", "right")) {
            item.vocalChannel = vocalChannel
        }
        emitStateLocked()
        item
    }

    fun setFairRotation(enabled: Boolean) = synchronized(lock) {
        val prev = settings.fairRotation
        settings.fairRotation = enabled
        if (!prev && enabled && queue.size > 2) {
            val rotated = interleaveFairRotation(queue)
            queue.clear()
            queue.addAll(rotated)
        }
        emitStateLocked()
    }

    fun removeItem(itemId: String): Boolean = synchronized(lock) {
        val removed = queue.removeAll { it.itemId == itemId }
        if (removed) emitStateLocked()
        removed
    }

    fun reorder(orderedIds: List<String>) = synchronized(lock) {
        val byId = queue.associateBy { it.itemId }.toMutableMap()
        val next = mutableListOf<QueueItem>()
        orderedIds.forEach { id -> byId.remove(id)?.let { next.add(it) } }
        next.addAll(byId.values)
        queue.clear()
        queue.addAll(next)
        emitStateLocked()
    }

    fun countOwnedBy(clientId: String): Int = synchronized(lock) {
        queue.count { it.ownerClientId == clientId }
    }

    fun claimPlayer(clientId: String, kind: String, label: String, force: Boolean): Boolean = synchronized(lock) {
        val now = System.currentTimeMillis()
        val current = activePlayer
        val stale = current != null && (now - current.lastHeartbeatAt) > 25_000L
        if (current != null && current.clientId != clientId && !force && !stale) return false

        activePlayer = ActivePlayerInfo(clientId, kind, label.take(32).ifBlank { "TV Screen" }, now, now)
        if (playback.currentItem != null && !playback.isPlaying) {
            playback.isPlaying = true
            playback.updatedAt = now
        }
        emitStateLocked()
        true
    }

    fun releasePlayer(clientId: String) {
        synchronized(lock) {
            if (activePlayer?.clientId != clientId) return
            activePlayer = null
            playback.isPlaying = false
            playback.updatedAt = System.currentTimeMillis()
            emitStateLocked()
        }
    }

    fun heartbeat(clientId: String, posSec: Double?, durSec: Double?, isPlaying: Boolean?) {
        val tickJson = synchronized(lock) {
            val active = activePlayer ?: return
            if (active.clientId != clientId) return
            val now = System.currentTimeMillis()
            active.lastHeartbeatAt = now
            if (posSec != null && posSec.isFinite()) playback.positionSec = posSec.coerceAtLeast(0.0)
            if (durSec != null && durSec.isFinite() && durSec >= 0.0) playback.durationSec = durSec
            if (isPlaying != null) playback.isPlaying = isPlaying
            playback.updatedAt = now
            JSONObject()
                .put("itemId", playback.currentItem?.itemId ?: JSONObject.NULL)
                .put("isPlaying", playback.isPlaying)
                .put("positionSec", playback.positionSec)
                .put("durationSec", playback.durationSec)
                .put("updatedAt", now)
                .toString()
        }
        listener.onPlaybackTick(tickJson)
    }

    fun setPlaying(playing: Boolean) {
        synchronized(lock) {
            if (playback.currentItem == null) return
            playback.isPlaying = playing && activePlayer != null
            playback.updatedAt = System.currentTimeMillis()
            emitStateLocked()
        }
    }

    fun seek(positionSec: Double) = synchronized(lock) {
        playback.positionSec = positionSec.coerceAtLeast(0.0)
        playback.streamNonce += 1
        playback.updatedAt = System.currentTimeMillis()
        emitStateLocked()
    }

    fun setPitch(semitones: Int) = synchronized(lock) {
        playback.pitch = LanProtocol.clampPitch(semitones)
        playback.updatedAt = System.currentTimeMillis()
        refreshMediaUrlLocked()
        emitStateLocked()
    }

    fun setTempo(tempo: Double) = synchronized(lock) {
        playback.tempo = tempo.coerceIn(0.75, 1.25)
        playback.updatedAt = System.currentTimeMillis()
        emitStateLocked()
    }

    fun setVolume(volume: Double) = synchronized(lock) {
        playback.volume = volume.coerceIn(0.0, 1.0)
        playback.updatedAt = System.currentTimeMillis()
        emitStateLocked()
    }

    fun skip() = synchronized(lock) { advanceLocked(skipped = true, failed = false) }

    fun ended(itemId: String?) {
        synchronized(lock) {
            if (itemId != null && playback.currentItem?.itemId != itemId) return
            advanceLocked(skipped = false, failed = false)
        }
    }

    fun reportFailure(itemId: String?, reason: String?) {
        val noticeJson = synchronized(lock) {
            val failed = playback.currentItem ?: return
            if (itemId != null && failed.itemId != itemId) return
            val payload = JSONObject()
                .put("id", "n_${LanProtocol.generateToken(4)}")
                .put("level", "warning")
                .put("message", "Video unavailable on this player — skipping to next")
                .put("durationMs", 5000)
                .put("action", "retry_or_search")
                .put(
                    "failedItem",
                    JSONObject()
                        .put("itemId", failed.itemId)
                        .put("trackId", failed.trackId)
                        .put("source", failed.source)
                        .put("title", failed.title)
                        .put("singerName", failed.singerName)
                        .put("searchQuery", "${failed.title} karaoke")
                )
                .put("createdAt", System.currentTimeMillis())
                .toString()
            advanceLocked(skipped = false, failed = true)
            payload
        }
        listener.onNotice(noticeJson)
    }

    fun emitReaction(
        kind: String,
        singerName: String,
        clientId: String? = null,
        nowMs: Long = System.currentTimeMillis()
    ): String? {
        val json = synchronized(lock) {
            if (clientId != null) {
                val prev = lastReactionByClient[clientId]
                if (prev != null && (nowMs - prev) < REACTION_MIN_INTERVAL_MS) return null
                lastReactionByClient[clientId] = nowMs
            }
            JSONObject()
                .put("id", "r_${LanProtocol.generateToken(4)}")
                .put("kind", kind)
                .put("singerName", singerName.take(32).ifBlank { "Guest" })
                .put("sentAt", nowMs)
                .toString()
        }
        listener.onReaction(json)
        return json
    }

    fun historyJson(): String = synchronized(lock) {
        val entries = JSONArray().apply { history.take(100).forEach { put(it.toJson()) } }
        JSONObject()
            .put("entries", entries)
            .put("topSongs", JSONArray())
            .put("topSingers", JSONArray())
            .toString()
    }

    fun emitCurrentState() = synchronized(lock) { emitStateLocked() }

    private fun advanceLocked(skipped: Boolean, failed: Boolean) {
        playback.currentItem?.let { done ->
            history.add(0, HistoryEntry(done.itemId, done.trackId, done.source, done.title, done.singerName, System.currentTimeMillis(), skipped, failed))
            if (history.size > 500) history.removeAt(history.lastIndex)
        }
        val next = if (queue.isNotEmpty()) queue.removeAt(0) else null
        playback.currentItem = next
        playback.positionSec = 0.0
        playback.durationSec = next?.durationSec?.toDouble() ?: 0.0
        playback.pitch = 0
        playback.tempo = 1.0
        playback.isPlaying = next != null && activePlayer != null
        playback.streamNonce += 1
        playback.updatedAt = System.currentTimeMillis()
        refreshMediaUrlLocked()
        emitStateLocked()
    }

    private fun refreshMediaUrlLocked() {
        val item = playback.currentItem
        playback.mediaUrl = if (item == null) null else {
            val enc = URLEncoder.encode(item.trackId, "UTF-8")
            "/api/media/$enc?pitch=${playback.pitch}&v=${playback.streamNonce}"
        }
    }

    private fun emitStateLocked() {
        revision += 1
        val snap = buildSnapshotLocked().toString()
        listener.onRoomStateChanged(snap)
        listener.onPlaybackCommandFromState(playback.copy())
    }

    private fun buildSnapshotLocked(): JSONObject = JSONObject()
        .put("roomCode", roomCode)
        .put("hostUrl", hostUrlProvider())
        .put("remoteQrUrl", qrUrlProvider())
        .put("activePlayer", activePlayer?.toJson() ?: JSONObject.NULL)
        .put("playback", playback.toJson())
        .put("queue", JsonHelpers.queueArray(queue))
        .put("settings", settings.toJson())
        .put("capabilities", capabilitiesProvider())
        .put("connectedClients", connectedClientsProvider())
        .put("revision", revision)

    companion object {
        const val REACTION_MIN_INTERVAL_MS = 1500L

        fun <T> interleaveFairRotation(items: List<T>, ownerOf: (T) -> String): List<T> {
            if (items.size <= 2) return items.toList()
            val buckets = LinkedHashMap<String, MutableList<T>>()
            for (item in items) {
                buckets.getOrPut(ownerOf(item)) { mutableListOf() }.add(item)
            }
            val out = ArrayList<T>(items.size)
            var round = 0
            while (true) {
                var pushed = false
                for (bucket in buckets.values) {
                    if (round < bucket.size) {
                        out.add(bucket[round])
                        pushed = true
                    }
                }
                if (!pushed) break
                round += 1
            }
            return out
        }

        private fun interleaveFairRotation(items: List<QueueItem>): List<QueueItem> =
            interleaveFairRotation(items) { it.ownerClientId }
    }
}
