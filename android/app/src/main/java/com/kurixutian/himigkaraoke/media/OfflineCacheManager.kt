package com.kurixutian.himigkaraoke.media

import android.content.Context
import android.os.Environment
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Lightweight offline LRU cache manager for Android Mode B.
 * Prefers a removable USB/MicroSD external cache directory when writable,
 * falling back to app-private cacheDir/yt_cache.
 */
class OfflineCacheManager(
    context: Context,
    val maxBytes: Long = DEFAULT_MAX_BYTES
) {
    val cacheDir: File = selectPreferredCacheDir(context).apply { mkdirs() }

    private fun selectPreferredCacheDir(context: Context): File {
        val externals = runCatching { context.externalCacheDirs }.getOrNull().orEmpty()
        for (idx in 1 until externals.size) {
            val dir = externals[idx] ?: continue
            val mounted = runCatching { Environment.getExternalStorageState(dir) == Environment.MEDIA_MOUNTED }.getOrDefault(false)
            if (mounted && dir.canWrite()) {
                return File(dir, "yt_cache")
            }
        }
        return File(context.cacheDir, "yt_cache")
    }

    private fun listCacheFiles(): List<File> =
        cacheDir.listFiles()?.filter { it.isFile && it.length() > 0L }?.sortedByDescending { it.lastModified() }.orEmpty()

    fun statusJson(policy: String): JSONObject {
        val files = listCacheFiles()
        var total = 0L
        val arr = JSONArray()
        for (f in files) {
            val size = f.length()
            total += size
            val videoId = f.nameWithoutExtension
            arr.put(
                JSONObject()
                    .put("videoId", videoId)
                    .put("trackId", "yt_$videoId")
                    .put("sizeBytes", size)
                    .put("updatedAt", f.lastModified())
            )
        }
        return JSONObject()
            .put("policy", policy)
            .put("totalBytes", total)
            .put("maxBytes", maxBytes)
            .put("items", arr)
    }

    fun deleteByVideoId(videoId: String): Boolean {
        val clean = videoId.trim().filter { it.isLetterOrDigit() || it == '_' || it == '-' }
        if (clean.isEmpty()) return false
        var removed = false
        cacheDir.listFiles()?.forEach { f ->
            if (f.isFile && f.nameWithoutExtension == clean && f.delete()) {
                removed = true
            }
        }
        return removed
    }

    fun clearAll(): Int {
        var count = 0
        cacheDir.listFiles()?.forEach { f ->
            if (f.isFile && f.delete()) count += 1
        }
        return count
    }

    fun evictToFit(incomingBytes: Long) {
        val files = listCacheFiles().sortedBy { it.lastModified() }
        var total = files.sumOf { it.length() }
        val safeIncoming = incomingBytes.coerceAtLeast(0L)
        for (f in files) {
            if (total + safeIncoming <= maxBytes) break
            val size = f.length()
            if (f.delete()) total -= size
        }
    }

    companion object {
        const val DEFAULT_MAX_BYTES = 2L * 1024L * 1024L * 1024L // 2 GiB
    }
}
