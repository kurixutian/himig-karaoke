package com.kurixutian.himigkaraoke

import com.kurixutian.himigkaraoke.network.LanProtocol
import com.kurixutian.himigkaraoke.server.PairResult
import com.kurixutian.himigkaraoke.server.PairingManager
import com.kurixutian.himigkaraoke.server.PlaybackState
import com.kurixutian.himigkaraoke.server.RoomStateListener
import com.kurixutian.himigkaraoke.server.RoomStateManager
import com.kurixutian.himigkaraoke.update.UpdateChecker
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetAddress

class KaraokeCoreTest {

    @Test
    fun interfacePriorityOrdersEthBeforeWlanBeforeAp() {
        assertTrue(LanProtocol.classifyInterface("eth0").second < LanProtocol.classifyInterface("wlan0").second)
        assertTrue(LanProtocol.classifyInterface("wlan0").second < LanProtocol.classifyInterface("ap0").second)
        assertTrue(LanProtocol.classifyInterface("ap0").second < LanProtocol.classifyInterface("tun0").second)
    }

    @Test
    fun clientAddressFilterAllowsLanAndRejectsPublic() {
        assertTrue(LanProtocol.isAllowedClientAddress(InetAddress.getByName("127.0.0.1")))
        assertTrue(LanProtocol.isAllowedClientAddress(InetAddress.getByName("192.168.1.44")))
        assertTrue(LanProtocol.isAllowedClientAddress(InetAddress.getByName("10.0.0.5")))
        assertFalse(LanProtocol.isAllowedClientAddress(InetAddress.getByName("8.8.8.8")))
    }

    @Test
    fun byteRangeParserHandlesValidAndInvalidRanges() {
        val full = LanProtocol.parseByteRange("bytes=4-9", 16L)
        assertNotNull(full)
        assertEquals(4L, full!!.start)
        assertEquals(9L, full.endInclusive)
        assertEquals(6L, full.length)

        val suffix = LanProtocol.parseByteRange("bytes=-4", 16L)
        assertEquals(12L, suffix!!.start)
        assertEquals(15L, suffix.endInclusive)

        assertNull(LanProtocol.parseByteRange("bytes=20-25", 16L))
        assertNull(LanProtocol.parseByteRange(null, 16L))
    }

    @Test
    fun semitonesToPitchRatioClampsAndComputesOctaveHalf() {
        assertEquals(1.0f, LanProtocol.semitonesToPitchRatio(0), 0.0001f)
        assertEquals(1.4142f, LanProtocol.semitonesToPitchRatio(12), 0.001f) // clamped to +6
        assertEquals(0.7071f, LanProtocol.semitonesToPitchRatio(-12), 0.001f) // clamped to -6
    }

    @Test
    fun pairingSupportsPerDeviceTokensRateLimitAndTargetedKick() {
        val pm = PairingManager(adminPin = "2468", roomCode = "K7M2P", pairingToken = "secret-xyz")
        val r1 = pm.pair("k7m2p", null, "Ana", "192.168.1.10") as PairResult.Ok
        val r2 = pm.pair(null, "secret-xyz", "Ben", "192.168.1.11") as PairResult.Ok

        assertNotEquals(r1.session.token, r2.session.token)
        assertFalse(pm.unlockAdmin(r1.session.token, "0000"))
        assertTrue(pm.unlockAdmin(r1.session.token, "2468"))

        pm.kickClient(r2.session.clientId, banIp = true)
        assertNull(pm.verifySession(r2.session.token, "192.168.1.11"))
        assertNotNull(pm.verifySession(r1.session.token, "192.168.1.10"))

        val bannedRetry = pm.pair("K7M2P", null, "Ben", "192.168.1.11") as PairResult.Fail
        assertEquals("banned", bannedRetry.reason)

        var rateLimited = false
        for (i in 0 until 20) {
            val res = pm.pair("WRONG", null, "Bot", "192.168.1.99")
            if (res is PairResult.Fail && res.reason == "rate_limited") {
                rateLimited = true
                break
            }
        }
        assertTrue(rateLimited)
    }

