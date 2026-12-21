package com.kurixutian.himigkaraoke.ui

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.kurixutian.himigkaraoke.R
import com.kurixutian.himigkaraoke.network.DiscoveredHost
import com.kurixutian.himigkaraoke.network.NsdDiscovery
import com.kurixutian.himigkaraoke.service.KtvHostService
import com.kurixutian.himigkaraoke.update.UpdateChecker
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private var nsd: NsdDiscovery? = null
    private var discovered: List<DiscoveredHost> = emptyList()
    private lateinit var txtStatus: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        txtStatus = findViewById(R.id.txt_status)

        requestRuntimePermissionsIfNeeded()

        findViewById<Button>(R.id.btn_host_tv).setOnClickListener {
            KtvHostService.start(this)
            startActivity(Intent(this, HostTvActivity::class.java))
        }

        findViewById<Button>(R.id.btn_join_remote).setOnClickListener {
            showJoinDialog()
        }

        findViewById<Button>(R.id.btn_check_update).setOnClickListener {
            checkUpdates()
        }

        nsd = NsdDiscovery(this) { list ->
            discovered = list
            runOnUiThread {
                if (list.isNotEmpty()) {
                    txtStatus.text = "Found ${list.size} Himig Karaoke host(s) on Wi-Fi"
                }
            }
        }
        nsd?.start()
    }

    override fun onDestroy() {
        nsd?.stop()
        super.onDestroy()
    }

    private fun showJoinDialog() {
        val options = discovered.map { "${it.name} (${it.host}:${it.port})" } + listOf("Enter URL manually")
        AlertDialog.Builder(this)
            .setTitle("Join Himig Karaoke Host")
            .setItems(options.toTypedArray()) { _, which ->
                if (which < discovered.size) {
                    openRemote(discovered[which].url)
                } else {
                    promptManualUrl()
                }
            }
            .show()
    }

    private fun promptManualUrl() {
        val input = EditText(this).apply {
            hint = "http://192.168.1.10:8555/remote"
        }
        AlertDialog.Builder(this)
            .setTitle("Enter Host URL")
            .setView(input)
            .setPositiveButton("Open") { _, _ ->
                val raw = input.text.toString().trim()
                if (raw.isNotEmpty()) {
                    val url = if (raw.startsWith("http")) raw else "http://$raw/remote"
                    openRemote(url)
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun openRemote(url: String) {
        startActivity(Intent(this, RemoteBrowserActivity::class.java).putExtra("url", url))
    }

    private fun checkUpdates() {
        txtStatus.text = "Checking GitHub Releases..."
        thread {
            val info = UpdateChecker.checkLatestRelease()
            runOnUiThread {
                if (info == null) {
                    txtStatus.text = "Could not check updates (offline or no release published yet)."
                } else if (info.hasUpdate) {
                    AlertDialog.Builder(this)
                        .setTitle("Update available: v${info.latestTag}")
                        .setMessage(info.notes.ifBlank { "Open GitHub Releases to download the latest APK." })
                        .setPositiveButton("Open") { _, _ ->
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(info.releaseUrl)))
                        }
                        .setNegativeButton("Later", null)
                        .show()
                } else {
                    txtStatus.text = "You are on the latest version (v${info.latestTag})."
                }
            }
        }
    }

    private fun requestRuntimePermissionsIfNeeded() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= 33) {
            needed.add(Manifest.permission.READ_MEDIA_VIDEO)
            needed.add(Manifest.permission.READ_MEDIA_AUDIO)
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            needed.add(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), 101)
        }
    }
}
