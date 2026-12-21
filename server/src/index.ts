import { createKaraokeApp } from './app.js';
import { loadConfig } from './config.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await createKaraokeApp(config);
  const started = await app.start();
  const caps = app.ctx.buildServerInfo().capabilities;

  console.log('');
  console.log(`  🎤 ${config.appName} is running (no Docker needed)`);
  console.log(`  ───────────────────────────────────────────────`);
  console.log(`  TV Player  : ${started.hostUrl}/tv`);
  console.log(`  Phone Ctrl : ${started.hostUrl}/remote`);
  console.log(`  Touch Play : ${started.hostUrl}/player`);
  console.log(`  Room Code  : ${started.roomCode}`);
  console.log(`  Local Dir  : ${config.mediaDir} (${caps.localTrackCount} tracks)`);
  console.log(`  yt-dlp     : ${caps.youtube ? 'available' : 'missing (local library mode)'}`);
  console.log(`  ffmpeg     : ${caps.ffmpeg ? (caps.pitchShift ? 'available + librubberband pitch shift' : 'available (no librubberband)') : 'missing'}`);
  console.log(`  Admin PIN  : ${config.adminPin ? 'enabled' : 'unset (host-only admin)'}`);
  console.log('');

  const shutdown = async () => {
    console.log('\n  Shutting down Himig Karaoke...');
    await app.stop();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

void main().catch((err) => {
  console.error('[HimigKaraoke] Failed to start:', err);
  process.exit(1);
});