    @Test
    fun roomStateHandoverAndAutoSkipWorkProperly() {
        val notices = mutableListOf<String>()
        val room = RoomStateManager(
            roomCode = "K7M2P",
            hostUrlProvider = { "http://192.168.1.5:8555" },
            qrUrlProvider = { "http://192.168.1.5:8555/remote?code=K7M2P&t=abc" },
            capabilitiesProvider = { JSONObject().put("pitchShift", true) },
            connectedClientsProvider = { 2 },
            listener = object : RoomStateListener {
                override fun onRoomStateChanged(roomJson: String) = Unit
                override fun onPlaybackTick(tickJson: String) = Unit
                override fun onNotice(noticeJson: String) { notices.add(noticeJson) }
                override fun onReaction(reactionJson: String) = Unit
                override fun onPlaybackCommandFromState(playback: PlaybackState) = Unit
            }
        )

        room.addItem("local", "loc_1", "Song 1", "Artist", "Ana", "c1", 180, true, null, false, "10001")
        room.addItem("local", "loc_2", "Song 2", "Artist", "Ben", "c2", 180, true, null, false, "10002")
        assertFalse(room.playback.isPlaying) // paused with zero active player

        assertTrue(room.claimPlayer("tv1", "tv", "TV98", false))
        assertTrue(room.playback.isPlaying)
        assertFalse(room.claimPlayer("phone1", "player", "Phone", false))
        assertTrue(room.claimPlayer("phone1", "player", "Phone", true))

        room.reportFailure("loc_1_wrong", "ignore mismatch")
        assertEquals(0, notices.size)
        room.reportFailure(null, "decode failed")
        assertEquals(1, notices.size)
        assertEquals("loc_2", room.playback.currentItem?.trackId)
    }

    @Test
    fun updateCheckerComparesSemverProperly() {
        assertTrue(UpdateChecker.isNewer("0.2.0", "0.1.9"))
        assertTrue(UpdateChecker.isNewer("1.0.0", "0.9.9"))
        assertFalse(UpdateChecker.isNewer("0.1.0", "0.1.0"))
        assertFalse(UpdateChecker.isNewer("0.0.9", "0.1.0"))
    }

    @Test
    fun interleaveFairRotationPreservesPerSingerOrder() {
        val input = listOf(
            "A" to "a1",
            "A" to "a2",
            "A" to "a3",
            "B" to "b1",
            "C" to "c1",
            "C" to "c2"
        )
        val out = RoomStateManager.interleaveFairRotation(input) { it.first }.map { it.second }
        assertEquals(listOf("a1", "b1", "c1", "a2", "c2", "a3"), out)
    }

    @Test
    fun reactionCooldownBlocksSpamPerClientWhileAllowingOthers() {
        val emitted = mutableListOf<String>()
        val room = RoomStateManager(
            roomCode = "K7M2P",
            hostUrlProvider = { "http://192.168.1.5:8555" },
            qrUrlProvider = { "http://192.168.1.5:8555/remote?code=K7M2P&t=abc" },
            capabilitiesProvider = { JSONObject() },
            connectedClientsProvider = { 2 },
            listener = object : RoomStateListener {
                override fun onRoomStateChanged(roomJson: String) = Unit
                override fun onPlaybackTick(tickJson: String) = Unit
                override fun onNotice(noticeJson: String) = Unit
                override fun onReaction(reactionJson: String) { emitted.add(reactionJson) }
                override fun onPlaybackCommandFromState(playback: PlaybackState) = Unit
            }
        )

        assertNotNull(room.emitReaction("clap", "Ana", "c1", nowMs = 1000L))
        assertNull(room.emitReaction("fire", "Ana", "c1", nowMs = 1800L))
        assertNotNull(room.emitReaction("heart", "Ben", "c2", nowMs = 1800L))
        assertNotNull(room.emitReaction("encore", "Ana", "c1", nowMs = 2500L))
        assertEquals(3, emitted.size)
    }

    @Test
    fun unsatisfiableByteRangesReturnNullFor416Response() {
        assertNull(LanProtocol.parseByteRange("bytes=100-200", 50L))
        assertNull(LanProtocol.parseByteRange("bytes=50-50", 50L))
        assertNull(LanProtocol.parseByteRange("bytes=10-5", 50L))
        assertNull(LanProtocol.parseByteRange("bytes=-0", 50L))
        assertNull(LanProtocol.parseByteRange("items=0-5", 50L))
    }
}
