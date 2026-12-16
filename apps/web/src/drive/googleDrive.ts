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
            callback: (resp: { access_token?: string; error?: string; expires_in?: number }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const FILE_META_FIELDS =
  'id,name,modifiedTime,headRevisionId,version,lastModifyingUser(displayName,emailAddress),capabilities(canEdit),webViewLink';

const STORAGE_CLIENT_ID_KEY = 'ora_erd_google_client_id';

export function getBuiltInGoogleClientId(): string {
  return ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '').trim();
}

export function getSavedGoogleClientId(): string {
  const builtIn = getBuiltInGoogleClientId();
  if (typeof localStorage === 'undefined') return builtIn;
  return (localStorage.getItem(STORAGE_CLIENT_ID_KEY) || builtIn || '').trim();
}

export function setSavedGoogleClientId(clientId: string) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(STORAGE_CLIENT_ID_KEY, clientId.trim());
}

/**
 * Extracts a Google Drive File ID from either a full Google Drive share URL,
 * an app share URL (?fileId=...), or a raw file ID string.
 */
export function extractDriveFileId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Match /file/d/<ID> or /d/<ID>
  const dMatch = trimmed.match(/\/(?:file\/)?d\/([A-Za-z0-9_-]{10,})/);
  if (dMatch) return dMatch[1];

  // Match ?fileId=<ID> or ?id=<ID>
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

  // Raw Drive file ID (alphanumeric, -, _, length >= 10)
  if (/^[A-Za-z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function parseMeta(raw: any): DriveFileMeta {
  const revisionId = String(raw.headRevisionId || raw.version || raw.modifiedTime || '');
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

export async function signInWithGoogle(clientId: string): Promise<{
  accessToken: string;
  profile: GoogleUserProfile;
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

  const accessToken = await new Promise<string>((resolve, reject) => {
    const tokenClient = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google 로그인에 실패했습니다.'));
          return;
        }
        resolve(resp.access_token);
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });

  const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  let profile: GoogleUserProfile = { name: 'Google 사용자', email: '' };
  if (userResp.ok) {
    const data = await userResp.json();
    profile = {
      name: data.name || data.email || 'Google 사용자',
      email: data.email || '',
      picture: data.picture,
    };
  }

  return { accessToken, profile };
}

export async function listDriveErdFiles(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(
    "trashed = false and (name contains '.erd.json' or mimeType = 'application/vnd.oracle-erd+json')"
  );
  const fields = encodeURIComponent(`files(${FILE_META_FIELDS})`);
  const resp = await fetch(
    `${DRIVE_API}/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=${fields}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!resp.ok) {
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
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!resp.ok) {
    if (resp.status === 401) {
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
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!contentResp.ok) {
    throw new Error(`파일 내용 다운로드 실패 (${contentResp.status})`);
  }
  const parsed = (await contentResp.json()) as ErdDocument;

  return {
    meta,
    role: meta.canEdit ? 'editor' : 'viewer',
    document: parsed,
  };
}

export async function createDriveErdFile(
  accessToken: string,
  doc: ErdDocument,
  fileName?: string
): Promise<DriveFileMeta> {
  const baseName = (fileName || doc.name || 'oracle_model').trim();
  const safeName = baseName.endsWith('.erd.json') ? baseName : `${baseName}.erd.json`;

  const metadata = {
    name: safeName,
    mimeType: 'application/json',
  };

  const boundary = 'ora_erd_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(doc, null, 2)}\r\n` +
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
    throw new Error(`Google Drive 파일 생성 실패 (${resp.status})`);
  }
  const raw = await resp.json();
  return parseMeta({ ...raw, capabilities: raw.capabilities ?? { canEdit: true } });
}

export async function saveDriveErdFile(
  accessToken: string,
  fileId: string,
  doc: ErdDocument,
  options: { expectedRevisionId?: string | null; force?: boolean } = {}
): Promise<DriveFileMeta> {
  // Optimistic concurrency check: verify remote revision hasn't advanced before overwriting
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
  const resp = await fetch(
    `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true&fields=${fields}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2),
    }
  );
  if (!resp.ok) {
    if (resp.status === 403) {
      throw new Error('수정 권한이 없는 파일입니다 (열람 전용).');
    }
    if (resp.status === 401) {
      throw new Error('Google 로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
    }
    throw new Error(`Google Drive 저장 실패 (${resp.status})`);
  }
  const raw = await resp.json();
  return parseMeta(raw);
}
