package com.kurixutian.himigkaraoke.network

import java.io.OutputStream
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

class SseHub {
    private class Subscriber(
        val id: Long,
        val clientId: String,
        val socket: Socket,
        val out: OutputStream
    )

    private val subscribers = ConcurrentHashMap<Long, Subscriber>()
    private val nextId = AtomicLong(1L)
    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var keepaliveFuture: ScheduledFuture<*>? = null

    val clientCount: Int get() = subscribers.size

    fun start() {
        if (keepaliveFuture != null) return
        keepaliveFuture = scheduler.scheduleAtFixedRate({
            val ping = ": keepalive\n\n".toByteArray(Charsets.UTF_8)
            subscribers.entries.forEach { (id, sub) ->
                if (!writeSafe(sub, ping)) {
                    removeAndClose(id, sub)
                }
            }
        }, 15L, 15L, TimeUnit.SECONDS)
    }

    fun stop() {
        keepaliveFuture?.cancel(true)
        keepaliveFuture = null
        subscribers.entries.forEach { (id, sub) -> removeAndClose(id, sub) }
        scheduler.shutdownNow()
    }

    fun subscribeAndBlock(
        clientId: String,
        socket: Socket,
        out: OutputStream,
        initialFrames: List<Pair<String, String>>
    ) {
        val header = buildString {
            append("HTTP/1.1 200 OK\r\n")
            append("Content-Type: text/event-stream; charset=utf-8\r\n")
            append("Cache-Control: no-cache, no-transform\r\n")
            append("Connection: keep-alive\r\n")
            append("X-Content-Type-Options: nosniff\r\n")
            append("\r\n")
            append("retry: 2500\n\n")
        }.toByteArray(Charsets.UTF_8)

        val sub = Subscriber(nextId.getAndIncrement(), clientId, socket, out)
        if (!writeSafe(sub, header)) return
        initialFrames.forEach { (event, json) ->
            if (!writeSafe(sub, formatFrame(event, json))) return
        }

        subscribers[sub.id] = sub
        try {
            // Hold the connection open until socket closes or client is disconnected.
            val buf = ByteArray(16)
            val input = socket.getInputStream()
            while (!socket.isClosed && subscribers.containsKey(sub.id)) {
                val read = runCatching { input.read(buf) }.getOrDefault(-1)
                if (read < 0) break
            }
        } finally {
            removeAndClose(sub.id, sub)
        }
    }

    fun broadcast(event: String, jsonPayload: String) {
        val frame = formatFrame(event, jsonPayload)
        subscribers.entries.forEach { (id, sub) ->
            if (!writeSafe(sub, frame)) {
                removeAndClose(id, sub)
            }
        }
    }

    fun disconnectClient(clientId: String) {
        subscribers.entries.forEach { (id, sub) ->
            if (sub.clientId == clientId) {
                removeAndClose(id, sub)
            }
        }
    }

    private fun formatFrame(event: String, jsonPayload: String): ByteArray =
        "event: $event\ndata: $jsonPayload\n\n".toByteArray(Charsets.UTF_8)

    private fun writeSafe(sub: Subscriber, bytes: ByteArray): Boolean {
        return synchronized(sub) {
            runCatching {
                sub.out.write(bytes)
                sub.out.flush()
                true
            }.getOrDefault(false)
        }
    }

    private fun removeAndClose(id: Long, sub: Subscriber) {
        subscribers.remove(id)
        runCatching { sub.socket.close() }
    }
}
