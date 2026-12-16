import React, { useEffect, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { AlertTriangle, ChevronUp, GitBranch, RefreshCw, UploadCloud } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { CanvasHandle, ErdCanvas } from './canvas/ErdCanvas';
import { SqlModal } from './components/SqlModal';
import { DriveModal } from './components/DriveModal';
import { useErdStore } from './store/erdStore';

const MOBILE_BREAKPOINT = 1024;

export default function App() {
  const canvasRef = useRef<CanvasHandle | null>(null);
  const [sqlModalTab, setSqlModalTab] = useState<'import' | 'export' | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT : false
  );
  const [leftOpen, setLeftOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= MOBILE_BREAKPOINT : true
  );
  const [rightOpen, setRightOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= MOBILE_BREAKPOINT : true
  );

  const doc = useErdStore((s) => s.doc);
  const selectedTableId = useErdStore((s) => s.selectedTableId);
  const selectedRelationId = useErdStore((s) => s.selectedRelationId);
  const toast = useErdStore((s) => s.toast);
  const clearToast = useErdStore((s) => s.clearToast);
  const driveFileId = useErdStore((s) => s.driveFileId);
  const driveLaunchAction = useErdStore((s) => s.driveLaunchAction);
  const googleAccessToken = useErdStore((s) => s.googleAccessToken);
  const driveConflict = useErdStore((s) => s.driveConflict);
  const initLocalSync = useErdStore((s) => s.initLocalSync);
  const restoreGoogleSession = useErdStore((s) => s.restoreGoogleSession);
  const resolveConflictUseRemote = useErdStore((s) => s.resolveConflictUseRemote);
  const resolveConflictOverwriteRemote = useErdStore((s) => s.resolveConflictOverwriteRemote);

  // Track viewport size transitions (desktop <-> tablet/mobile)
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = (e: MediaQueryListEvent) => {
      setIsCompactViewport(e.matches);
      if (e.matches) {
        setLeftOpen(false);
        setRightOpen(false);
      } else {
        setLeftOpen(true);
        setRightOpen(true);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Keyboard shortcut Ctrl+B to toggle left sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setLeftOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Initialize serverless cross-tab BroadcastChannel sync & auto-restore Google session if cached
  useEffect(() => {
    const cleanup = initLocalSync();
    void (async () => {
      const restored = await restoreGoogleSession();
      if (driveFileId || driveLaunchAction === 'create') {
        if (restored) {
          window.setTimeout(() => canvasRef.current?.fitView(), 150);
        } else {
          setDriveModalOpen(true);
        }
      }
    })();
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleLeft = () => {
    setLeftOpen((prev) => {
      const next = !prev;
      if (next && isCompactViewport) setRightOpen(false);
      return next;
    });
  };

  const handleToggleRight = () => {
    setRightOpen((prev) => {
      const next = !prev;
      if (next && isCompactViewport) setLeftOpen(false);
      return next;
    });
  };

  const selectedTable = doc.tables.find((t) => t.id === selectedTableId);
  const selectedRelation = doc.relations.find((r) => r.id === selectedRelationId);
  const showOverlayBackdrop = isCompactViewport && (leftOpen || rightOpen);

  return (
    <ReactFlowProvider>
      <div className="h-[100dvh] w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
        <TopBar
          canvasRef={canvasRef}
          leftOpen={leftOpen}
          rightOpen={rightOpen}
          onToggleLeft={handleToggleLeft}
          onToggleRight={handleToggleRight}
          onOpenSqlModal={(tab) => setSqlModalTab(tab)}
          onOpenDriveModal={() => setDriveModalOpen(true)}
        />

        {/* Optimistic Concurrency Conflict Banner */}
        {driveConflict && (
          <div className="shrink-0 bg-rose-950/90 border-b border-rose-500/50 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-100 z-20">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>{driveConflict.modifiedBy}</strong>님이 방금 Google Drive 파일을 먼저 수정했습니다.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void resolveConflictUseRemote()}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-600 text-slate-100 font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 최신 불러오기
              </button>
              <button
                type="button"
                onClick={() => void resolveConflictOverwriteRemote()}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
              >
                <UploadCloud className="w-3.5 h-3.5" /> 덮어쓰기
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Area */}
        <div className="relative flex-1 flex min-h-0 overflow-hidden">
          {/* Mobile/Tablet Overlay Backdrop */}
          {showOverlayBackdrop && (
            <div
              onClick={() => {
                setLeftOpen(false);
                setRightOpen(false);
              }}
              className="fixed inset-0 top-13 bg-black/60 backdrop-blur-[1px] z-30 lg:hidden"
            />
          )}

          {/* Left Sidebar (Desktop docked OR Mobile slide-over drawer) */}
          {leftOpen && (
            <div
              className={
                isCompactViewport
                  ? 'fixed top-13 bottom-0 left-0 w-[84vw] max-w-[300px] z-40 shadow-2xl'
                  : 'w-64 shrink-0 h-full'
              }
            >
              <LeftSidebar
                canvasRef={canvasRef}
                onClose={() => setLeftOpen(false)}
                onSelectItemMobile={() => {
                  if (isCompactViewport) setLeftOpen(false);
                }}
              />
            </div>
          )}

          {/* Center ERD Canvas (automatically fills 100% when panels are hidden) */}
          <ErdCanvas canvasRef={canvasRef} />

          {/* Right Inspector (Desktop docked OR Mobile bottom sheet / Tablet slide-over) */}
          {rightOpen && (
            <div
              className={
                isCompactViewport
                  ? 'fixed z-40 shadow-2xl inset-x-0 bottom-0 h-[74dvh] rounded-t-2xl overflow-hidden border-t border-slate-700 md:inset-y-0 md:top-13 md:left-auto md:right-0 md:h-auto md:w-[400px] md:rounded-none md:border-t-0'
                  : 'w-[400px] shrink-0 h-full'
              }
            >
              {/* Mobile Bottom Sheet Handle Indicator */}
              {isCompactViewport && (
                <div className="md:hidden bg-slate-900 pt-2 pb-1 flex justify-center">
                  <div className="w-10 h-1 rounded-full bg-slate-700" />
                </div>
              )}
              <RightInspector onClose={() => setRightOpen(false)} />
            </div>
          )}

          {/* Mobile Quick Floating Pill when an item is selected & inspector is closed */}
          {isCompactViewport && !rightOpen && !leftOpen && (selectedTable || selectedRelation) && (
            <button
              type="button"
              onClick={() => setRightOpen(true)}
              className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-slate-900/95 border border-sky-500/50 text-slate-100 text-xs font-medium shadow-2xl backdrop-blur active:scale-95 transition-transform max-w-[90vw]"
            >
              {selectedTable ? (
                <>
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: selectedTable.color }}
                  />
                  <span className="truncate font-semibold">
                    {selectedTable.logicalName || selectedTable.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 truncate hidden xs:inline">
                    {selectedTable.name}
                  </span>
                </>
              ) : (
                <>
                  <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate font-mono">{selectedRelation?.name}</span>
                </>
              )}
              <span className="flex items-center gap-0.5 text-sky-300 font-semibold pl-2 border-l border-slate-700 shrink-0">
                속성 보기 <ChevronUp className="w-3.5 h-3.5" />
              </span>
            </button>
          )}
        </div>

        {/* Oracle SQL Import / Export Modal */}
        {sqlModalTab && (
          <SqlModal
            initialTab={sqlModalTab}
            onClose={() => setSqlModalTab(null)}
            onImported={() => {
              window.setTimeout(() => canvasRef.current?.fitView(), 120);
            }}
          />
        )}

        {/* Serverless Google Drive Modal */}
        {driveModalOpen && (
          <DriveModal
            onClose={() => setDriveModalOpen(false)}
            onFileLoaded={() => {
              window.setTimeout(() => canvasRef.current?.fitView(), 150);
            }}
          />
        )}

        {/* Drive Launch Guard: avoid confusing default template before user logs in */}
        {(driveFileId || driveLaunchAction === 'create') && !googleAccessToken && !driveModalOpen && (
          <div className="fixed inset-0 top-13 z-30 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-3">
            <p className="text-sm font-semibold text-slate-100">
              {driveLaunchAction === 'create'
                ? '선택한 Google Drive 폴더에 새 ERD 파일을 생성하려면 Google 로그인이 필요합니다.'
                : 'Google Drive ERD 파일을 불러오려면 Google 로그인이 필요합니다.'}
            </p>
            <button
              type="button"
              onClick={() => setDriveModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shadow"
            >
              Google 계정으로 로그인
            </button>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            onClick={clearToast}
            className={`fixed bottom-16 sm:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg shadow-2xl border text-xs font-medium cursor-pointer transition-all max-w-[92vw] text-center ${
              toast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-200'
                : toast.type === 'error'
                  ? 'bg-rose-950/95 border-rose-500/60 text-rose-200'
                  : 'bg-slate-900/95 border-sky-500/50 text-sky-200'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    </ReactFlowProvider>
  );
}
