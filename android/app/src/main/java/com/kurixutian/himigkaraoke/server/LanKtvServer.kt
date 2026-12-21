package com.kurixutian.himigkaraoke.server

import android.content.Context
import com.kurixutian.himigkaraoke.media.LocalMediaScanner
import com.kurixutian.himigkaraoke.media.YouTubeResolver
import com.kurixutian.himigkaraoke.network.LanProtocol
import com.kurixutian.himigkaraoke.network.SseHub
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.BindException
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLEncoder
import java.util.concurrent.Semaphore

/**
 * Zero-dependency embedded HTTP + SSE ServerSocket server mirroring the Mode A Node.js contract
 * and Himig Link's proven LAN security guards.
 */
class LanKtvServer(
    private val context: Context,
    val pairing: PairingManager,
    val library: LocalMediaScanner,
    val youtube: YouTubeResolver,
    val sse: SseHub,
    private val onStateListener: RoomStateListener
) {
    private var serverSocket: ServerSocket? = null
    private var scope: CoroutineScope? = null
    private val semaphore = Semaphore(24)

    @Volatile var selectedIp: String = LanProtocol.findPreferredIpv4Address()
        private set

    val boundPort: Int get() = serverSocket?.localPort ?: -1
    val hostUrl: String get() = "http://$selectedIp:$boundPort"
    val remoteQrUrl: String
        get() = "$hostUrl/remote?code=${URLEncoder.encode(pairing.roomCode, "UTF-8")}&t=${URLEncoder.encode(pairing.pairingToken, "UTF-8")}"

    val room: RoomStateManager = RoomStateManager(
        roomCode = pairing.roomCode,
        hostUrlProvider = { hostUrl },
        qrUrlProvider = { remoteQrUrl },
        capabilitiesProvider = { buildCapabilitiesJson() },
        connectedClientsProvider = { maxOf(sse.clientCount, pairing.activeSessionCount) },
        listener = object : RoomStateListener {
            override fun onRoomStateChanged(roomJson: String) {
                sse.broadcast("room_state", roomJson)
                onStateListener.onRoomStateChanged(roomJson)
            }
            override fun onPlaybackTick(tickJson: String) {
                sse.broadcast("playback_tick", tickJson)
                onStateListener.onPlaybackTick(tickJson)
            }
            override fun onNotice(noticeJson: String) {
                sse.broadcast("notice", noticeJson)
                onStateListener.onNotice(noticeJson)
            }
            override fun onReaction(reactionJson: String) {
                sse.broadcast("reaction", reactionJson)
                onStateListener.onReaction(reactionJson)
            }
            override fun onPlaybackCommandFromState(playback: PlaybackState) {
                onStateListener.onPlaybackCommandFromState(playback)
            }
        }
    )

    fun start(preferredPort: Int = LanProtocol.DEFAULT_PORT): Int {
        selectedIp = LanProtocol.findPreferredIpv4Address()
        val socket = try {
            ServerSocket().apply {
                reuseAddress = true
                bind(InetSocketAddress("0.0.0.0", preferredPort))
            }
        } catch (_: BindException) {
            ServerSocket().apply {
                reuseAddress = true
                bind(InetSocketAddress("0.0.0.0", 0))
            }
        }
        serverSocket = socket
        sse.start()
        val srvScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        scope = srvScope
        srvScope.launch {
            while (isActive && !socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                if (!semaphore.tryAcquire()) {
                    runCatching {
                        BufferedOutputStream(client.getOutputStream()).use {
                            writeJson(it, 503, "Service Unavailable", JsonHelpers.errorJson("INTERNAL_ERROR", "Busy"))
                        }
                        client.close()
                    }
                    continue
                }
                launch {
                    try {
                        runCatching { handleClient(client) }
                    } finally {
                        semaphore.release()
                        runCatching { client.close() }
                    }
                }
            }
        }
        return socket.localPort
    }

    fun stop() {
        sse.stop()
        runCatching { serverSocket?.close() }
        serverSocket = null
        scope?.cancel()
        scope = null
    }

    private fun handleClient(socket: Socket) {
        if (!LanProtocol.isAllowedClientAddress(socket.inetAddress)) return
        val clientIp = socket.inetAddress?.hostAddress.orEmpty()
        val input = BufferedInputStream(socket.getInputStream())
        val out = BufferedOutputStream(socket.getOutputStream())

        val reqLine = readAsciiLine(input) ?: return
        val req = LanProtocol.parseHttpRequestLine(reqLine) ?: return
        val headers = HashMap<String, String>()
        while (true) {
            val line = readAsciiLine(input) ?: break
            if (line.isEmpty()) break
            val colon = line.indexOf(':')
            if (colon > 0) {
                headers[line.substring(0, colon).trim().lowercase()] = line.substring(colon + 1).trim()
            }
        }

        val contentLength = headers["content-length"]?.toIntOrNull()?.coerceIn(0, 262_144) ?: 0
        val bodyBytes = if (contentLength > 0) readExact(input, contentLength) else ByteArray(0)
        val bodyText = String(bodyBytes, Charsets.UTF_8)

        if (!req.path.startsWith("/api/")) {
            serveWebAsset(req.path, out)
            return
        }

        val token = extractToken(headers, req.queryParams)
        if (req.method == "GET" && req.path == "/api/info") {
            writeJson(out, 200, "OK", buildInfoJson().toString())
            return
        }

        if (req.method == "POST" && req.path == "/api/pair") {
            handlePair(bodyText, clientIp, out)
            return
        }

        val session = pairing.verifySession(token, clientIp)
        if (session == null) {
            writeJson(out, 401, "Unauthorized", JsonHelpers.errorJson("UNAUTHORIZED", "Pair your device first"))
            return
        }

        if (req.method == "GET" && req.path == "/api/events") {
            sse.subscribeAndBlock(session.clientId, socket, out, listOf("room_state" to room.snapshotJson()))
            return
        }

        routeAuthenticated(req.method, req.path, req.queryParams, headers, bodyText, session, out)
    }

    private fun handlePair(bodyText: String, clientIp: String, out: OutputStream) {
        val json = runCatching { JSONObject(bodyText.ifBlank { "{}" }) }.getOrDefault(JSONObject())
        val code = json.optString("code").takeIf { it.isNotBlank() }
        val token = json.optString("token").takeIf { it.isNotBlank() }
        val singer = json.optString("singerName").takeIf { it.isNotBlank() }

        val session = if (code == null && token == null && LanProtocol.isLoopbackIp(clientIp)) {
            pairing.createLocalHostSession(singer ?: "Host TV")
        } else {
            when (val res = pairing.pair(code, token, singer, clientIp)) {
                is PairResult.Ok -> res.session
                is PairResult.Fail -> {
                    val (status, errCode, msg) = when (res.reason) {
                        "rate_limited" -> Triple(429, "RATE_LIMITED", "Too many pairing attempts")
                        "banned" -> Triple(403, "FORBIDDEN", "Device blocked by host")
                        else -> Triple(401, "INVALID_CODE", "Invalid room code or pairing token")
                    }
                    writeJson(out, status, "Error", JsonHelpers.errorJson(errCode, msg))
                    return
                }
            }
        }
        val resp = JSONObject()
            .put("sessionToken", session.token)
            .put("clientId", session.clientId)
            .put("singerName", session.singerName)
            .put("isAdmin", session.isAdmin)
            .put("isLocalhost", session.isLocalhost)
            .put("roomState", JSONObject(room.snapshotJson()))
        writeJson(out, 200, "OK", resp.toString())
    }

    private fun routeAuthenticated(
        method: String,
        path: String,
        query: Map<String, String>,
        headers: Map<String, String>,
        bodyText: String,
        session: ClientSession,
        out: OutputStream
    ) {
        val canAll = session.isAdmin || room.settings.partyMode
        when {
            method == "GET" && path == "/api/state" -> writeJson(out, 200, "OK", room.snapshotJson())
            method == "GET" && path == "/api/library" -> {
                val tracks = library.list(query["q"].orEmpty(), query["limit"]?.toIntOrNull() ?: 100, query["offset"]?.toIntOrNull() ?: 0)
                val arr = JSONArray().apply { tracks.forEach { put(it.toJson()) } }
                writeJson(out, 200, "OK", JSONObject().put("tracks", arr).put("total", library.count).put("scanning", library.isScanning).toString())
            }
            method == "POST" && path == "/api/library/scan" -> {
                if (!canAll) { writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Admin required")); return }
                val tracks = library.scan()
                room.emitCurrentState()
                val arr = JSONArray().apply { tracks.forEach { put(it.toJson()) } }
                writeJson(out, 200, "OK", JSONObject().put("tracks", arr).put("total", tracks.size).put("scanning", false).toString())
            }
            method == "GET" && path == "/api/youtube/search" -> {
                val q = query["q"].orEmpty().trim()
                val useKaraoke = query["karaoke"] != "0"
                val eff = if (useKaraoke && q.isNotEmpty() && !q.contains("karaoke", true)) "$q karaoke" else q
                val items = runCatching { youtube.search(eff, 12) }.getOrDefault(emptyList())
                val arr = JSONArray().apply { items.forEach { put(it.toJson()) } }
                writeJson(out, 200, "OK", JSONObject().put("results", arr).put("query", eff).put("karaokeSuffixApplied", useKaraoke).toString())
            }
            method == "GET" && path == "/api/history" -> writeJson(out, 200, "OK", room.historyJson())
            (method == "GET" || method == "HEAD") && path.startsWith("/api/media/") -> {
                val trackId = path.removePrefix("/api/media/")
                val local = library.getById(trackId)
                if (local == null) { writeJson(out, 404, "Not Found", JsonHelpers.errorJson("NOT_FOUND", "Track not found")); return }
                streamLocalFile(method, headers["range"], File(local.absolutePath), out)
            }
            method == "POST" && path == "/api/queue" -> {
                val j = JSONObject(bodyText.ifBlank { "{}" })
                val item = room.addItem(
                    source = j.optString("source", "local"),
                    trackId = j.optString("trackId"),
                    title = j.optString("title", "Untitled"),
                    subtitle = j.optString("subtitle", "Local"),
                    singerName = j.optString("singerName", session.singerName),
                    ownerClientId = session.clientId,
                    durationSec = if (j.has("durationSec") && !j.isNull("durationSec")) j.optInt("durationSec") else null,
                    isVideo = j.optBoolean("isVideo", true),
                    thumbnailUrl = j.optString("thumbnailUrl").takeIf { it.isNotBlank() },
                    playNext = j.optBoolean("playNext", false) && canAll,
                    songbookNumber = j.optString("songbookNumber").takeIf { it.isNotBlank() }
                )
                if (item == null) { writeJson(out, 409, "Conflict", JsonHelpers.errorJson("QUEUE_FULL", "Queue full")); return }
                writeJson(out, 201, "Created", JSONObject().put("item", item.toJson()).put("roomState", JSONObject(room.snapshotJson())).toString())
            }
            method == "DELETE" && path.startsWith("/api/queue/") -> {
                val id = path.removePrefix("/api/queue/")
                val target = room.findItem(id) ?: run { writeJson(out, 404, "Not Found", JsonHelpers.errorJson("NOT_FOUND", "Missing item")); return }
                if (target.ownerClientId != session.clientId && !canAll) { writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Own songs only")); return }
                room.removeItem(id)
                writeJson(out, 200, "OK", room.snapshotJson())
            }
            method == "POST" && path == "/api/queue/reorder" -> {
                if (!canAll) { writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Admin required")); return }
                val arr = JSONObject(bodyText.ifBlank { "{}" }).optJSONArray("orderedItemIds") ?: JSONArray()
                room.reorder((0 until arr.length()).map { arr.getString(it) })
                writeJson(out, 200, "OK", room.snapshotJson())
            }
            method == "POST" && path == "/api/player/claim" -> {
                val j = JSONObject(bodyText.ifBlank { "{}" })
                val claimed = room.claimPlayer(session.clientId, j.optString("kind", "tv"), j.optString("label", "TV Screen"), j.optBoolean("force", false))
                writeJson(out, 200, "OK", JSONObject().put("claimed", claimed).put("activePlayer", room.activePlayer?.toJson() ?: JSONObject.NULL).put("playback", room.playback.toJson()).toString())
            }
            method == "POST" && path == "/api/player/release" -> {
                room.releasePlayer(session.clientId)
                writeJson(out, 200, "OK", room.snapshotJson())
            }
            method == "POST" && path == "/api/player/heartbeat" -> {
                val j = JSONObject(bodyText.ifBlank { "{}" })
                room.heartbeat(session.clientId, if (j.has("positionSec")) j.optDouble("positionSec") else null, if (j.has("durationSec")) j.optDouble("durationSec") else null, if (j.has("isPlaying")) j.optBoolean("isPlaying") else null)
                writeJson(out, 200, "OK", "{\"ok\":true}")
            }
            method == "POST" && path == "/api/player/command" -> handlePlayerCommand(bodyText, session, canAll, out)
            method == "POST" && path == "/api/reaction" -> {
                val j = JSONObject(bodyText.ifBlank { "{}" })
                writeJson(out, 200, "OK", room.emitReaction(j.optString("kind", "clap"), j.optString("singerName", session.singerName)))
            }
            method == "POST" && path == "/api/admin/unlock" -> {
                val pin = JSONObject(bodyText.ifBlank { "{}" }).optString("pin")
                if (!pairing.unlockAdmin(session.token, pin)) { writeJson(out, 401, "Unauthorized", JsonHelpers.errorJson("INVALID_PIN", "Wrong PIN")); return }
                writeJson(out, 200, "OK", "{\"isAdmin\":true}")
            }
            method == "PATCH" && path == "/api/admin/settings" -> {
                if (!session.isAdmin) { writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Admin required")); return }
                val j = JSONObject(bodyText.ifBlank { "{}" })
                if (j.has("partyMode")) room.settings.partyMode = j.optBoolean("partyMode")
                if (j.has("selectedIp")) selectedIp = LanProtocol.findPreferredIpv4Address(j.optString("selectedIp"))
                room.emitCurrentState()
                writeJson(out, 200, "OK", room.snapshotJson())
            }
            method == "GET" && path == "/api/admin/clients" -> {
                if (!session.isAdmin) { writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Admin required")); return }
                val arr = JSONArray().apply { pairing.listClients().forEach { put(it.toSummaryJson()) } }
                writeJson(out, 200, "OK", JSONObject().put("clients", arr).toString())
            }
            method == "POST" && path == "/api/admin/kick" -> {
                if (!session.isAdmin) { writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Admin required")); return }
                val j = JSONObject(bodyText.ifBlank { "{}" })
                val kicked = pairing.kickClient(j.optString("clientId"), j.optBoolean("banIp", false))
                if (kicked == null) { writeJson(out, 404, "Not Found", JsonHelpers.errorJson("NOT_FOUND", "Client not found")); return }
                sse.disconnectClient(kicked.clientId)
                room.releasePlayer(kicked.clientId)
                writeJson(out, 200, "OK", JSONObject().put("kicked", true).toString())
            }
            else -> writeJson(out, 404, "Not Found", JsonHelpers.errorJson("NOT_FOUND", "Unknown route: $path"))
        }
    }

    private fun handlePlayerCommand(bodyText: String, session: ClientSession, canAll: Boolean, out: OutputStream) {
        val isActive = room.activePlayer?.clientId == session.clientId
        val isOwner = room.playback.currentItem?.ownerClientId == session.clientId
        if (!isActive && !isOwner && !canAll) {
            writeJson(out, 403, "Forbidden", JsonHelpers.errorJson("FORBIDDEN", "Admin or active player required"))
            return
        }
        val j = JSONObject(bodyText.ifBlank { "{}" })
        when (j.optString("command")) {
            "play" -> room.setPlaying(true)
            "pause" -> room.setPlaying(false)
            "toggle" -> room.setPlaying(!room.playback.isPlaying)
            "seek" -> room.seek(j.optDouble("value", 0.0))
            "restart" -> room.seek(0.0)
            "skip" -> room.skip()
            "volume" -> room.setVolume(j.optDouble("value", 1.0))
            "pitch" -> room.setPitch(j.optInt("value", 0))
            "tempo" -> room.setTempo(j.optDouble("value", 1.0))
            "ended" -> room.ended(j.optString("itemId").takeIf { it.isNotBlank() })
            "report_error" -> room.reportFailure(j.optString("itemId").takeIf { it.isNotBlank() }, j.optString("reason"))
        }
        writeJson(out, 200, "OK", room.snapshotJson())
    }

    private fun serveWebAsset(rawPath: String, out: OutputStream) {
        val clean = rawPath.trimStart('/').takeIf { it.isNotEmpty() && !it.contains("..") } ?: "index.html"
        val assetPath = "web/$clean"
        val bytes = runCatching { context.assets.open(assetPath).use { it.readBytes() } }
            .getOrElse {
                runCatching { context.assets.open("web/index.html").use { it.readBytes() } }
                    .getOrElse { "<h1>Himig Karaoke</h1>".toByteArray(Charsets.UTF_8) }
            }
        val mime = if (clean.contains('.') && !clean.endsWith(".html")) LanProtocol.guessMimeType(clean) else "text/html; charset=utf-8"
        val header = "HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nContent-Length: ${bytes.size}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
        out.write(header.toByteArray(Charsets.UTF_8))
        out.write(bytes)
        out.flush()
    }

    private fun streamLocalFile(method: String, rangeHeader: String?, file: File, out: OutputStream) {
        if (!file.exists() || !file.isFile) {
            writeJson(out, 404, "Not Found", JsonHelpers.errorJson("NOT_FOUND", "File missing"))
            return
        }
        val total = file.length()
        val mime = LanProtocol.guessMimeType(file.name)
        val range = LanProtocol.parseByteRange(rangeHeader, total)
        val start = range?.start ?: 0L
        val end = range?.endInclusive ?: (total - 1L)
        val len = (end - start + 1L).coerceAtLeast(0L)
        val status = if (range != null) "206 Partial Content" else "200 OK"
        val header = buildString {
            append("HTTP/1.1 $status\r\n")
            append("Content-Type: $mime\r\n")
            append("Accept-Ranges: bytes\r\n")
            if (range != null) append("Content-Range: bytes $start-$end/$total\r\n")
            append("Content-Length: $len\r\n")
            append("Connection: close\r\n\r\n")
        }
        out.write(header.toByteArray(Charsets.UTF_8))
        if (method == "HEAD") { out.flush(); return }
        RandomAccessFile(file, "r").use { raf ->
            raf.seek(start)
            val buf = ByteArray(32 * 1024)
            var left = len
            while (left > 0L) {
                val n = raf.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                if (n <= 0) break
                out.write(buf, 0, n)
                left -= n
            }
        }
        out.flush()
    }

    private fun buildCapabilitiesJson(): JSONObject = JSONObject()
        .put("youtube", youtube.isAvailable)
        .put("ffmpeg", false)
        .put("pitchShift", true) // Native ExoPlayer PlaybackParameters
        .put("cache", true)
        .put("localLibrary", true)
        .put("localTrackCount", library.count)
        .put("vocalToggle", false)
        .put("androidHost", true)
        .put("mdns", true)

    private fun buildInfoJson(): JSONObject {
        val ifacesArr = JSONArray().apply {
            LanProtocol.listSiteLocalInterfaces().forEach { i ->
                put(JSONObject().put("name", i.name).put("address", i.address).put("priority", i.priority).put("kind", i.kind))
            }
        }
        return JSONObject()
            .put("appName", "Himig Karaoke")
            .put("protocolVersion", LanProtocol.PROTOCOL_VERSION)
            .put("hostUrl", hostUrl)
            .put("selectedIp", selectedIp)
            .put("port", boundPort)
            .put("interfaces", ifacesArr)
            .put("capabilities", buildCapabilitiesJson())
            .put("adminPinEnabled", pairing.hasAdminPin)
            .put("partyMode", room.settings.partyMode)
            .put("fairRotation", room.settings.fairRotation)
    }

    private fun extractToken(headers: Map<String, String>, query: Map<String, String>): String? {
        headers["authorization"]?.let { if (it.startsWith("Bearer ", true)) return it.substring(7).trim() }
        headers["x-himig-token"]?.let { if (it.isNotBlank()) return it.trim() }
        return query["token"]?.takeIf { it.isNotBlank() }
    }

    private fun readAsciiLine(input: BufferedInputStream): String? {
        val sb = StringBuilder()
        while (true) {
            val c = input.read()
            if (c < 0) return if (sb.isEmpty()) null else sb.toString()
            if (c == '\n'.code) return sb.toString().trimEnd('\r')
            sb.append(c.toChar())
            if (sb.length > 8192) return sb.toString()
        }
    }

    private fun readExact(input: BufferedInputStream, len: Int): ByteArray {
        val out = ByteArray(len)
        var off = 0
        while (off < len) {
            val r = input.read(out, off, len - off)
            if (r <= 0) break
            off += r
        }
        return if (off == len) out else out.copyOf(off)
    }

    private fun writeJson(out: OutputStream, status: Int, reason: String, json: String) {
        val bytes = json.toByteArray(Charsets.UTF_8)
        val header = "HTTP/1.1 $status $reason\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: ${bytes.size}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
        out.write(header.toByteArray(Charsets.UTF_8))
        out.write(bytes)
        out.flush()
    }
}
