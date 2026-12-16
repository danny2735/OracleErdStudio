import React, { useEffect, useRef, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { AlertTriangle, RefreshCw, UploadCloud } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { CanvasHandle, ErdCanvas } from './canvas/ErdCanvas';
import { SqlModal } from './components/SqlModal';
import { DriveModal } from './components/DriveModal';
import { useErdStore } from './store/erdStore';

export default function App() {
  const canvasRef = useRef<CanvasHandle | null>(null);
  const [sqlModalTab, setSqlModalTab] = useState<'import' | 'export' | null>(null);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const toast = useErdStore((s) => s.toast);
  const clearToast = useErdStore((s) => s.clearToast);
  const driveFileId = useErdStore((s) => s.driveFileId);
  const driveConflict = useErdStore((s) => s.driveConflict);
  const initLocalSync = useErdStore((s) => s.initLocalSync);
  const resolveConflictUseRemote = useErdStore((s) => s.resolveConflictUseRemote);
  const resolveConflictOverwriteRemote = useErdStore((s) => s.resolveConflictOverwriteRemote);

  // Initialize serverless cross-tab BroadcastChannel sync & prompt Drive login if ?fileId=... is present
  useEffect(() => {
    const cleanup = initLocalSync();
    if (driveFileId) {
      setDriveModalOpen(true);
    }
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ReactFlowProvider>
      <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
        <TopBar
          canvasRef={canvasRef}
          onOpenSqlModal={(tab) => setSqlModalTab(tab)}
          onOpenDriveModal={() => setDriveModalOpen(true)}
        />

        {/* Optimistic Concurrency Conflict Banner */}
        {driveConflict && (
          <div className="shrink-0 bg-rose-950/90 border-b border-rose-500/50 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-100 z-20">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>{driveConflict.modifiedBy}</strong>님이 방금 Google Drive 파일을 먼저 수정했습니다. 덮어쓰기 충돌을 해결해 주세요.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void resolveConflictUseRemote()}
                className="flex items-center gap-1 px-3 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-600 text-slate-100 font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 최신 내용 불러오기 (내 변경 취소)
              </button>
              <button
                type="button"
                onClick={() => void resolveConflictOverwriteRemote()}
                className="flex items-center gap-1 px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
              >
                <UploadCloud className="w-3.5 h-3.5" /> 내 변경으로 덮어쓰기
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <LeftSidebar canvasRef={canvasRef} />
          <ErdCanvas canvasRef={canvasRef} />
          <RightInspector />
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
        {driveModalOpen && <DriveModal onClose={() => setDriveModalOpen(false)} />}

        {/* Toast Notification */}
        {toast && (
          <div
            onClick={clearToast}
            className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg shadow-2xl border text-xs font-medium cursor-pointer transition-all ${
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
