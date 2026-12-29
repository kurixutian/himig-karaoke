import { useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { computeUserInsights, exportUserInsights, mergeUserInsightsImport, saveUserProfile, type UserProfileData, type UserSongStat } from '../lib/userProfile';
import { FavoritesCachedSection } from './FavoritesCachedSection';
import { IconDown, IconPlus } from './Icons';
import { ConfirmDialog } from './shared/ConfirmDialog';
import { getSongBadges } from '../lib/karaokeRanking';
import type { StandaloneTrack } from '../lib/webKaraoke';

interface UserInsightsPanelProps {
  profile: UserProfileData;
  activeTracks?: StandaloneTrack[];
  playedTracks?: Array<{ videoId?: string; title: string }>;
  onPreview: (track: YouTubeResult) => void;
  onReserve: (track: YouTubeResult) => void;
  onReserveCached?: (stat: UserSongStat) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onTogglePin?: (track: { videoId: string; title: string; channel: string; thumbnailUrl?: string; durationSec?: number | null; source?: 'youtube' | 'local' }) => void;
  onProfileUpdated?: (next: UserProfileData) => void;
  onQuickSearch: (term: string) => void;
  onClear: () => void;
}

export function UserInsightsPanel({
  profile,
  activeTracks = [],
  playedTracks = [],
  onPreview,
  onReserve,
  onReserveCached,
  onToggleFavorite,
  onTogglePin,
  onProfileUpdated,
  onQuickSearch,
  onClear,
}: UserInsightsPanelProps) {
  const insights = computeUserInsights(profile);
  const [confirmClear, setConfirmClear] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const exportBackup = () => {
    const blob = new Blob([exportUserInsights(profile)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = 'himig-insights.json'; link.click(); URL.revokeObjectURL(url);
  };
  const importBackup = async (file: File | undefined, mode: 'merge' | 'replace') => {
    if (!file) return;
    try {
      const next = mergeUserInsightsImport(JSON.parse(await file.text()), profile, mode);
      if (!next) throw new Error('Unsupported or invalid backup file.');
      saveUserProfile(next); onProfileUpdated?.(next);
      setImportMessage(mode === 'replace' ? 'Insights replaced from backup.' : 'Insights merged successfully.');
    } catch (error) { setImportMessage(error instanceof Error ? error.message : 'Could not import backup.'); }
  };

  return (
    <div className="search-panel">
      <div className="insights-summary-strip" aria-label="Singing summary">
        <div className="insights-metric">
          <div className="insights-val">{insights.totalPlays}</div>
          <div className="insights-label">Songs sung</div>
        </div>
        <div className="insights-metric">
          <div className="insights-val">{insights.estimatedMinutes}m</div>
          <div className="insights-label">Sing time</div>
        </div>
        <div className="insights-metric">
          <div className="insights-val">{insights.uniqueTracks}</div>
          <div className="insights-label">Tracks</div>
        </div>
        <div className="insights-metric">
          <div className="insights-val">{insights.onRepeatCount}</div>
          <div className="insights-label">On Repeat</div>
        </div>
      </div>

      <FavoritesCachedSection
        profile={profile}
        activeTracks={activeTracks}
        playedTracks={playedTracks}
        onPreview={onPreview}
        onReserve={onReserve}
        onReserveCached={onReserveCached}
        onToggleFavorite={onToggleFavorite}
        onTogglePin={onTogglePin}
        onProfileUpdated={onProfileUpdated}
      />

      {insights.onRepeat.length > 0 && (
        <div className="section-block">
          <div className="feed-section-head">
            <h3>Your On Repeat</h3>
            <span>3+ times</span>
          </div>
          <div className="result-list">
            {insights.onRepeat.map((song) => {
              const asResult: YouTubeResult = {
                id: `yt_${song.videoId}`,
                videoId: song.videoId,
                source: 'youtube',
                title: song.title,
                channel: song.channel,
                durationSec: song.durationSec,
                thumbnailUrl: song.thumbnailUrl,
              };
              const badges = getSongBadges(asResult, activeTracks, playedTracks);
              return (
                <div className="song-row" key={song.videoId}>
                  <button type="button" className="song-hit" onClick={() => onPreview(asResult)}>
                    <div className="song-thumb" style={{ width: 82, height: 46 }}>
                      <img src={song.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                      <span className="song-dur">{song.validPlayCount}×</span>
                    </div>
                    <div className="track-meta">
                      <div className="track-title">{song.title}</div>
                      <div className="track-sub">{song.channel}</div>
                      {badges.map((badge) => <span className="pill-badge" key={badge}>{badge}</span>)}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="reserve-btn"
                    aria-label={`Reserve ${song.title}`}
                    onClick={() => onReserve(asResult)}
                  >
                    <IconPlus size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {insights.topSearches.length > 0 && (
        <div className="section-block">
          <div className="feed-section-head">
            <h3>Top Searches</h3>
            <span>Only on your device</span>
          </div>
          <div className="source-chips">
            {insights.topSearches.map((s) => (
              <button key={s.query} type="button" className="chip" onClick={() => onQuickSearch(s.query)}>
                {s.query} · {s.count}×
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="section-block">
        <div className="feed-section-head">
          <h3>Recent</h3>
          <button type="button" className="ghost" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }} onClick={() => setConfirmClear(true)}>
            Clear my data
          </button>
        </div>
        {insights.recentPlays.length === 0 ? (
          <div className="hint-box">Reserve songs to build your personal Himig Insights and On Repeat shelf.</div>
        ) : (
          <div className="result-list">
            {insights.recentPlays.slice(0, 12).map((p, idx) => {
              const asResult: YouTubeResult = {
                id: `yt_${p.videoId}`,
                videoId: p.videoId,
                source: 'youtube',
                title: p.title,
                channel: p.channel,
                durationSec: null,
                thumbnailUrl: p.thumbnailUrl,
              };
              const badges = getSongBadges(asResult, activeTracks, playedTracks);
              return (
                <div className="song-row" key={`${p.videoId}-${p.playedAt}-${idx}`}>
                  <button type="button" className="song-hit" onClick={() => onPreview(asResult)}>
                    <div className="song-thumb" style={{ width: 68, height: 38 }}>
                      <img src={p.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                    </div>
                    <div className="track-meta">
                      <div className="track-title" style={{ WebkitLineClamp: 1 }}>{p.title}</div>
                      <div className="track-sub">{p.channel}</div>
                    {badges.map((badge) => <span className="pill-badge" key={badge}>{badge}</span>)}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="reserve-btn"
                    aria-label={`Reserve ${p.title}`}
                    onClick={() => onReserve(asResult)}
                  >
                    <IconPlus size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="section-block">
        <button
          type="button"
          className="insights-disclosure-toggle"
          aria-expanded={backupOpen || Boolean(importMessage)}
          onClick={() => setBackupOpen((open) => !open)}
        >
          <span className="insights-disclosure-text">
            <strong>Backup &amp; Restore</strong>
            <small>Export or import your local song history</small>
          </span>
          <IconDown size={16} className={backupOpen || Boolean(importMessage) ? 'disclosure-chevron open' : 'disclosure-chevron'} />
        </button>
        {(backupOpen || Boolean(importMessage)) && (
          <div className="insights-backup-actions">
            <button type="button" className="btn-secondary" onClick={exportBackup}>Export JSON</button>
            <label className="btn-secondary">Merge JSON<input type="file" accept="application/json,.json" hidden onChange={(event) => { void importBackup(event.currentTarget.files?.[0], 'merge'); event.currentTarget.value = ''; }} /></label>
            <label className="btn-secondary">Replace JSON<input type="file" accept="application/json,.json" hidden onChange={(event) => { void importBackup(event.currentTarget.files?.[0], 'replace'); event.currentTarget.value = ''; }} /></label>
            {importMessage && <span className="pill-badge ok" role="status">{importMessage}</span>}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear your local data?"
        message="This removes your personal history, top searches, On Repeat list, and favorites saved on this device."
        confirmLabel="Clear data"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false);
          onClear();
        }}
      />
    </div>
  );
}
