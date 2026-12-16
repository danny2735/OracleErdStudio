import { ErdDocument, UserRole } from '../model/types';

export interface GoogleUserProfile {
  name: string;
  email: string;
  picture?: string;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
  revisionId: string;
  lastModifiedBy: string;
  canEdit: boolean;
  webViewLink?: string;
}

export interface DriveFileSummary extends DriveFileMeta {}

export interface DriveFileLoaded {
  meta: DriveFileMeta;
  role: UserRole;
  document: ErdDocument;
}

export class DriveConflictError extends Error {
  public readonly remoteMeta: DriveFileMeta;

  constructor(remoteMeta: DriveFileMeta) {
    super(
      `${remoteMeta.lastModifiedBy || '다른 사용자'}님이 파일을 먼저 수정했습니다. 충돌을 해결해 주세요.`
    );
    this.name = 'DriveConflictError';
    this.remoteMeta = remoteMeta;
  }
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (resp: { access_token?: string; error?: string; expires_in?: number }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string; hint?: string }) => void };
        };
      };
    };
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

// Use `version` + `modifiedTime` consistently across POST, PATCH, and GET
// (headRevisionId is often omitted on multipart POST / media PATCH responses)
const FILE_META_FIELDS =
  'id,name,modifiedTime,version,lastModifyingUser(displayName,emailAddress),capabilities(canEdit),webViewLink';

const STORAGE_CLIENT_ID_KEY = 'ora_erd_google_client_id';
const SESSION_AUTH_KEY = 'ora_erd_google_session_v1';
const LAST_EMAIL_KEY = 'ora_erd_google_last_email_v1';

export interface CachedGoogleSession {
  accessToken: string;
  profile: GoogleUserProfile;
  expiresAt: number;
}

export function getLastGoogleEmail(): string {
  if (typeof localStorage === 'undefined') return '';
  return (localStorage.getItem(LAST_EMAIL_KEY) || '').trim();
}

