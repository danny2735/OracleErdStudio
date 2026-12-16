import React from 'react';
import {
  Copy,
  GitBranch,
  KeyRound,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useErdStore } from '../store/erdStore';
import { CanvasHandle } from '../canvas/ErdCanvas';

interface LeftSidebarProps {
  canvasRef: React.MutableRefObject<CanvasHandle | null>;
  onClose?: () => void;
  onSelectItemMobile?: () => void;
}

export function LeftSidebar({ canvasRef, onClose, onSelectItemMobile }: LeftSidebarProps) {
  const doc = useErdStore((s) => s.doc);
  const selectedTableId = useErdStore((s) => s.selectedTableId);
  const selectedRelationId = useErdStore((s) => s.selectedRelationId);
  const searchQuery = useErdStore((s) => s.searchQuery);
  const role = useErdStore((s) => s.role);
  const relationTool = useErdStore((s) => s.relationTool);

  const setSearchQuery = useErdStore((s) => s.setSearchQuery);
  const selectTable = useErdStore((s) => s.selectTable);
  const selectRelation = useErdStore((s) => s.selectRelation);
  const addTable = useErdStore((s) => s.addTable);
  const deleteTable = useErdStore((s) => s.deleteTable);
  const duplicateTable = useErdStore((s) => s.duplicateTable);
  const startRelationTool = useErdStore((s) => s.startRelationTool);
  const cancelRelationTool = useErdStore((s) => s.cancelRelationTool);

  const q = searchQuery.trim().toLowerCase();
  const filteredTables = doc.tables.filter(
    (t) =>
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.logicalName.toLowerCase().includes(q) ||
      t.comment.toLowerCase().includes(q) ||
      t.columns.some(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.logicalName.toLowerCase().includes(q) ||
          c.comment.toLowerCase().includes(q)
      )
  );

  const tableById = new Map(doc.tables.map((t) => [t.id, t]));

  return (
    <aside className="w-full h-full bg-slate-900/95 border-r border-slate-800 flex flex-col select-none">
      {/* Panel Header with Hide Button */}
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          탐색기 &amp; 도구
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="좌측 패널 숨기기"
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Quick Creation Tools */}
      <div className="p-3 border-b border-slate-800 space-y-2">
        <button
          type="button"
          disabled={role !== 'editor'}
          onClick={() => {
            addTable();
            onSelectItemMobile?.();
          }}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shadow transition-colors disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
          <span>새 테이블 추가</span>
        </button>

        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            disabled={role !== 'editor'}
            onClick={() => {
              if (relationTool?.identifying && relationTool.cardinality === '1:N') {
                cancelRelationTool();
              } else {
                startRelationTool(true, '1:N');
                onSelectItemMobile?.();
              }
            }}
            className={`px-1.5 py-1.5 rounded text-[10.5px] font-medium border transition-colors disabled:opacity-40 ${
              relationTool?.identifying && relationTool.cardinality === '1:N'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-slate-800/80 border-slate-700/70 text-slate-300 hover:border-slate-500'
            }`}
            title="식별 관계 (실선, FK가 PK에 포함)"
          >
            식별 1:N
          </button>
          <button
            type="button"
            disabled={role !== 'editor'}
            onClick={() => {
              if (relationTool && !relationTool.identifying && relationTool.cardinality === '1:N') {
                cancelRelationTool();
              } else {
                startRelationTool(false, '1:N');
                onSelectItemMobile?.();
              }
            }}
            className={`px-1.5 py-1.5 rounded text-[10.5px] font-medium border transition-colors disabled:opacity-40 ${
              relationTool && !relationTool.identifying && relationTool.cardinality === '1:N'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-slate-800/80 border-slate-700/70 text-slate-300 hover:border-slate-500'
            }`}
            title="비식별 관계 (점선, 일반 FK)"
          >
            비식별 1:N
          </button>
          <button
            type="button"
            disabled={role !== 'editor'}
            onClick={() => {
              if (relationTool && !relationTool.identifying && relationTool.cardinality === '1:1') {
                cancelRelationTool();
              } else {
                startRelationTool(false, '1:1');
                onSelectItemMobile?.();
              }
            }}
            className={`px-1.5 py-1.5 rounded text-[10.5px] font-medium border transition-colors disabled:opacity-40 ${
              relationTool && !relationTool.identifying && relationTool.cardinality === '1:1'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                : 'bg-slate-800/80 border-slate-700/70 text-slate-300 hover:border-slate-500'
            }`}
            title="1:1 관계"
          >
            1:1 관계
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-slate-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="테이블, 컬럼, 코멘트 검색..."
            className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500/70 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 outline-none"
          />
        </div>
      </div>

      {/* Tables & Relations Explorer */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-4">
        {/* Tables List */}
        <div>
          <div className="px-1.5 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <Table2 className="w-3.5 h-3.5" /> 테이블 ({filteredTables.length})
            </span>
          </div>
          <div className="space-y-0.5">
            {filteredTables.map((tbl) => {
              const isSelected = selectedTableId === tbl.id;
              const pkCount = tbl.columns.filter((c) => c.pk).length;
              return (
                <div
                  key={tbl.id}
                  onClick={() => {
                    selectTable(tbl.id);
                    canvasRef.current?.focusTable(tbl.id);
                    onSelectItemMobile?.();
                  }}
                  className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-sky-500/20 text-sky-100 border border-sky-500/40'
                      : 'hover:bg-slate-800/80 text-slate-300 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: tbl.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {tbl.logicalName || tbl.comment || tbl.name}
                      </div>
                      {(tbl.logicalName || tbl.comment) && (
                        <div className="text-[10.5px] font-mono text-slate-400 truncate">
                          {tbl.name}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {pkCount > 0 && (
                      <span className="text-[10px] text-amber-400/90 flex items-center gap-0.5 mr-0.5">
                        <KeyRound className="w-2.5 h-2.5" />
                        {pkCount}
                      </span>
                    )}
                    {role === 'editor' && (
                      <div className="hidden group-hover:flex items-center gap-0.5">
                        <button
                          type="button"
                          title="복제"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateTable(tbl.id);
                          }}
                          className="p-1 rounded hover:bg-slate-700 text-slate-400 hover:text-slate-100"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="삭제"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteTable(tbl.id);
                          }}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Relations List */}
        <div>
          <div className="px-1.5 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5" /> 관계 ({doc.relations.length})
            </span>
          </div>
          <div className="space-y-0.5">
            {doc.relations.map((rel) => {
              const parent = tableById.get(rel.parentTableId);
              const child = tableById.get(rel.childTableId);
              const isSelected = selectedRelationId === rel.id;
              return (
                <div
                  key={rel.id}
                  onClick={() => {
                    selectRelation(rel.id);
                    onSelectItemMobile?.();
                  }}
                  className={`px-2 py-1.5 rounded-md cursor-pointer text-xs transition-colors border ${
                    isSelected
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-100'
                      : 'border-transparent hover:bg-slate-800/80 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-[11px]">
                      {parent?.name || '?'} → {child?.name || '?'}
                    </span>
                    <span
                      className={`text-[9.5px] px-1 rounded shrink-0 ${
                        rel.identifying
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {rel.identifying ? '식별' : '비식별'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Summary */}
      <div className="px-3 py-2 border-t border-slate-800 text-[11px] text-slate-500 flex items-center justify-between">
        <span>테이블 {doc.tables.length}</span>
        <span>
          컬럼 {doc.tables.reduce((acc, t) => acc + t.columns.length, 0)}
        </span>
        <span>관계 {doc.relations.length}</span>
      </div>
    </aside>
  );
}
