package com.kurixutian.himigkaraoke.update

import com.kurixutian.himigkaraoke.BuildConfig
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class ReleaseUpdateInfo(
    val latestTag: String,
    val releaseUrl: String,
    val notes: String,
    val hasUpdate: Boolean
)

/**
 * Opt-in GitHub Releases check for sideloaded APK / YouTube extractor updates.
 * Never auto-downloads or auto-installs anything without explicit user action.
 */
object UpdateChecker {
    fun checkLatestRelease(currentVersion: String = BuildConfig.VERSION_NAME): ReleaseUpdateInfo? {
        return runCatching {
            val url = URL(BuildConfig.GITHUB_RELEASES_API)
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6_000
                readTimeout = 6_000
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "HimigKaraoke-Android/$currentVersion")
            }
            try {
                if (conn.responseCode != 200) return null
                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                val json = JSONObject(body)
                val tag = json.optString("tag_name").removePrefix("v").trim()
                val htmlUrl = json.optString("html_url").trim()
                val notes = json.optString("body").take(500)
                if (tag.isEmpty() || htmlUrl.isEmpty()) return null
                ReleaseUpdateInfo(
                    latestTag = tag,
                    releaseUrl = htmlUrl,
                    notes = notes,
                    hasUpdate = isNewer(tag, currentVersion)
                )
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    internal fun isNewer(remote: String, local: String): Boolean {
        val rParts = remote.split('.').map { it.toIntOrNull() ?: 0 }
        val lParts = local.split('.').map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(rParts.size, lParts.size)
        for (i in 0 until maxLen) {
            val r = rParts.getOrElse(i) { 0 }
            val l = lParts.getOrElse(i) { 0 }
            if (r != l) return r > l
        }
        return false
    }
}