export function getCachedGoogleSession(): CachedGoogleSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedGoogleSession;
    if (!parsed.accessToken || !parsed.expiresAt || Date.now() >= parsed.expiresAt) {
      localStorage.removeItem(SESSION_AUTH_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedGoogleSession(session: CachedGoogleSession | null, clearHint = false) {
  if (typeof localStorage === 'undefined') return;
  try {
    if (!session) {
      localStorage.removeItem(SESSION_AUTH_KEY);
      if (clearHint) localStorage.removeItem(LAST_EMAIL_KEY);
    } else {
      localStorage.setItem(SESSION_AUTH_KEY, JSON.stringify(session));
      if (session.profile?.email) {
        localStorage.setItem(LAST_EMAIL_KEY, session.profile.email);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getBuiltInGoogleClientId(): string {
  return ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '').trim();
}

export function getSavedGoogleClientId(): string {
  const builtIn = getBuiltInGoogleClientId();
  if (builtIn) return builtIn;
  if (typeof localStorage === 'undefined') return '';
  return (localStorage.getItem(STORAGE_CLIENT_ID_KEY) || '').trim();
}

export function setSavedGoogleClientId(clientId: string) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_CLIENT_ID_KEY, clientId.trim());
}

export interface DriveLaunchState {
  action: 'open' | 'create' | null;
  fileId: string | null;
  folderId: string | null;
  userId?: string;
}

/**
 * Parses URL query parameters from either:
 * - Direct app share links: ?fileId=<ID>
 * - Google Drive UI Integration "Open With": ?state={"ids":["<ID>"],"action":"open"}
 * - Google Drive UI Integration "New -> More": ?state={"folderId":"<FOLDER_ID>","action":"create"}
 */
export function parseDriveLaunchParams(search: string): DriveLaunchState {
  const params = new URLSearchParams(search);
  const directFileId = params.get('fileId');
  const rawState = params.get('state');

  if (rawState) {
    try {
      const parsed = JSON.parse(rawState) as {
        action?: string;
        ids?: string[];
        exportIds?: string[];
        folderId?: string;
        userId?: string;
      };
      if (parsed.action === 'create') {
        return {
          action: 'create',
          fileId: null,
          folderId: parsed.folderId || null,
          userId: parsed.userId,
        };
      }
      const id = parsed.ids?.[0] || parsed.exportIds?.[0] || directFileId || null;
      if (id) {
        return {
          action: 'open',
          fileId: id,
          folderId: null,
          userId: parsed.userId,
        };
      }
    } catch {
      // ignore malformed state JSON
    }
  }

  if (directFileId) {
    return {
      action: 'open',
      fileId: directFileId,
      folderId: null,
    };
  }

  return { action: null, fileId: null, folderId: null };
}

/**
 * Extracts a Google Drive File ID from either a full Google Drive share URL,
 * an app share URL (?fileId=...), or a raw file ID string.
 */
export function extractDriveFileId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const dMatch = trimmed.match(/\/(?:file\/)?d\/([A-Za-z0-9_-]{10,})/);
  if (dMatch) return dMatch[1];

  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const qId = url.searchParams.get('fileId') || url.searchParams.get('id');
      if (qId && /^[A-Za-z0-9_-]{10,}$/.test(qId)) return qId;
      return null;
    }
  } catch {
    return null;
  }

  if (/^[A-Za-z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function parseMeta(raw: any): DriveFileMeta {
  // Prefer `version` (always consistent across POST/PATCH/GET); fall back to modifiedTime or headRevisionId
  const revisionId = String(raw.version || raw.modifiedTime || raw.headRevisionId || '');
  const lastModifiedBy =
    raw.lastModifyingUser?.displayName || raw.lastModifyingUser?.emailAddress || '';
  return {
    id: String(raw.id),
    name: String(raw.name || 'untitled.erd.json'),
    modifiedTime: raw.modifiedTime,
    revisionId,
    lastModifiedBy,
    canEdit: Boolean(raw.capabilities?.canEdit),
    webViewLink: raw.webViewLink,
  };
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Google Identity Services 스크립트를 불러오지 못했습니다.'));
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleUserProfile> {
  const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (userResp.ok) {
    const data = await userResp.json();
    return {
      name: data.name || data.email || 'Google 사용자',
      email: data.email || '',
      picture: data.picture,
    };
  }
  return { name: 'Google 사용자', email: '' };
}

export async function signInWithGoogle(clientId: string): Promise<{
  accessToken: string;
  profile: GoogleUserProfile;
  expiresAt: number;
}> {
  if (!clientId.trim()) {
    throw new Error(
      'Google OAuth Client ID가 설정되지 않았습니다. 하단 [OAuth Client ID 설정]에 입력해 주세요.'
    );
  }
  await loadGoogleIdentityScript();
  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google OAuth 라이브러리를 초기화할 수 없습니다.');
  }

  const hint = getLastGoogleEmail() || undefined;
  const tokenResp = await new Promise<{ accessToken: string; expiresIn: number }>(
    (resolve, reject) => {
      const tokenClient = window.google!.accounts!.oauth2!.initTokenClient({
        client_id: clientId.trim(),
        scope: DRIVE_SCOPES,
        hint,
        callback: (resp) => {
          if (resp.error || !resp.access_token) {
            reject(new Error(resp.error || 'Google 로그인에 실패했습니다.'));
            return;
          }
          resolve({
            accessToken: resp.access_token,
            expiresIn: Number(resp.expires_in || 3500),
          });
        },
        error_callback: (err) => {
          reject(new Error(err?.message || 'Google 로그인 창이 닫혔습니다.'));
        },
      });
      tokenClient.requestAccessToken({ prompt: '', hint });
    }
  );

  const profile = await fetchGoogleUserProfile(tokenResp.accessToken);

  // Leave 2-minute safety margin before token expiry
  const expiresAt = Date.now() + Math.max(60, tokenResp.expiresIn - 120) * 1000;
  setCachedGoogleSession({ accessToken: tokenResp.accessToken, profile, expiresAt });

  return { accessToken: tokenResp.accessToken, profile, expiresAt };
}

/**
 * Attempts a silent, zero-click token refresh using `prompt: 'none'` and the last signed-in email hint.
 * Returns null gracefully if silent auth is unavailable or blocked by the browser.
 */
export async function trySilentSignInWithGoogle(
  clientId: string,
  loginHint?: string
): Promise<CachedGoogleSession | null> {
  if (!clientId.trim() || typeof window === 'undefined') return null;
  const hint = (loginHint || getLastGoogleEmail()).trim();
  if (!hint) return null;

  try {
    await loadGoogleIdentityScript();
    if (!window.google?.accounts?.oauth2) return null;

    const tokenResp = await new Promise<{ accessToken: string; expiresIn: number } | null>(
      (resolve) => {
        let settled = false;
        const done = (val: { accessToken: string; expiresIn: number } | null) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(val);
        };
        const timer = window.setTimeout(() => done(null), 4000);

        const tokenClient = window.google!.accounts!.oauth2!.initTokenClient({
          client_id: clientId.trim(),
          scope: DRIVE_SCOPES,
          hint,
          callback: (resp) => {
            if (resp.error || !resp.access_token) {
              done(null);
              return;
            }
            done({
              accessToken: resp.access_token,
              expiresIn: Number(resp.expires_in || 3500),
            });
          },
          error_callback: () => done(null),
        });
        tokenClient.requestAccessToken({ prompt: 'none', hint });
      }
    );

    if (!tokenResp) return null;
    const profile = await fetchGoogleUserProfile(tokenResp.accessToken);
    const expiresAt = Date.now() + Math.max(60, tokenResp.expiresIn - 120) * 1000;
    const session: CachedGoogleSession = {
      accessToken: tokenResp.accessToken,
      profile,
      expiresAt,
    };
    setCachedGoogleSession(session);
    return session;
  } catch {
    return null;
  }
}

export async function listDriveErdFiles(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(
    "trashed = false and (name contains '.erd.json' or mimeType = 'application/vnd.oracle-erd+json')"
  );
  const fields = encodeURIComponent(`files(${FILE_META_FIELDS})`);
  const resp = await fetch(
    `${DRIVE_API}/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=${fields}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }
  );
  if (!resp.ok) {
    if (resp.status === 401) {
      setCachedGoogleSession(null);
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
    }
    throw new Error(`Google Drive 파일 목록 조회 실패 (${resp.status})`);
  }
  const data = await resp.json();
  return (data.files || []).map(parseMeta);
}

export async function checkDriveFileMeta(
  accessToken: string,
  fileId: string
): Promise<DriveFileMeta> {
  const fields = encodeURIComponent(FILE_META_FIELDS);
  const resp = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=${fields}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }
  );
  if (!resp.ok) {
    if (resp.status === 401) {
      setCachedGoogleSession(null);
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
    }
    if (resp.status === 403 || resp.status === 404) {
      throw new Error('이 Google Drive 파일에 접근 권한이 없거나 파일이 존재하지 않습니다.');
    }
    throw new Error(`파일 메타데이터 조회 실패 (${resp.status})`);
  }
  const raw = await resp.json();
  return parseMeta(raw);
}

export async function loadDriveErdFile(
  accessToken: string,
  fileId: string
): Promise<DriveFileLoaded> {
  const meta = await checkDriveFileMeta(accessToken, fileId);
  const contentResp = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }
  );
  if (!contentResp.ok) {
    if (contentResp.status === 401) {
      setCachedGoogleSession(null);
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
    }
    throw new Error(`파일 내용 다운로드 실패 (${contentResp.status})`);
  }
  const parsed = (await contentResp.json()) as ErdDocument;
  if (!parsed || !Array.isArray(parsed.tables)) {
    throw new Error('올바른 Oracle ERD Studio 파일(.erd.json) 형식이 아닙니다.');
  }

  return {
    meta,
    role: meta.canEdit ? 'editor' : 'viewer',
    document: parsed,
  };
}

export function toDriveFileName(rawName: string): string {
  const cleaned = rawName.trim().replace(/[\\/]+/g, '_') || 'oracle_model';
  return /\.erd\.json$/i.test(cleaned) ? cleaned : `${cleaned}.erd.json`;
}

export async function createDriveErdFile(
  accessToken: string,
  doc: ErdDocument,
  fileName?: string,
  folderId?: string | null
): Promise<DriveFileMeta> {
  const safeName = toDriveFileName(fileName || doc.name || 'oracle_model');

  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: safeName,
    mimeType: 'application/json',
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const boundary = 'ora_erd_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2)}\r\n` +
    `--${boundary}--`;

  const fields = encodeURIComponent(FILE_META_FIELDS);
  const resp = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=${fields}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!resp.ok) {
    if (resp.status === 401) {
      setCachedGoogleSession(null);
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
    }
    throw new Error(`Google Drive 파일 생성 실패 (${resp.status})`);
  }
  const raw = await resp.json();
  const created = parseMeta({ ...raw, capabilities: raw.capabilities ?? { canEdit: true } });

  // Fetch canonical GET metadata immediately so our baseline revisionId matches future checks
  try {
    return await checkDriveFileMeta(accessToken, created.id);
  } catch {
    return created;
  }
}

export async function saveDriveErdFile(
  accessToken: string,
  fileId: string,
  doc: ErdDocument,
  options: { expectedRevisionId?: string | null; force?: boolean; syncFileName?: boolean } = {}
): Promise<DriveFileMeta> {
  // Optimistic concurrency check: verify remote version hasn't advanced before overwriting
  if (options.expectedRevisionId && !options.force) {
    const remoteMeta = await checkDriveFileMeta(accessToken, fileId);
    if (!remoteMeta.canEdit) {
      throw new Error('수정 권한이 해제된 파일입니다 (열람 전용).');
    }
    if (remoteMeta.revisionId && remoteMeta.revisionId !== options.expectedRevisionId) {
      throw new DriveConflictError(remoteMeta);
    }
  }

  const fields = encodeURIComponent(FILE_META_FIELDS);
  const payloadJson = JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2);
  const shouldSyncName = options.syncFileName !== false && Boolean(doc.name?.trim());

  let resp: Response;
  if (shouldSyncName) {
    const metadata = {
      name: toDriveFileName(doc.name),
      mimeType: 'application/json',
    };
    const boundary = 'ora_erd_patch_' + Date.now();
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${payloadJson}\r\n` +
      `--${boundary}--`;

    resp = await fetch(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=multipart&supportsAllDrives=true&fields=${fields}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
  } else {
    resp = await fetch(
      `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true&fields=${fields}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: payloadJson,
      }
    );
  }
  if (!resp.ok) {
    if (resp.status === 403) {
      throw new Error('수정 권한이 없는 파일입니다 (열람 전용).');
    }
    if (resp.status === 401) {
      setCachedGoogleSession(null);
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
    }
    throw new Error(`Google Drive 저장 실패 (${resp.status})`);
  }
  const raw = await resp.json();
  const saved = parseMeta(raw);

  // Ensure revisionId matches canonical GET metadata if PATCH omitted version
  if (!raw.version) {
    try {
      return await checkDriveFileMeta(accessToken, fileId);
    } catch {
      return saved;
    }
  }
  return saved;
}
