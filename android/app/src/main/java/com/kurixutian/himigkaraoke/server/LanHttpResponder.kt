package com.kurixutian.himigkaraoke.server

import android.content.Context
import com.kurixutian.himigkaraoke.network.LanProtocol
import java.io.BufferedInputStream
import java.io.File
import java.io.OutputStream
import java.io.RandomAccessFile

/**
 * Low-level HTTP/1.1 framing, asset serving, and HTTP Range file streaming helpers
 * extracted from LanKtvServer for single-responsibility clarity.
 */
object LanHttpResponder {

    fun writeJson(out: OutputStream, status: Int, reason: String, json: String) {
        val bytes = json.toByteArray(Charsets.UTF_8)
        val header = "HTTP/1.1 $status $reason\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n" +
            "Cache-Control: no-store\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "X-Content-Type-Options: nosniff\r\n" +
            "Connection: close\r\n\r\n"
        out.write(header.toByteArray(Charsets.UTF_8))
        out.write(bytes)
        out.flush()
    }

    fun serveWebAsset(context: Context, rawPath: String, out: OutputStream) {
        val clean = rawPath.trimStart('/').takeIf { it.isNotEmpty() && !it.contains("..") } ?: "index.html"
        val bytes = runCatching { context.assets.open("web/$clean").use { it.readBytes() } }
            .getOrElse {
                runCatching { context.assets.open("web/index.html").use { it.readBytes() } }
                    .getOrElse { "<h1>Himig Karaoke</h1>".toByteArray(Charsets.UTF_8) }
            }
        val mime = if (clean.contains('.') && !clean.endsWith(".html")) {
            LanProtocol.guessMimeType(clean)
        } else {
            "text/html; charset=utf-8"
        }
        val header = "HTTP/1.1 200 OK\r\n" +
            "Content-Type: $mime\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "X-Content-Type-Options: nosniff\r\n" +
            "Connection: close\r\n\r\n"
        out.write(header.toByteArray(Charsets.UTF_8))
        out.write(bytes)
        out.flush()
    }

    fun streamLocalFile(method: String, rangeHeader: String?, file: File, out: OutputStream) {
        if (!file.exists() || !file.isFile) {
            writeJson(out, 404, "Not Found", JsonHelpers.errorJson("NOT_FOUND", "File missing"))
            return
        }
        val total = file.length()
        val mime = LanProtocol.guessMimeType(file.name)
        val hasRange = !rangeHeader.isNullOrBlank()
        val range = if (hasRange) LanProtocol.parseByteRange(rangeHeader, total) else null

        if (hasRange && range == null) {
            val header = "HTTP/1.1 416 Range Not Satisfiable\r\n" +
                "Content-Range: bytes */$total\r\n" +
                "Content-Length: 0\r\n" +
                "Connection: close\r\n\r\n"
            out.write(header.toByteArray(Charsets.UTF_8))
            out.flush()
            return
        }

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
        if (method == "HEAD") {
            out.flush()
            return
        }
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

    fun readAsciiLine(input: BufferedInputStream): String? {
        val sb = StringBuilder()
        while (true) {
            val c = input.read()
            if (c < 0) return if (sb.isEmpty()) null else sb.toString()
            if (c == '\n'.code) return sb.toString().trimEnd('\r')
            sb.append(c.toChar())
            if (sb.length > 8192) return sb.toString()
        }
    }

    fun readExact(input: BufferedInputStream, len: Int): ByteArray {
        val out = ByteArray(len)
        var off = 0
        while (off < len) {
            val r = input.read(out, off, len - off)
            if (r <= 0) break
            off += r
        }
        return if (off == len) out else out.copyOf(off)
    }
}
