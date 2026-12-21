import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import {
  SUPPORTED_MEDIA_EXTS,
  SUPPORTED_VIDEO_EXTS,
  type LocalTrack,
} from '@himig-karaoke/shared';
import { isPathInside } from './mime.js';

interface PersistedLibrary {
  version: 1;
  nextSongbookNumber: number;
  songbookByPath: Record<string, string>;
  tracks: LocalTrack[];
}

export interface IndexedLocalTrack extends LocalTrack {
  absolutePath: string;
}

const VIDEO_EXT_SET = new Set<string>(SUPPORTED_VIDEO_EXTS);
const MEDIA_EXT_SET = new Set<string>(SUPPORTED_MEDIA_EXTS);

function parseTitleAndArtist(filename: string): { title: string; artist: string } {
  const stem = filename.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const sepIdx = stem.indexOf(' - ');
  if (sepIdx > 0) {
    return {
      artist: stem.slice(0, sepIdx).trim() || 'Local Artist',
      title: stem.slice(sepIdx + 3).trim() || stem,
    };
  }
  return { artist: 'Local Library', title: stem || filename };
}

function stableTrackId(relPath: string): string {
  const digest = createHash('sha1').update(relPath).digest('hex').slice(0, 12);
  return `loc_${digest}`;
}

function formatSongbook(num: number): string {
  return String(num).padStart(5, '0');
}

export class LocalLibrary {
  private readonly mediaDir: string;
  private readonly indexPath: string;
  private readonly tracksById = new Map<string, IndexedLocalTrack>();
  private songbookByPath: Record<string, string> = {};
  private nextSongbookNumber = 10001;
  private scanning = false;

  constructor(mediaDir: string, dataDir: string) {
    this.mediaDir = resolve(mediaDir);
    this.indexPath = join(resolve(dataDir), 'library-index.json');
    this.loadIndex();
  }

  get isScanning(): boolean {
    return this.scanning;
  }

  get count(): number {
    return this.tracksById.size;
  }

  scan(): LocalTrack[] {
    if (this.scanning) return this.list().tracks;
    this.scanning = true;
    try {
      mkdirSync(this.mediaDir, { recursive: true });
      const found = new Map<string, IndexedLocalTrack>();
      this.walkDir(this.mediaDir, found);
      this.tracksById.clear();
      for (const [id, track] of found) {
        this.tracksById.set(id, track);
      }
      this.saveIndex();
      return this.list().tracks;
    } catch {
      return this.list().tracks;
    } finally {
      this.scanning = false;
    }
  }

  list(query?: string, limit = 100, offset = 0): { tracks: LocalTrack[]; total: number } {
    const q = query?.trim().toLowerCase() ?? '';
    const all = Array.from(this.tracksById.values())
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.folder.toLowerCase().includes(q) ||
          (t.songbookNumber?.includes(q) ?? false)
        );
      })
      .sort((a, b) => a.title.localeCompare(b.title));

    const safeOffset = Math.max(0, offset);
    const safeLimit = Math.min(200, Math.max(1, limit));
    const slice = all.slice(safeOffset, safeOffset + safeLimit).map(({ absolutePath: _, ...pub }) => pub);
    return { tracks: slice, total: all.length };
  }

  getTrackById(id: string): IndexedLocalTrack | null {
    const track = this.tracksById.get(id);
    if (!track) return null;
    if (!isPathInside(this.mediaDir, track.absolutePath)) return null;
    return track;
  }

  private walkDir(dir: string, out: Map<string, IndexedLocalTrack>): void {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = join(dir, entry.name);
      if (!isPathInside(this.mediaDir, fullPath)) continue;

      if (entry.isDirectory()) {
        this.walkDir(fullPath, out);
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = extname(entry.name).toLowerCase();
      if (!MEDIA_EXT_SET.has(ext)) continue;

      let sizeBytes = 0;
      try {
        sizeBytes = statSync(fullPath).size;
      } catch {
        continue;
      }

      const relPath = relative(this.mediaDir, fullPath).replace(/\\/g, '/');
      const id = stableTrackId(relPath);
      const { title, artist } = parseTitleAndArtist(basename(fullPath));
      const folder = relative(this.mediaDir, dir).replace(/\\/g, '/') || '/';

      let songbookNumber = this.songbookByPath[relPath];
      if (!songbookNumber) {
        songbookNumber = formatSongbook(this.nextSongbookNumber++);
        this.songbookByPath[relPath] = songbookNumber;
      }

      out.set(id, {
        id,
        source: 'local',
        title,
        artist,
        folder,
        ext,
        sizeBytes,
        durationSec: null,
        isVideo: VIDEO_EXT_SET.has(ext),
        songbookNumber,
        absolutePath: fullPath,
      });
    }
  }

  private loadIndex(): void {
    if (!existsSync(this.indexPath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.indexPath, 'utf8')) as PersistedLibrary;
      this.nextSongbookNumber = Math.max(10001, parsed.nextSongbookNumber || 10001);
      this.songbookByPath = parsed.songbookByPath ?? {};
      for (const track of parsed.tracks ?? []) {
        const entry = Object.entries(this.songbookByPath).find(([, code]) => code === track.songbookNumber);
        if (!entry) continue;
        const abs = resolve(this.mediaDir, entry[0]);
        if (!isPathInside(this.mediaDir, abs) || !existsSync(abs)) continue;
        this.tracksById.set(track.id, { ...track, absolutePath: abs });
      }
    } catch {
      // Ignore corrupt index and allow clean rescan
    }
  }

  private saveIndex(): void {
    try {
      mkdirSync(resolve(this.indexPath, '..'), { recursive: true });
      const payload: PersistedLibrary = {
        version: 1,
        nextSongbookNumber: this.nextSongbookNumber,
        songbookByPath: this.songbookByPath,
        tracks: Array.from(this.tracksById.values()).map(({ absolutePath: _, ...pub }) => pub),
      };
      const tmp = `${this.indexPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      renameSync(tmp, this.indexPath);
    } catch {
      // Non-fatal persistence error
    }
  }
}
