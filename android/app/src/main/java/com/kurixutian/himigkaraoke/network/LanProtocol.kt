package com.kurixutian.himigkaraoke.network

import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.URLDecoder
import java.security.SecureRandom
import java.util.Locale
import kotlin.math.pow

data class LanInterfaceInfo(
    val name: String,
    val address: String,
    val priority: Int,
    val kind: String
)

data class ByteRange(
    val start: Long,
    val endInclusive: Long
) {
    val length: Long get() = (endInclusive - start + 1L).coerceAtLeast(0L)
}

data class HttpRequestLine(
    val method: String,
    val path: String,
    val queryParams: Map<String, String>
)

object LanProtocol {
    const val DEFAULT_PORT = 8555
    const val SERVICE_TYPE = "_himig-ktv._tcp."
    const val PROTOCOL_VERSION = 1
    const val ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
    const val ROOM_CODE_LENGTH = 5
    const val PITCH_MIN = -6
    const val PITCH_MAX = 6

    private val secureRandom = SecureRandom()

    fun isAllowedClientAddress(address: InetAddress?): Boolean {
        if (address == null) return false
        return address.isSiteLocalAddress || address.isLoopbackAddress
    }

    fun isLoopbackIp(ip: String?): Boolean {
        val clean = ip?.trim().orEmpty()
        return clean == "127.0.0.1" || clean == "::1" || clean == "localhost" || clean.startsWith("127.")
    }

    fun classifyInterface(name: String): Pair<String, Int> {
        val lower = name.lowercase(Locale.ROOT)
        // Strict priority: eth > wlan > ap > other
        return when {
            lower.startsWith("eth") || lower.startsWith("en") || lower.startsWith("em") -> "eth" to 0
            lower.startsWith("wlan") || lower.startsWith("wi-fi") || lower.startsWith("wl") -> "wlan" to 1
            lower.startsWith("ap") || lower.startsWith("swlan") || lower.startsWith("hotspot") -> "ap" to 2
            else -> "other" to 3
        }
    }

    fun listSiteLocalInterfaces(): List<LanInterfaceInfo> {
        return runCatching {
            val out = mutableListOf<LanInterfaceInfo>()
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
            while (ifaces.hasMoreElements()) {
                val iface = ifaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val (kind, priority) = classifyInterface(iface.name)
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        out.add(LanInterfaceInfo(iface.name, addr.hostAddress ?: continue, priority, kind))
                    }
                }
            }
            out.sortedWith(compareBy<LanInterfaceInfo> { it.priority }.thenBy { it.name })
        }.getOrDefault(emptyList())
    }

    fun findPreferredIpv4Address(requestedIp: String? = null): String {
        val interfaces = listSiteLocalInterfaces()
        if (!requestedIp.isNullOrBlank()) {
            if (isLoopbackIp(requestedIp)) return requestedIp
            interfaces.firstOrNull { it.address == requestedIp }?.let { return it.address }
        }
        return interfaces.firstOrNull()?.address ?: "127.0.0.1"
    }

    fun generateRoomCode(): String {
        val bytes = ByteArray(ROOM_CODE_LENGTH)
        secureRandom.nextBytes(bytes)
        val sb = StringBuilder(ROOM_CODE_LENGTH)
        for (b in bytes) {
            val idx = (b.toInt() and 0xFF) % ROOM_CODE_ALPHABET.length
            sb.append(ROOM_CODE_ALPHABET[idx])
        }
        return sb.toString()
    }

    fun normalizeRoomCode(raw: String): String =
        raw.trim().uppercase(Locale.ROOT).filter { it.isLetterOrDigit() }

    fun generateToken(numBytes: Int = 20): String {
        val bytes = ByteArray(numBytes)
        secureRandom.nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun clampPitch(semitones: Int): Int = semitones.coerceIn(PITCH_MIN, PITCH_MAX)

    fun semitonesToPitchRatio(semitones: Int): Float =
        2.0.pow(clampPitch(semitones) / 12.0).toFloat()

    fun parseHttpRequestLine(line: String): HttpRequestLine? {
        val parts = line.trim().split(' ').filter { it.isNotEmpty() }
        if (parts.size < 2) return null
        val method = parts[0].uppercase(Locale.ROOT)
        if (method !in setOf("GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS")) return null
        val rawTarget = parts[1]
        val qIdx = rawTarget.indexOf('?')
        val path = if (qIdx >= 0) rawTarget.substring(0, qIdx) else rawTarget
        val query = mutableMapOf<String, String>()
        if (qIdx >= 0 && qIdx + 1 < rawTarget.length) {
            rawTarget.substring(qIdx + 1).split('&').forEach { pair ->
                if (pair.isEmpty()) return@forEach
                val eq = pair.indexOf('=')
                if (eq >= 0) {
                    val k = runCatching { URLDecoder.decode(pair.substring(0, eq), "UTF-8") }.getOrDefault("")
                    val v = runCatching { URLDecoder.decode(pair.substring(eq + 1), "UTF-8") }.getOrDefault("")
                    if (k.isNotEmpty()) query[k] = v
                } else {
                    val k = runCatching { URLDecoder.decode(pair, "UTF-8") }.getOrDefault("")
                    if (k.isNotEmpty()) query[k] = ""
                }
            }
        }
        return HttpRequestLine(method, path, query)
    }

    fun parseByteRange(rangeHeader: String?, totalSize: Long): ByteRange? {
        if (rangeHeader.isNullOrBlank() || !rangeHeader.startsWith("bytes=")) return null
        if (totalSize <= 0L) return null
        val spec = rangeHeader.substring(6).substringBefore(',').trim()
        val dash = spec.indexOf('-')
        if (dash < 0) return null
        val startStr = spec.substring(0, dash).trim()
        val endStr = spec.substring(dash + 1).trim()
        if (startStr.isEmpty() && endStr.isEmpty()) return null

        return if (startStr.isEmpty()) {
            val suffix = endStr.toLongOrNull() ?: return null
            if (suffix <= 0L) return null
            val start = (totalSize - suffix).coerceAtLeast(0L)
            ByteRange(start, totalSize - 1L)
        } else {
            val start = startStr.toLongOrNull() ?: return null
            if (start < 0L || start >= totalSize) return null
            val end = if (endStr.isEmpty()) {
                totalSize - 1L
            } else {
                val parsedEnd = endStr.toLongOrNull() ?: return null
                if (parsedEnd < start) return null
                parsedEnd.coerceAtMost(totalSize - 1L)
            }
            ByteRange(start, end)
        }
    }

    fun guessMimeType(path: String): String {
        val ext = path.substringAfterLast('.', "").lowercase(Locale.ROOT)
        return when (ext) {
            "html" -> "text/html; charset=utf-8"
            "js", "mjs" -> "text/javascript; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "json" -> "application/json; charset=utf-8"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            "mp4", "m4v" -> "video/mp4"
            "mkv" -> "video/x-matroska"
            "webm" -> "video/webm"
            "mp3" -> "audio/mpeg"
            "m4a" -> "audio/mp4"
            "flac" -> "audio/flac"
            "wav" -> "audio/wav"
            else -> "application/octet-stream"
        }
    }
}
