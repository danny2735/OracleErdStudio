import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useErdStore } from '../store/erdStore';
import {
  DEFAULT_ORACLE_EXPORT_OPTIONS,
  OracleExportOptions,
  exportOracleDDL,
} from '../engine/oracle/exporter';
import { parseOracleDDL } from '../engine/oracle/parser';
import { SAMPLE_ORACLE_DDL } from '../model/sampleData';
import { downloadTextFile } from '../export/docExporter';

interface SqlModalProps {
  initialTab: 'import' | 'export';
  onClose: () => void;
  onImported: () => void;
}

export function SqlModal({ initialTab, onClose, onImported }: SqlModalProps) {
  const doc = useErdStore((s) => s.doc);
  const role = useErdStore((s) => s.role);
  const importOracleDDL = useErdStore((s) => s.importOracleDDL);
  const showToast = useErdStore((s) => s.showToast);

  const [tab, setTab] = useState<'import' | 'export'>(
    role === 'viewer' ? 'export' : initialTab
  );
  const [importSql, setImportSql] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [exportOpts, setExportOpts] = useState<OracleExportOptions>(DEFAULT_ORACLE_EXPORT_OPTIONS);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const livePreview = useMemo(() => {
    if (!importSql.trim()) return null;
    return parseOracleDDL(importSql, {
      existingTables: importMode === 'merge' ? doc.tables : undefined,
    });
  }, [importSql, importMode, doc.tables]);

  const generatedDdl = useMemo(() => {
    return exportOracleDDL(doc, exportOpts);
  }, [doc, exportOpts]);

  const handleUploadSql = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const contents = await Promise.all(
      files.map(
        (file) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve(`-- File: ${file.name}\n${String(reader.result || '')}`);
            reader.readAsText(file);
          })
      )
    );
    setImportSql((prev) =>
      prev.trim() ? `${prev.trim()}\n\n${contents.join('\n\n')}` : contents.join('\n\n')
    );
    e.target.value = '';
  };

  const canImport = Boolean(
    livePreview &&
      (livePreview.stats.tablesCount > 0 ||
        livePreview.updatedExistingTables.length > 0 ||
        livePreview.stats.relationsCount > 0 ||
        livePreview.stats.commentsCount > 0)
  );

  const handleImportSubmit = () => {
    if (!importSql.trim()) return;
    const res = importOracleDDL(importSql, importMode);
    if (
      res.tablesCount === 0 &&
      res.updatedExistingCount === 0 &&
      res.relationsCount === 0 &&
      res.commentsCount === 0
    ) {
      showToast('error', '반영할 Oracle DDL 구문이 없습니다. 문법을 확인해 주세요.');
      return;
    }
    const parts: string[] = [];
    if (res.tablesCount > 0) parts.push(`새 테이블 ${res.tablesCount}개 추가`);
    if (res.updatedExistingCount > 0) parts.push(`기존 테이블 ${res.updatedExistingCount}개 갱신`);
    if (res.relationsCount > 0) parts.push(`관계 ${res.relationsCount}개 연결`);
    if (res.commentsCount > 0) parts.push(`COMMENT ${res.commentsCount}건 적용`);
    showToast('success', parts.join(', ') + ' 완료');
    onImported();
    onClose();
  };

  const handleCopyDdl = async () => {
    try {
      await navigator.clipboard.writeText(generatedDdl);
      setCopied(true);
      showToast('success', 'Oracle DDL이 클립보드에 복사되었습니다.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('error', '클립보드 복사에 실패했습니다.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl h-[92dvh] sm:h-[82vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-3.5 sm:px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <Code2 className="w-4 h-4 text-amber-400" />
              <span>Oracle SQL DDL 엔진</span>
            </div>
            <div className="flex bg-slate-950 rounded-lg p-0.5 border border-slate-800 text-xs">
              <button
                type="button"
                disabled={role !== 'editor'}
                onClick={() => setTab('import')}
                className={`px-3 py-1 rounded-md font-medium transition-colors disabled:opacity-40 ${
                  tab === 'import'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Import (DDL → ERD)
              </button>
              <button
                type="button"
                onClick={() => setTab('export')}
                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                  tab === 'export'
                    ? 'bg-sky-500/20 text-sky-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Export (ERD → DDL)
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {tab === 'import' ? (
          <div className="flex-1 flex flex-col p-4 gap-3 min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportSql(SAMPLE_ORACLE_DDL)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-medium"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  샘플 Oracle DDL 채우기
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
                >
                  <Upload className="w-3.5 h-3.5" />
                  .sql 파일 열기 (복수 선택 가능)
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".sql,.ddl,.txt"
                  onChange={handleUploadSql}
                  className="hidden"
                />
              </div>

              <div className="flex items-center gap-3 text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer text-emerald-300 font-medium">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  새 테이블 추가 (기존 유지)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-400">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  전체 교체 (기존 삭제)
                </label>
              </div>
            </div>

            <textarea
              value={importSql}
              onChange={(e) => setImportSql(e.target.value)}
              spellCheck={false}
              placeholder={`여기에 Oracle DDL을 붙여넣으세요.\n\n지원 문법:\n- CREATE TABLE (TABLESPACE, STORAGE, PCTFREE 등 물리 옵션 포함 가능)\n- COMMENT ON TABLE / COMMENT ON COLUMN (한글 및 '' 이스케이프 완벽 지원)\n- ALTER TABLE ... ADD CONSTRAINT PRIMARY KEY / FOREIGN KEY / UNIQUE\n- CREATE [UNIQUE] INDEX\n- VARCHAR2(n BYTE/CHAR), NUMBER(p,s), GENERATED AS IDENTITY, CLOB 등`}
              className="flex-1 w-full bg-slate-950 border border-slate-800 focus:border-amber-500/60 rounded-lg p-3.5 font-mono text-xs text-slate-200 leading-relaxed outline-none resize-none"
            />

            {/* Live Parse Preview Bar */}
            {livePreview && (
              <div className="rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center gap-4 text-slate-300">
                  <span className="font-semibold text-emerald-400">실시간 파싱 분석:</span>
                  <span>
                    테이블 <strong className="text-white">{livePreview.stats.tablesCount}</strong>
                  </span>
                  <span>
                    컬럼 <strong className="text-white">{livePreview.stats.columnsCount}</strong>
                  </span>
                  <span>
                    관계(FK) <strong className="text-white">{livePreview.stats.relationsCount}</strong>
                  </span>
                  <span>
                    COMMENT <strong className="text-amber-300">{livePreview.stats.commentsCount}</strong>
                  </span>
                  <span>
                    인덱스 <strong className="text-white">{livePreview.stats.indexesCount}</strong>
                  </span>
                  {livePreview.schema && (
                    <span className="text-sky-300 font-mono">SCHEMA: {livePreview.schema}</span>
                  )}
                </div>
                {livePreview.warnings.length > 0 && (
                  <div className="text-amber-300/90 flex items-start gap-1.5 text-[11px]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 max-h-14 overflow-y-auto">
                      {livePreview.warnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
              >
                취소
              </button>
              <button
                type="button"
                disabled={!canImport}
                onClick={handleImportSubmit}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold disabled:opacity-40"
              >
                <FileCode2 className="w-4 h-4" />
                {importMode === 'merge' ? '새 테이블 생성 (추가)' : '전체 교체하여 반영'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col p-4 gap-3 min-h-0">
            {/* Export Options */}
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer text-amber-300 font-medium">
                <input
                  type="checkbox"
                  checked={exportOpts.includeComments}
                  onChange={(e) =>
                    setExportOpts((o) => ({ ...o, includeComments: e.target.checked }))
                  }
                />
                COMMENT ON TABLE / COLUMN 포함
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOpts.separateConstraints}
                  onChange={(e) =>
                    setExportOpts((o) => ({ ...o, separateConstraints: e.target.checked }))
                  }
                />
                PK/FK ALTER TABLE 분리
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOpts.includeIndexes}
                  onChange={(e) =>
                    setExportOpts((o) => ({ ...o, includeIndexes: e.target.checked }))
                  }
                />
                인덱스 포함
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOpts.includeSchema}
                  onChange={(e) =>
                    setExportOpts((o) => ({ ...o, includeSchema: e.target.checked }))
                  }
                />
                스키마명 포함
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOpts.quoteIdentifiers}
                  onChange={(e) =>
                    setExportOpts((o) => ({ ...o, quoteIdentifiers: e.target.checked }))
                  }
                />
                큰따옴표(&quot;...&quot;)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOpts.includeDrop}
                  onChange={(e) =>
                    setExportOpts((o) => ({ ...o, includeDrop: e.target.checked }))
                  }
                />
                DROP TABLE 포함
              </label>

              {exportOpts.includeComments && (
                <select
                  value={exportOpts.commentSource}
                  onChange={(e) =>
                    setExportOpts((o) => ({
                      ...o,
                      commentSource: e.target.value as OracleExportOptions['commentSource'],
                    }))
                  }
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 outline-none"
                >
                  <option value="commentOrLogical">코멘트 우선 (없으면 논리명)</option>
                  <option value="logicalAndComment">논리명 + 코멘트 합치기</option>
                  <option value="commentOnly">코멘트 필드만 사용</option>
                </select>
              )}
            </div>

            <textarea
              readOnly
              value={generatedDdl}
              spellCheck={false}
              className="flex-1 w-full bg-slate-950 border border-slate-800 rounded-lg p-3.5 font-mono text-xs text-sky-100 leading-relaxed outline-none resize-none"
            />

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyDdl}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                {copied ? '복사됨' : 'SQL 복사'}
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadTextFile(`${doc.name || 'oracle_model'}.sql`, generatedDdl, 'text/sql;charset=utf-8');
                  showToast('success', 'Oracle DDL (.sql) 파일을 다운로드했습니다.');
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                .sql 파일 다운로드
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
