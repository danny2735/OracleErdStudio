import React, { useState, useRef, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Code2,
  Database,
  Download,
  Eye,
  FileCode2,
  LayoutGrid,
  Lock,
  MoreVertical,
  PanelLeft,
  PanelRight,
  Pencil,
  Redo2,
  RefreshCw,
  Save,
  Share2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useErdStore } from '../store/erdStore';
import { CanvasHandle } from '../canvas/ErdCanvas';
import { ViewMode } from '../model/types';
import {
  downloadTextFile,
  exportCsvSpec,
  exportHtmlSpec,
  exportMarkdownSpec,
} from '../export/docExporter';

interface TopBarProps {
  canvasRef: React.MutableRefObject<CanvasHandle | null>;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenSqlModal: (tab: 'import' | 'export') => void;
  onOpenDriveModal: () => void;
}

export function TopBar({
  canvasRef,
  leftOpen,
  rightOpen,
  onToggleLeft,
  onToggleRight,
  onOpenSqlModal,
  onOpenDriveModal,
}: TopBarProps) {
  const doc = useErdStore((s) => s.doc);
  const viewMode = useErdStore((s) => s.viewMode);
  const role = useErdStore((s) => s.role);
  const roleLockedByDrive = useErdStore((s) => s.roleLockedByDrive);
  const pastLen = useErdStore((s) => s.past.length);
  const futureLen = useErdStore((s) => s.future.length);
  const driveFileId = useErdStore((s) => s.driveFileId);
  const driveFileName = useErdStore((s) => s.driveFileName);
  const driveSyncStatus = useErdStore((s) => s.driveSyncStatus);
  const lastSavedAt = useErdStore((s) => s.lastSavedAt);
  const googleAccessToken = useErdStore((s) => s.googleAccessToken);

  const setDocMeta = useErdStore((s) => s.setDocMeta);
  const setViewMode = useErdStore((s) => s.setViewMode);
  const setRole = useErdStore((s) => s.setRole);
  const undo = useErdStore((s) => s.undo);
  const redo = useErdStore((s) => s.redo);
  const applyAutoLayout = useErdStore((s) => s.applyAutoLayout);
  const loadDocument = useErdStore((s) => s.loadDocument);
  const resetToBlankDocument = useErdStore((s) => s.resetToBlankDocument);
  const saveCurrentToDrive = useErdStore((s) => s.saveCurrentToDrive);
  const syncFromDriveNow = useErdStore((s) => s.syncFromDriveNow);
  const showToast = useErdStore((s) => s.showToast);

  const [exportOpen, setExportOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.tables)) throw new Error('올바른 ERD JSON 형식이 아닙니다.');
        loadDocument(parsed);
        showToast('success', `${file.name} 파일을 불러왔습니다.`);
        window.setTimeout(() => canvasRef.current?.fitView(), 120);
      } catch (err: any) {
        showToast('error', err?.message || 'JSON 파싱 실패');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopyShareLink = async () => {
    // Ensure pending edits are saved to Drive before copying link
    if (driveFileId && googleAccessToken && role === 'editor' && useErdStore.getState().hasUnsavedChanges) {
      await saveCurrentToDrive({ silent: true });
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(
        'success',
        driveFileId
          ? '최신 내용이 저장된 Google Drive 공유 접속 링크가 복사되었습니다.'
          : '현재 페이지 링크가 복사되었습니다. 팀과 공유하려면 먼저 Google Drive에 저장하세요.'
      );
    } catch {
      showToast('info', window.location.href);
    }
  };

  const handleToggleRole = () => {
    if (roleLockedByDrive) {
      showToast('info', 'Google Drive 파일 공유 권한에 의해 역할이 결정됩니다.');
      return;
    }
    setRole(role === 'editor' ? 'viewer' : 'editor');
  };

  const viewModes: { id: ViewMode; label: string }[] = [
    { id: 'both', label: '별칭+물리' },
    { id: 'logical', label: '별칭' },
    { id: 'physical', label: '물리' },
  ];

  const isDriveConnected = Boolean(driveFileId && googleAccessToken);

  return (
    <header className="h-13 shrink-0 bg-slate-900 border-b border-slate-800 px-2 sm:px-3 flex items-center justify-between gap-1.5 sm:gap-2 select-none z-30">
      {/* Left: Left Panel Toggle + Brand + Document Meta */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 lg:flex-initial">
        <button
          type="button"
          onClick={onToggleLeft}
          title={leftOpen ? '좌측 탐색기 숨기기 (Ctrl+B)' : '좌측 탐색기 열기 (Ctrl+B)'}
          className={`p-1.5 rounded-md border transition-colors shrink-0 ${
            leftOpen
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-slate-800/80 border-slate-700/70 text-slate-400 hover:text-slate-100'
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow">
            <Database className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm tracking-tight text-slate-100 hidden xl:inline whitespace-nowrap">
            Oracle ERD Studio
          </span>
        </div>

        <div className="h-5 w-px bg-slate-800 shrink-0 hidden sm:block" />

        <input
          type="text"
          value={doc.name}
          disabled={role !== 'editor'}
          onChange={(e) => setDocMeta({ name: e.target.value })}
          className="bg-transparent hover:bg-slate-800/70 focus:bg-slate-800 border border-transparent focus:border-sky-500/60 rounded px-1.5 sm:px-2 py-1 text-xs font-semibold text-slate-100 min-w-0 w-full max-w-[140px] sm:max-w-[180px] outline-none disabled:opacity-75 truncate"
          title="모델 이름"
        />

        <div className="hidden lg:flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded px-2 py-1 shrink-0">
          <span className="text-[10px] font-semibold text-amber-400">ORACLE</span>
          <input
            type="text"
            value={doc.schema}
            disabled={role !== 'editor'}
            onChange={(e) => setDocMeta({ schema: e.target.value.toUpperCase() })}
            placeholder="SCHEMA"
            className="bg-transparent text-[11px] font-mono text-slate-200 w-16 outline-none uppercase"
            title="기본 Oracle 스키마명"
          />
        </div>
      </div>

      {/* Center: Desktop Tools (hidden on mobile < md, accessible in Mobile Menu) */}
      <div className="hidden md:flex items-center gap-1.5 shrink-0">
        <div className="flex items-center bg-slate-950 rounded-md p-0.5 border border-slate-800 shrink-0">
          {viewModes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                viewMode === m.id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-slate-800 mx-0.5" />

        <button
          type="button"
          onClick={undo}
          disabled={role !== 'editor' || pastLen === 0}
          title="실행 취소 (Ctrl+Z)"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-35 transition-colors shrink-0"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={role !== 'editor' || futureLen === 0}
          title="다시 실행 (Ctrl+Y)"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-35 transition-colors shrink-0"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            applyAutoLayout('LR');
            window.setTimeout(() => canvasRef.current?.fitView(), 80);
          }}
          disabled={role !== 'editor'}
          title="테이블 자동 정렬 (Dagre)"
          className="flex items-center gap-1 px-2 py-1.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />
          <span className="hidden xl:inline">자동정렬</span>
        </button>

        <div className="h-5 w-px bg-slate-800 mx-0.5" />

        <button
          type="button"
          onClick={() => onOpenSqlModal('import')}
          disabled={role !== 'editor'}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          title="Oracle DDL(COMMENT ON 포함) 가져오기"
        >
          <FileCode2 className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">SQL Import</span>
          <span className="lg:hidden">Import</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenSqlModal('export')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
          title="Oracle DDL(COMMENT ON 포함) 내보내기"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">SQL Export</span>
          <span className="lg:hidden">Export</span>
        </button>

        {/* Desktop Export Dropdown */}
        <div className="relative shrink-0" ref={exportMenuRef}>
          <button
            type="button"
            onClick={() => setExportOpen((v) => !v)}
            className="flex items-center gap-1 px-2 py-1.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">내보내기</span>
            <ChevronDown className="w-3 h-3" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 mt-1.5 w-52 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl py-1.5 z-50 text-xs">
              <div className="px-3 py-1 text-[10px] font-semibold text-slate-500 uppercase">
                이미지 / 정의서
              </div>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  canvasRef.current?.exportImage('png');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200"
              >
                PNG 이미지로 저장
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  canvasRef.current?.exportImage('svg');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200"
              >
                SVG 벡터로 저장
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  downloadTextFile(`${doc.name || 'erd'}_spec.html`, exportHtmlSpec(doc), 'text/html;charset=utf-8');
                  showToast('success', 'HTML 테이블 정의서를 저장했습니다.');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200"
              >
                테이블 정의서 (HTML / 인쇄용)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  downloadTextFile(`${doc.name || 'erd'}_spec.md`, exportMarkdownSpec(doc), 'text/markdown;charset=utf-8');
                  showToast('success', 'Markdown 테이블 정의서를 저장했습니다.');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200"
              >
                테이블 정의서 (Markdown)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  downloadTextFile(`${doc.name || 'erd'}_spec.csv`, exportCsvSpec(doc), 'text/csv;charset=utf-8');
                  showToast('success', 'Excel용 CSV 정의서를 저장했습니다.');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200"
              >
                테이블 정의서 (Excel CSV)
              </button>

              <div className="my-1 border-t border-slate-800" />
              <div className="px-3 py-1 text-[10px] font-semibold text-slate-500 uppercase">
                문서 / 로컬 파일 (.erd.json)
              </div>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  resetToBlankDocument();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-amber-300 font-medium"
              >
                새 빈 문서 시작 (초기화)
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  downloadTextFile(
                    `${doc.name || 'model'}.erd.json`,
                    JSON.stringify(doc, null, 2),
                    'application/json;charset=utf-8'
                  );
                  showToast('success', '로컬 JSON 파일로 백업했습니다.');
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200"
              >
                JSON 백업 다운로드
              </button>
              <button
                type="button"
                disabled={role !== 'editor'}
                onClick={() => {
                  setExportOpen(false);
                  jsonInputRef.current?.click();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200 disabled:opacity-40 flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" /> JSON 파일 불러오기
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Hidden JSON File Input (shared by desktop & mobile menus) */}
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json"
        onChange={handleJsonImport}
        className="hidden"
      />

      {/* Right: Role Badge + Google Drive + Mobile Tools Menu + Right Panel Toggle */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Role Pill (desktop) */}
        <button
          type="button"
          onClick={handleToggleRole}
          title={
            roleLockedByDrive
              ? 'Google Drive 공유 권한으로 자동 설정됨'
              : '클릭하여 로컬 테스트용 편집자/열람자 권한 전환'
          }
          className={`hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
            role === 'editor'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
          }`}
        >
          {role === 'editor' ? (
            <>
              <Pencil className="w-3 h-3" />
              <span>편집자</span>
            </>
          ) : (
            <>
              <Eye className="w-3 h-3" />
              <span>열람 전용</span>
            </>
          )}
          {roleLockedByDrive && <Lock className="w-2.5 h-2.5 ml-0.5 opacity-80" />}
        </button>

        {/* Google Drive button */}
        <button
          type="button"
          onClick={onOpenDriveModal}
          className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs whitespace-nowrap shrink-0 transition-colors ${
            driveSyncStatus === 'conflict'
              ? 'bg-rose-500/20 border-rose-500/60 text-rose-200'
              : isDriveConnected
                ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-100'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
          }`}
          title={
            isDriveConnected
              ? `Google Drive 연결됨${lastSavedAt ? ` (${lastSavedAt})` : ''}`
              : 'Google Drive 파일 열기 / 저장'
          }
        >
          <Cloud className={`w-3.5 h-3.5 ${isDriveConnected ? 'text-sky-400' : 'text-slate-400'}`} />
          <span className="hidden sm:inline max-w-[110px] truncate">
            {isDriveConnected ? driveFileName || 'Drive' : 'Google Drive'}
          </span>
          {isDriveConnected && (
            <>
              {driveSyncStatus === 'conflict' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              ) : driveSyncStatus === 'saving' ? (
                <RefreshCw className="w-3 h-3 text-sky-300 animate-spin" />
              ) : driveSyncStatus === 'synced' ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              ) : null}
            </>
          )}
        </button>

        {/* Quick Drive Refresh & Save */}
        {isDriveConnected && (
          <>
            <button
              type="button"
              onClick={() => void syncFromDriveNow(false)}
              title="Google Drive에서 최신 내용 지금 새로고침"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            {role === 'editor' && (
              <button
                type="button"
                onClick={() => void saveCurrentToDrive({ silent: false })}
                disabled={driveSyncStatus === 'saving'}
                title={lastSavedAt ? `마지막 저장: ${lastSavedAt}` : 'Google Drive에 저장'}
                className="flex items-center gap-1 px-2 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">
                  {driveSyncStatus === 'saving' ? '저장중' : '저장'}
                </span>
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onClick={handleCopyShareLink}
          title="공유 링크 복사"
          className="hidden sm:flex p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors shrink-0"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>

        {/* Mobile Tools Overflow Menu (< md) */}
        <div className="relative md:hidden shrink-0" ref={mobileMenuRef}>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            title="도구 메뉴"
            className={`p-1.5 rounded-md border transition-colors ${
              mobileMenuOpen
                ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                : 'bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {mobileMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-3 z-50 text-xs space-y-3">
              {/* View Mode */}
              <div>
                <div className="text-[10px] font-semibold text-slate-500 uppercase mb-1.5">
                  보기 모드
                </div>
                <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  {viewModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setViewMode(m.id)}
                      className={`py-1.5 rounded text-[11px] font-medium ${
                        viewMode === m.id
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Schema & Role */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] font-semibold text-slate-500 mb-1">Oracle 스키마</div>
                  <input
                    type="text"
                    value={doc.schema}
                    disabled={role !== 'editor'}
                    onChange={(e) => setDocMeta({ schema: e.target.value.toUpperCase() })}
                    placeholder="SCHEMA"
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-slate-100 uppercase outline-none"
                  />
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-slate-500 mb-1">현재 권한</div>
                  <button
                    type="button"
                    onClick={handleToggleRole}
                    className={`w-full py-1 px-2 rounded border text-[11px] font-semibold flex items-center justify-center gap-1 ${
                      role === 'editor'
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    }`}
                  >
                    {role === 'editor' ? '편집자' : '열람 전용'}
                    {roleLockedByDrive && <Lock className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={role !== 'editor' || pastLen === 0}
                  onClick={() => {
                    undo();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 text-slate-200 disabled:opacity-35"
                >
                  <Undo2 className="w-3.5 h-3.5" /> 취소
                </button>
                <button
                  type="button"
                  disabled={role !== 'editor' || futureLen === 0}
                  onClick={() => {
                    redo();
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 text-slate-200 disabled:opacity-35"
                >
                  <Redo2 className="w-3.5 h-3.5" /> 다시
                </button>
                <button
                  type="button"
                  disabled={role !== 'editor'}
                  onClick={() => {
                    applyAutoLayout('LR');
                    setMobileMenuOpen(false);
                    window.setTimeout(() => canvasRef.current?.fitView(), 80);
                  }}
                  className="flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 text-sky-300 disabled:opacity-35"
                >
                  <LayoutGrid className="w-3.5 h-3.5" /> 정렬
                </button>
              </div>

              {/* Oracle SQL */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={role !== 'editor'}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenSqlModal('import');
                  }}
                  className="flex items-center justify-center gap-1 py-2 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 font-medium disabled:opacity-40"
                >
                  <FileCode2 className="w-3.5 h-3.5" /> SQL Import
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenSqlModal('export');
                  }}
                  className="flex items-center justify-center gap-1 py-2 rounded bg-sky-500/15 border border-sky-500/40 text-sky-200 font-medium"
                >
                  <Code2 className="w-3.5 h-3.5" /> SQL Export
                </button>
              </div>

              {/* Export & Share */}
              <div className="border-t border-slate-800 pt-2 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    canvasRef.current?.exportImage('png');
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800 text-slate-200"
                >
                  PNG 이미지 저장
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    downloadTextFile(`${doc.name || 'erd'}_spec.html`, exportHtmlSpec(doc), 'text/html;charset=utf-8');
                    showToast('success', 'HTML 테이블 정의서를 저장했습니다.');
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800 text-slate-200"
                >
                  HTML 테이블 정의서 저장
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    downloadTextFile(`${doc.name || 'erd'}_spec.csv`, exportCsvSpec(doc), 'text/csv;charset=utf-8');
                    showToast('success', 'Excel CSV 정의서를 저장했습니다.');
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800 text-slate-200"
                >
                  Excel CSV 정의서 저장
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    downloadTextFile(
                      `${doc.name || 'model'}.erd.json`,
                      JSON.stringify(doc, null, 2),
                      'application/json;charset=utf-8'
                    );
                    showToast('success', '로컬 JSON 파일로 백업했습니다.');
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800 text-slate-200"
                >
                  JSON 백업 다운로드
                </button>
                <button
                  type="button"
                  disabled={role !== 'editor'}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    jsonInputRef.current?.click();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800 text-slate-200 disabled:opacity-40"
                >
                  JSON 파일 불러오기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleCopyShareLink();
                  }}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-800 text-sky-300 font-medium"
                >
                  공유 링크 복사
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Panel Toggle */}
        <button
          type="button"
          onClick={onToggleRight}
          title={rightOpen ? '우측 속성 패널 숨기기' : '우측 속성 패널 열기'}
          className={`p-1.5 rounded-md border transition-colors shrink-0 ${
            rightOpen
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-slate-800/80 border-slate-700/70 text-slate-400 hover:text-slate-100'
          }`}
        >
          <PanelRight className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
