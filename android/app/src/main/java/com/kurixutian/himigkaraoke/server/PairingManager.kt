package com.kurixutian.himigkaraoke.server

import com.kurixutian.himigkaraoke.network.LanProtocol
import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

data class ClientSession(
    val clientId: String,
    val token: String,
    var singerName: String,
    val ip: String,
    var isAdmin: Boolean,
    val isLocalhost: Boolean,
    val pairedAt: Long,
    var lastSeenAt: Long
) {
    fun toSummaryJson(): JSONObject = JSONObject()
        .put("clientId", clientId)
        .put("singerName", singerName)
        .put("ip", ip)
        .put("isAdmin", isAdmin)
        .put("isLocalhost", isLocalhost)
        .put("pairedAt", pairedAt)
        .put("lastSeenAt", lastSeenAt)
}

sealed class PairResult {
    data class Ok(val session: ClientSession) : PairResult()
    data class Fail(val reason: String) : PairResult()
}

class PairingManager(
    @Volatile private var adminPin: String? = null,
    val roomCode: String = LanProtocol.generateRoomCode(),
    val pairingToken: String = LanProtocol.generateToken(18),
    private val nowFn: () -> Long = { System.currentTimeMillis() }
) {
    private data class RateBucket(var count: Int, var resetAt: Long)

    private val sessionsByToken = ConcurrentHashMap<String, ClientSession>()
    private val sessionsById = ConcurrentHashMap<String, ClientSession>()
    private val bannedIps = ConcurrentHashMap.newKeySet<String>()
    private val rateBuckets = ConcurrentHashMap<String, RateBucket>()

    val hasAdminPin: Boolean get() = !adminPin.isNullOrBlank()
    val activeSessionCount: Int get() = sessionsById.size

    fun setAdminPin(pin: String?) {
        adminPin = pin?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun pair(code: String?, token: String?, singerName: String?, rawIp: String?): PairResult {
        val ip = rawIp?.trim().orEmpty()
        val isLocal = LanProtocol.isLoopbackIp(ip)

        if (!isLocal && bannedIps.contains(ip)) return PairResult.Fail("banned")
        if (!isLocal && !checkRateLimit(ip)) return PairResult.Fail("rate_limited")

        val tokenOk = !token.isNullOrBlank() && safeEqual(token.trim(), pairingToken)
        val codeOk = !code.isNullOrBlank() && LanProtocol.normalizeRoomCode(code) == roomCode
        if (!tokenOk && !codeOk) return PairResult.Fail("invalid")

        return PairResult.Ok(createSession(ip, sanitizeName(singerName, "Guest"), isLocal))
    }

    fun createLocalHostSession(label: String = "Host TV"): ClientSession =
        createSession("127.0.0.1", sanitizeName(label, "Host TV"), true)

    fun verifySession(token: String?, rawIp: String?): ClientSession? {
        if (token.isNullOrBlank()) return null
        val session = sessionsByToken[token] ?: return null
        val ip = rawIp?.trim().orEmpty()
        if (!LanProtocol.isLoopbackIp(ip) && bannedIps.contains(ip)) return null
        session.lastSeenAt = nowFn()
        return session
    }

    fun unlockAdmin(token: String, pin: String): Boolean {
        val session = sessionsByToken[token] ?: return false
        if (session.isLocalhost) return true
        val configured = adminPin ?: return false
        if (!safeEqual(pin.trim(), configured)) return false
        session.isAdmin = true
        session.lastSeenAt = nowFn()
        return true
    }

    fun updateSingerName(clientId: String, name: String) {
        sessionsById[clientId]?.let { it.singerName = sanitizeName(name, it.singerName) }
    }

    fun kickClient(clientId: String, banIp: Boolean): ClientSession? {
        val session = sessionsById[clientId] ?: return null
        if (session.isLocalhost) return null
        sessionsById.remove(clientId)
        sessionsByToken.remove(session.token)
        if (banIp && session.ip.isNotEmpty() && !LanProtocol.isLoopbackIp(session.ip)) {
            bannedIps.add(session.ip)
        }
        return session
    }

    fun listClients(): List<ClientSession> = sessionsById.values.toList()

    private fun checkRateLimit(ip: String): Boolean {
        val key = ip.ifBlank { "unknown" }
        val now = nowFn()
        synchronized(rateBuckets) {
            val bucket = rateBuckets[key]
            if (bucket == null || now >= bucket.resetAt) {
                rateBuckets[key] = RateBucket(1, now + 60_000L)
                return true
            }
            if (bucket.count >= 12) return false
            bucket.count += 1
            return true
        }
    }

    private fun createSession(ip: String, singerName: String, isLocalhost: Boolean): ClientSession {
        val now = nowFn()
        val session = ClientSession(
            clientId = "c_${LanProtocol.generateToken(6)}",
            token = LanProtocol.generateToken(24),
            singerName = singerName,
            ip = ip,
            isAdmin = isLocalhost,
            isLocalhost = isLocalhost,
            pairedAt = now,
            lastSeenAt = now
        )
        sessionsByToken[session.token] = session
        sessionsById[session.clientId] = session
        return session
    }

    private fun safeEqual(a: String, b: String): Boolean =
        MessageDigest.isEqual(a.toByteArray(Charsets.UTF_8), b.toByteArray(Charsets.UTF_8))

    private fun sanitizeName(raw: String?, fallback: String): String {
        val cleaned = raw?.replace(Regex("[\\r\\n\\t<>]"), " ")?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
        return if (cleaned.isEmpty()) fallback else cleaned.take(32)
    }
}
