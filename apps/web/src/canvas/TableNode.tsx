import React, { memo } from 'react';
import { Handle, NodeProps, Position } from '@xyflow/react';
import { KeyRound, Link2, Plus, MessageSquareText } from 'lucide-react';
import { ErdTable, ViewMode } from '../model/types';
import { useErdStore } from '../store/erdStore';

export interface TableNodeData extends Record<string, unknown> {
  table: ErdTable;
  viewMode: ViewMode;
  isSelected: boolean;
  isRelationSource: boolean;
  isDimmed: boolean;
}

export const TableNode = memo(({ data }: NodeProps) => {
  const { table, viewMode, isSelected, isRelationSource, isDimmed } =
    data as TableNodeData;

  const role = useErdStore((s) => s.role);
  const relationTool = useErdStore((s) => s.relationTool);
  const addColumn = useErdStore((s) => s.addColumn);

  const pkCols = table.columns.filter((c) => c.pk);
  const nonPkCols = table.columns.filter((c) => !c.pk);

  const tableAlias = (table.logicalName || table.comment || '').trim();

  // Grid template ensures vertical cell borders align cleanly across header, PK, and non-PK rows
  const gridTemplate =
    viewMode === 'both'
      ? 'grid-cols-[32px_minmax(94px,1fr)_minmax(108px,1.15fr)_minmax(92px,0.9fr)_26px]'
      : 'grid-cols-[32px_minmax(130px,1.4fr)_minmax(96px,0.9fr)_26px]';

  const renderColumnRow = (col: ErdTable['columns'][number]) => {
    const aliasText = (col.logicalName || col.comment || '').trim();

    return (
      <div
        key={col.id}
        title={
          col.comment
            ? `${aliasText ? `${aliasText} | ` : ''}${col.name} (${col.type})\nComment: ${col.comment}`
            : `${col.name} (${col.type})`
        }
        className={`grid ${gridTemplate} items-center divide-x divide-slate-800/90 border-b border-slate-800/50 last:border-b-0 text-[11px] leading-tight hover:bg-slate-800/65 transition-colors`}
      >
        {/* Cell 1: Key Badges */}
        <div className="flex items-center justify-center gap-0.5 px-1 py-1.5">
          {col.pk && (
            <KeyRound className="w-3 h-3 text-amber-400 shrink-0" aria-label="PK" />
          )}
          {col.fk && (
            <Link2 className="w-3 h-3 text-sky-400 shrink-0" aria-label="FK" />
          )}
          {!col.pk && !col.fk && col.unique && (
            <span className="text-[9px] font-bold text-violet-400">UQ</span>
          )}
        </div>

        {/* Cell 2: Comment / Alias (shown first in 'both' and 'logical' modes) */}
        {viewMode !== 'physical' && (
          <div
            className={`px-2 py-1.5 truncate ${
              col.pk ? 'font-medium text-amber-100/95' : 'text-slate-200'
            }`}
          >
            {aliasText || (viewMode === 'logical' ? col.name : <span className="text-slate-600">-</span>)}
          </div>
        )}

        {/* Cell 3: Physical Column Name (shown second in 'both', or main in 'physical') */}
        {viewMode !== 'logical' && (
          <div
            className={`px-2 py-1.5 font-mono truncate ${
              col.pk ? 'font-semibold text-amber-200' : 'text-slate-100'
            }`}
          >
            {col.name}
          </div>
        )}

        {/* Cell 4: Oracle Data Type */}
        <div className="px-2 py-1.5 font-mono text-[10.5px] text-sky-300/90 truncate">
          {col.type}
        </div>

        {/* Cell 5: Not Null */}
        <div
          className={`px-1 py-1.5 text-center text-[9.5px] font-semibold ${
            col.notNull || col.pk ? 'text-rose-400' : 'text-slate-600'
          }`}
        >
          {col.notNull || col.pk ? 'NN' : ''}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`group/card relative min-w-[350px] max-w-[460px] rounded-lg bg-slate-900/95 border transition-all shadow-xl ${
        isRelationSource
          ? 'border-emerald-400 ring-2 ring-emerald-400/50'
          : isSelected
            ? 'border-sky-400 ring-2 ring-sky-500/40'
            : 'border-slate-700/80 hover:border-slate-500'
      } ${isDimmed ? 'opacity-35' : 'opacity-100'} ${
        relationTool ? 'cursor-crosshair' : ''
      }`}
    >
      {/* 4-Side Connection Handles (Top, Bottom, Left, Right) — shown cleanly on hover */}
      <Handle
        type="target"
        position={Position.Left}
        id="left-target"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left-source"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right-source"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="right-target"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="top-target"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="top-source"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom-source"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="bottom-target"
        className="!w-2.5 !h-2.5 !bg-sky-400 !border-slate-900 !opacity-0 group-hover/card:!opacity-90 transition-opacity"
      />

      {/* Table Header: Comment/Alias -> Physical Name (separated cells) */}
      <div
        className="rounded-t-[7px] px-2.5 py-2 flex items-center justify-between gap-2"
        style={{ backgroundColor: table.color }}
        title={table.comment || table.logicalName || table.name}
      >
        <div className="min-w-0 flex-1 flex items-center divide-x divide-white/25">
          {viewMode !== 'physical' && (
            <div className="pr-2.5 min-w-0 flex items-center gap-1.5">
              {table.comment && (
                <MessageSquareText className="w-3.5 h-3.5 text-white/85 shrink-0" />
              )}
              <span className="font-bold text-[12.5px] text-white truncate">
                {tableAlias || (viewMode === 'logical' ? table.name : '-')}
              </span>
            </div>
          )}
          {viewMode !== 'logical' && (
            <div className={`${viewMode === 'both' ? 'pl-2.5' : ''} min-w-0`}>
              <span className="font-mono font-semibold text-[12px] text-white/95 tracking-wide truncate block">
                {table.name}
              </span>
            </div>
          )}
        </div>

        {role === 'editor' && (
          <button
            type="button"
            title="컬럼 빠르게 추가"
            onClick={(e) => {
              e.stopPropagation();
              addColumn(table.id);
            }}
            className="nodrag p-1 rounded bg-black/20 hover:bg-black/35 text-white transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Column Grid Header Strip */}
      <div
        className={`grid ${gridTemplate} divide-x divide-slate-800/90 border-b border-slate-700/90 bg-slate-950/80 text-[9.5px] font-semibold text-slate-400 uppercase tracking-wider`}
      >
        <div className="px-1 py-1 text-center">KEY</div>
        {viewMode !== 'physical' && <div className="px-2 py-1">별칭 (Comment)</div>}
        {viewMode !== 'logical' && <div className="px-2 py-1">물리명</div>}
        <div className="px-2 py-1">타입</div>
        <div className="px-1 py-1 text-center">NN</div>
      </div>

      {/* PK Columns Section */}
      {pkCols.length > 0 && (
        <div className="bg-amber-500/[0.05] border-b-2 border-slate-700/90">
          {pkCols.map(renderColumnRow)}
        </div>
      )}

      {/* Non-PK Columns Section */}
      <div>
        {nonPkCols.length > 0 ? (
          nonPkCols.map(renderColumnRow)
        ) : pkCols.length === 0 ? (
          <div className="px-3 py-2 text-[11px] text-slate-500 italic">
            컬럼이 없습니다
          </div>
        ) : null}
      </div>

      {/* Footer summary */}
      {(table.indexes.length > 0 || (table.comment && table.comment !== table.logicalName)) && (
        <div className="px-2.5 py-1 border-t border-slate-800/90 bg-slate-950/60 rounded-b-[7px] flex items-center justify-between text-[10px] text-slate-400 gap-2">
          <span className="truncate">{table.comment || ''}</span>
          {table.indexes.length > 0 && (
            <span className="shrink-0 font-mono text-slate-500">
              IDX:{table.indexes.length}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

TableNode.displayName = 'TableNode';
