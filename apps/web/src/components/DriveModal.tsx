import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderOpen,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Settings,
  Unlink,
  X,
} from 'lucide-react';
import { useErdStore } from '../store/erdStore';
import {
  getBuiltInGoogleClientId,
  setSavedGoogleClientId,
} from '../drive/googleDrive';

interface DriveModalProps {
  onClose: () => void;
  onFileLoaded?: () => void;
}

export function DriveModal({ onClose, onFileLoaded }: DriveModalProps) {
  const googleClientId = useErdStore((s) => s.googleClientId);
  const googleUser = useErdStore((s) => s.googleUser);
  const googleAccessToken = useErdStore((s) => s.googleAccessToken);
  const driveFiles = useErdStore((s) => s.driveFiles);
  const driveFileId = useErdStore((s) => s.driveFileId);
  const driveFileName = useErdStore((s) => s.driveFileName);
  const driveWebViewLink = useErdStore((s) => s.driveWebViewLink);
  const driveLastModifiedBy = useErdStore((s) => s.driveLastModifiedBy);
  const driveSyncStatus = useErdStore((s) => s.driveSyncStatus);
  const lastSavedAt = useErdStore((s) => s.lastSavedAt);
  const role = useErdStore((s) => s.role);

  const setGoogleClientId = useErdStore((s) => s.setGoogleClientId);
  const signInGoogle = useErdStore((s) => s.signInGoogle);
  const signOutGoogle = useErdStore((s) => s.signOutGoogle);
  const refreshDriveFiles = useErdStore((s) => s.refreshDriveFiles);
  const openDriveFile = useErdStore((s) => s.openDriveFile);
  const createNewDriveFile = useErdStore((s) => s.createNewDriveFile);
  const saveCurrentToDrive = useErdStore((s) => s.saveCurrentToDrive);
  const syncFromDriveNow = useErdStore((s) => s.syncFromDriveNow);
  const disconnectDriveFile = useErdStore((s) => s.disconnectDriveFile);
  const resetToBlankDocument = useErdStore((s) => s.resetToBlankDocument);
  const showToast = useErdStore((s) => s.showToast);

  const hasBuiltInClientId = Boolean(getBuiltInGoogleClientId());
  const [showSettings, setShowSettings] = useState(!googleClientId);
  const [clientIdInput, setClientIdInput] = useState(googleClientId);
  const [linkOrIdInput, setLinkOrIdInput] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSaveClientId = () => {
    setSavedGoogleClientId(clientIdInput);
    setGoogleClientId(clientIdInput.trim());
    showToast('success', 'Google OAuth Client ID가 저장되었습니다.');
  };

  const handleGoogleLogin = async () => {
    setBusy(true);
    try {
      if (clientIdInput.trim() && clientIdInput.trim() !== googleClientId) {
        setSavedGoogleClientId(clientIdInput);
        setGoogleClientId(clientIdInput.trim());
      }
      const { openedPendingFile } = await signInGoogle();
      if (openedPendingFile) {
        onFileLoaded?.();
        onClose();
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Google 로그인 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyAppLink = async () => {
    // Flush any pending unsaved edits to Drive BEFORE copying the share link
    if (driveFileId && googleAccessToken && role === 'editor' && useErdStore.getState().hasUnsavedChanges) {
      await saveCurrentToDrive({ silent: true });
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('success', '최신 내용이 반영된 팀원 공유 링크가 복사되었습니다.');
    } catch {
      showToast('info', window.location.href);
    }
  };

  const openLocalViewerPreviewTab = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('role', 'viewer');
    url.searchParams.delete('fileId');
    window.open(url.toString(), '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[88vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Cloud className="w-4 h-4 text-sky-400" />
            <span>Google Drive 파일 관리 &amp; 공유</span>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              무서버 직결 모드
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Account Bar */}
          <section className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-sky-400" />
                  <span>Google 계정 연결</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  별도 서버 없이 브라우저에서 Google Drive의 <code>.erd.json</code> 파일을 직접 열고 저장합니다.
                </p>
              </div>

              {googleUser ? (
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200 font-medium">
                    {googleUser.name} ({googleUser.email})
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshDriveFiles()}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                    title="파일 목록 새로고침"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={signOutGoogle}
                    className="p-1.5 rounded bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                    title="Google 로그아웃 (계정 전환)"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleLogin()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-900 font-semibold shadow disabled:opacity-50"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Google 계정으로 로그인
                </button>
              )}
            </div>

            {/* Active Connected File Banner */}
            {driveFileId && googleAccessToken && (
              <div className="p-3.5 rounded-lg bg-sky-500/10 border border-sky-500/30 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sky-100 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{driveFileName || driveFileId}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 space-x-2">
                      <span>
                        내 권한:{' '}
                        <strong className={role === 'editor' ? 'text-emerald-300' : 'text-amber-300'}>
                          {role === 'editor' ? '편집자 (Editor)' : '열람 전용 (Viewer)'}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>3초 자동 병합 동기화 활성</span>
                      {driveLastModifiedBy && (
                        <>
                          <span>·</span>
                          <span>최근 수정: {driveLastModifiedBy}</span>
                        </>
                      )}
                      {lastSavedAt && (
                        <>
                          <span>·</span>
                          <span>동기화: {lastSavedAt}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={disconnectDriveFile}
                    className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-400 hover:text-rose-300 hover:bg-rose-500/10"
                    title="Drive 파일 연결 해제"
                  >
                    <Unlink className="w-3 h-3" /> 연결 해제
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {role === 'editor' && (
                    <button
                      type="button"
                      disabled={driveSyncStatus === 'saving'}
                      onClick={() => void saveCurrentToDrive({ silent: false })}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" /> 지금 저장
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void syncFromDriveNow(false)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 최신 불러오기
                  </button>
                  {driveWebViewLink && (
                    <a
                      href={driveWebViewLink}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Drive 공유 관리 (편집자/뷰어 설정)
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyAppLink()}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 font-medium"
                  >
                    <Copy className="w-3.5 h-3.5" /> 팀 접속 링크 복사
                  </button>
                </div>
              </div>
            )}

            {/* File Actions when signed in */}
            {googleAccessToken ? (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      placeholder="새 파일명 (예: erp_model.erd.json)"
                      className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100 outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await createNewDriveFile(newFileName || undefined);
                          setNewFileName('');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium shrink-0 disabled:opacity-50"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" /> {busy ? '저장중...' : '현재 화면 저장'}
                    </button>
                  </div>

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={linkOrIdInput}
                      onChange={(e) => setLinkOrIdInput(e.target.value)}
                      placeholder="Google Drive 공유 링크 또는 File ID 붙여넣기"
                      className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100 outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      disabled={!linkOrIdInput.trim() || busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const ok = await openDriveFile(linkOrIdInput);
                          if (ok) {
                            setLinkOrIdInput('');
                            onFileLoaded?.();
                            onClose();
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium shrink-0 disabled:opacity-40"
                    >
                      <FolderOpen className="w-3.5 h-3.5" /> 열기
                    </button>
                  </div>
                </div>

                {/* Blank New Drive File Shortcut */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-800">
                  <span className="text-[11px] text-slate-400">
                    기존 테이블 없이 완전히 비어 있는 새 ERD로 시작하려면
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        resetToBlankDocument();
                        await createNewDriveFile(newFileName || '새 Oracle ERD');
                        setNewFileName('');
                        onClose();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-200 font-medium shrink-0 disabled:opacity-40"
                  >
                    <FilePlus2 className="w-3 h-3" /> 빈 문서로 Drive에 새로 만들기
                  </button>
                </div>

                {/* Recent & Shared Drive Files */}
                <div>
                  <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
                    내 드라이브 및 공유된 ERD 파일 ({driveFiles.length})
                  </div>
                  <div className="border border-slate-800 rounded-lg divide-y divide-slate-800 max-h-44 overflow-y-auto">
                    {driveFiles.length === 0 ? (
                      <div className="p-4 text-center text-slate-500">
                        표시할 <code>.erd.json</code> 파일이 없습니다. 위에서 새 파일로 저장하거나 공유 링크를 붙여넣어 열어보세요.
                      </div>
                    ) : (
                      driveFiles.map((f) => (
                        <div
                          key={f.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-900/90"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-200 truncate">{f.name}</div>
                            <div className="text-[10.5px] text-slate-500 flex items-center gap-2 mt-0.5">
                              <span
                                className={
                                  f.canEdit ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'
                                }
                              >
                                {f.canEdit ? '편집 가능' : '열람 전용'}
                              </span>
                              {f.lastModifiedBy && <span>· 수정자: {f.lastModifiedBy}</span>}
                              {f.modifiedTime && (
                                <span>
                                  · {new Date(f.modifiedTime).toLocaleString('ko-KR')}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const ok = await openDriveFile(f.id);
                                if (ok) {
                                  onFileLoaded?.();
                                  onClose();
                                }
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 rounded bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-200 font-medium shrink-0 disabled:opacity-40"
                          >
                            열기
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 text-slate-400 leading-relaxed space-y-1">
                <div>
                  1. 누군가 ERD를 <code>.erd.json</code> 파일로 Google Drive에 올리고 팀원에게 <strong>편집자</strong> 또는 <strong>뷰어</strong>로 공유합니다.
                </div>
                <div>
                  2. 팀원은 언제든 웹 주소(<code>?fileId=...</code>)로 접속해 Google 로그인만 하면 권한에 맞춰 바로 열람·수정할 수 있습니다.
                </div>
              </div>
            )}
          </section>

          {/* Local Browser Viewer Preview (Zero-server BroadcastChannel test) */}
          {!driveFileId && (
            <section className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-200">로컬 브라우저 미리보기 (로그인 없이 테스트)</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  현재 작업 내용은 브라우저에 자동 임시 저장되며, 열람자 탭을 열면 서버 없이도 실시간으로 반영됩니다.
                </div>
              </div>
              <button
                type="button"
                onClick={openLocalViewerPreviewTab}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-medium shrink-0"
              >
                <Eye className="w-3.5 h-3.5" /> 열람자 새 탭 열기
              </button>
            </section>
          )}

          {/* OAuth Client ID Settings — hidden completely when pre-configured in deployed build */}
          {!hasBuiltInClientId && (
            <section className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-slate-300 hover:bg-slate-900/70"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <Settings className="w-3.5 h-3.5 text-slate-400" />
                  Google OAuth Client ID 설정 (로컬 개발용)
                </span>
                {showSettings ? (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {showSettings && (
                <div className="px-4 pb-4 pt-1 space-y-2.5 border-t border-slate-800/70">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    로컬 테스트 시 Google Cloud Console에서 발급한 웹 앱 OAuth 2.0 Client ID를 입력하세요.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="xxxxx.apps.googleusercontent.com"
                      className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-200 outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={handleSaveClientId}
                      className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium shrink-0"
                    >
                      저장
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    자세한 배포 및 발급 방법은 <code>docs/DEPLOY_AND_GOOGLE_DRIVE.md</code>를 참고하세요.
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
