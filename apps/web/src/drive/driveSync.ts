import { DriveFileMeta, checkDriveFileMeta } from './googleDrive';
import { UserRole } from '../model/types';

export interface DrivePollerOptions {
  accessToken: string;
  fileId: string;
  intervalMs?: number;
  getKnownRevisionId: () => string | null;
  getKnownRole: () => UserRole;
  onRemoteUpdateDetected: (meta: DriveFileMeta) => void;
  onRoleChanged: (newRole: UserRole, meta: DriveFileMeta) => void;
  onPollError?: (error: Error) => void;
}

/**
 * Serverless Google Drive change poller.
 * Periodically checks lightweight file metadata (headRevisionId & canEdit)
 * only while the browser tab is visible, automatically syncing teammates'
 * saved changes and live permission changes with zero backend servers.
 */
export class DrivePoller {
  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight = false;
  private stopped = false;
  private readonly opts: DrivePollerOptions;
  private readonly intervalMs: number;
  private readonly onVisibilityChange: () => void;

  constructor(opts: DrivePollerOptions) {
    this.opts = opts;
    this.intervalMs = opts.intervalMs ?? 5000;
    this.onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void this.pollOnce();
      }
    };
  }

  public start() {
    if (this.stopped) return;
    this.timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void this.pollOnce();
      }
    }, this.intervalMs);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  public async pollOnce() {
    if (this.stopped || this.inFlight) return;
    this.inFlight = true;
    try {
      const meta = await checkDriveFileMeta(this.opts.accessToken, this.opts.fileId);
      if (this.stopped) return;

      const remoteRole: UserRole = meta.canEdit ? 'editor' : 'viewer';
      if (remoteRole !== this.opts.getKnownRole()) {
        this.opts.onRoleChanged(remoteRole, meta);
      }

      const knownRev = this.opts.getKnownRevisionId();
      if (knownRev && meta.revisionId && meta.revisionId !== knownRev) {
        this.opts.onRemoteUpdateDetected(meta);
      }
    } catch (err) {
      if (!this.stopped) {
        this.opts.onPollError?.(err as Error);
      }
    } finally {
      this.inFlight = false;
    }
  }

  public stop() {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }
}
