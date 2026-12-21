package com.kurixutian.himigkaraoke.media

import android.content.Context
import android.os.Environment
import com.kurixutian.himigkaraoke.server.LocalTrack
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

class LocalMediaScanner(private val context: Context) {
    private val indexFile = File(context.filesDir, "library-index.json")
    private val tracksById = ConcurrentHashMap<String, LocalTrack>()
    private val songbookByPath = LinkedHashMap<String, String>()
    private var nextSongbook = 10001
    @Volatile var isScanning: Boolean = false
        private set

    private val videoExts = setOf("mp4", "mkv", "webm")
    private val mediaExts = videoExts + setOf("mp3", "m4a", "flac")

    init {
        loadIndex()
    }

    val count: Int get() = tracksById.size

    fun scan(): List<LocalTrack> {
        if (isScanning) return list()
        isScanning = true
        try {
            val roots = collectSearchRoots()
            val found = LinkedHashMap<String, LocalTrack>()
            roots.forEach { root -> walk(root, root, found, depth = 0) }
            tracksById.clear()
            tracksById.putAll(found)
            saveIndex()
            return list()
        } finally {
            isScanning = false
        }
    }

    fun list(query: String = "", limit: Int = 100, offset: Int = 0): List<LocalTrack> {
        val q = query.trim().lowercase(Locale.ROOT)
        return tracksById.values
            .filter { t ->
                q.isEmpty() ||
                    t.title.lowercase(Locale.ROOT).contains(q) ||
                    t.artist.lowercase(Locale.ROOT).contains(q) ||
                    t.songbookNumber.contains(q)
            }
            .sortedBy { it.title.lowercase(Locale.ROOT) }
            .drop(offset.coerceAtLeast(0))
            .take(limit.coerceIn(1, 200))
    }

    fun getById(id: String): LocalTrack? = tracksById[id]

    /**
     * Sideloaded APK: checks internal standard folders + mounted removable USB / MicroSD volumes
     * under /storage/ (common on TV98 Android 13 boxes).
     */
    private fun collectSearchRoots(): List<File> {
        val roots = mutableListOf<File>()
        runCatching {
            val ext = Environment.getExternalStorageDirectory()
            listOf("HimigKaraoke", "Karaoke", "Movies", "Music", "Download").forEach { name ->
                val dir = File(ext, name)
                if (dir.exists() && dir.isDirectory && dir.canRead()) roots.add(dir)
            }
        }
        runCatching {
            File("/storage").listFiles()?.forEach { vol ->
                if (!vol.isDirectory || !vol.canRead()) return@forEach
                if (vol.name == "emulated" || vol.name == "self") return@forEach
                // Removable USB or MicroSD volume
                roots.add(vol)
            }
        }
        context.getExternalFilesDir(null)?.let { appDir ->
            if (appDir.exists() && appDir.canRead()) roots.add(appDir)
        }
        return roots.distinctBy { runCatching { it.canonicalPath }.getOrDefault(it.absolutePath) }
    }

    private fun walk(root: File, dir: File, out: MutableMap<String, LocalTrack>, depth: Int) {
        if (depth > 5) return
        val children = runCatching { dir.listFiles() }.getOrNull() ?: return
        for (child in children) {
            if (child.name.startsWith(".")) continue
            if (child.isDirectory) {
                walk(root, child, out, depth + 1)
                continue
            }
            if (!child.isFile) continue
            val ext = child.extension.lowercase(Locale.ROOT)
            if (ext !in mediaExts) continue

            val absPath = runCatching { child.canonicalPath }.getOrDefault(child.absolutePath)
            val id = stableId(absPath)
            val (artist, title) = parseName(child.nameWithoutExtension)
            val folder = runCatching { child.parentFile?.relativeTo(root)?.path }.getOrNull().orEmpty().ifBlank { "/" }
            val songbook = synchronized(songbookByPath) {
                songbookByPath[absPath] ?: String.format(Locale.ROOT, "%05d", nextSongbook++).also {
                    songbookByPath[absPath] = it
                }
            }

            out[id] = LocalTrack(
                id = id,
                title = title,
                artist = artist,
                folder = folder,
                ext = ".$ext",
                sizeBytes = child.length(),
                isVideo = ext in videoExts,
                songbookNumber = songbook,
                absolutePath = absPath
            )
        }
    }

    private fun parseName(stem: String): Pair<String, String> {
        val clean = stem.replace('_', ' ').trim()
        val sep = clean.indexOf(" - ")
        return if (sep > 0) {
            clean.substring(0, sep).trim().ifEmpty { "Local Artist" } to
                clean.substring(sep + 3).trim().ifEmpty { clean }
        } else {
            "Local Library" to clean
        }
    }

    private fun stableId(path: String): String {
        val hash = MessageDigest.getInstance("SHA-1").digest(path.toByteArray(Charsets.UTF_8))
        return "loc_" + hash.take(6).joinToString("") { "%02x".format(it) }
    }

    private fun loadIndex() {
        if (!indexFile.exists()) return
        runCatching {
            val obj = JSONObject(indexFile.readText(Charsets.UTF_8))
            nextSongbook = obj.optInt("nextSongbook", 10001).coerceAtLeast(10001)
            val map = obj.optJSONObject("songbookByPath")
            map?.keys()?.forEach { key -> songbookByPath[key] = map.getString(key) }
            val arr = obj.optJSONArray("tracks") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val t = arr.getJSONObject(i)
                val abs = t.optString("absolutePath")
                if (abs.isEmpty() || !File(abs).exists()) continue
                val id = t.getString("id")
                tracksById[id] = LocalTrack(
                    id = id,
                    title = t.getString("title"),
                    artist = t.getString("artist"),
                    folder = t.optString("folder", "/"),
                    ext = t.optString("ext", ".mp4"),
                    sizeBytes = t.optLong("sizeBytes", 0L),
                    isVideo = t.optBoolean("isVideo", true),
                    songbookNumber = t.optString("songbookNumber", "10001"),
                    absolutePath = abs
                )
            }
        }
    }

    private fun saveIndex() {
        runCatching {
            val mapObj = JSONObject()
            synchronized(songbookByPath) { songbookByPath.forEach { (k, v) -> mapObj.put(k, v) } }
            val tracksArr = JSONArray()
            tracksById.values.forEach { t ->
                tracksArr.put(t.toJson().put("absolutePath", t.absolutePath))
            }
            val root = JSONObject()
                .put("nextSongbook", nextSongbook)
                .put("songbookByPath", mapObj)
                .put("tracks", tracksArr)
            val tmp = File(indexFile.parentFile, "${indexFile.name}.tmp")
            tmp.writeText(root.toString(), Charsets.UTF_8)
            tmp.renameTo(indexFile)
        }
    }
}
