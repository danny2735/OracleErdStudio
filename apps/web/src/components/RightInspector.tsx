import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GitBranch,
  KeyRound,
  Layers,
  Lock,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useErdStore } from '../store/erdStore';
import {
  ORACLE_COMMON_TYPES,
  OnDeleteAction,
  RelationCardinality,
  TABLE_COLORS,
} from '../model/types';

interface RightInspectorProps {
  onClose?: () => void;
}

export function RightInspector({ onClose }: RightInspectorProps) {
  const doc = useErdStore((s) => s.doc);
  const selectedTableId = useErdStore((s) => s.selectedTableId);
  const selectedRelationId = useErdStore((s) => s.selectedRelationId);
  const role = useErdStore((s) => s.role);

  const updateTable = useErdStore((s) => s.updateTable);
  const deleteTable = useErdStore((s) => s.deleteTable);
  const addColumn = useErdStore((s) => s.addColumn);
  const updateColumn = useErdStore((s) => s.updateColumn);
  const deleteColumn = useErdStore((s) => s.deleteColumn);
  const moveColumn = useErdStore((s) => s.moveColumn);
  const addIndex = useErdStore((s) => s.addIndex);
  const deleteIndex = useErdStore((s) => s.deleteIndex);
  const updateRelation = useErdStore((s) => s.updateRelation);
  const deleteRelation = useErdStore((s) => s.deleteRelation);

  const [tab, setTab] = useState<'columns' | 'indexes'>('columns');
  const [newIdxName, setNewIdxName] = useState('');
  const [newIdxCols, setNewIdxCols] = useState<string[]>([]);
  const [newIdxUnique, setNewIdxUnique] = useState(false);

  const readOnly = role !== 'editor';

  const selectedTable = doc.tables.find((t) => t.id === selectedTableId);
  const selectedRelation = doc.relations.find((r) => r.id === selectedRelationId);

  if (!selectedTable && !selectedRelation) {
    return (
      <aside className="w-full h-full bg-slate-900/95 border-l border-slate-800 flex flex-col">
        {onClose && (
          <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300">속성 패널</span>
            <button
              type="button"
              onClick={onClose}
              title="우측 패널 숨기기"
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400">
          <Table2 className="w-10 h-10 text-slate-700 mb-3" />
          <p className="text-sm font-medium text-slate-300">테이블 또는 관계를 선택하세요</p>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            캔버스에서 테이블을 클릭하면 별칭/물리명, Oracle 타입, COMMENT ON 설명, 인덱스를 편집할 수 있습니다.
          </p>
        </div>
      </aside>
    );
  }

  // Relation Inspector
  if (selectedRelation) {
    const parent = doc.tables.find((t) => t.id === selectedRelation.parentTableId);
    const child = doc.tables.find((t) => t.id === selectedRelation.childTableId);

    return (
      <aside className="w-full h-full bg-slate-900/95 border-l border-slate-800 flex flex-col overflow-y-auto">
        <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-bold text-slate-100">관계 (FK) 속성</h2>
          </div>
          <div className="flex items-center gap-1">
            {!readOnly && (
              <button
                type="button"
                onClick={() => deleteRelation(selectedRelation.id)}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="w-3.5 h-3.5" /> 삭제
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="우측 패널 숨기기"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {readOnly && (
          <div className="mx-3.5 mt-3 px-3 py-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" /> 열람 전용 권한입니다.
          </div>
        )}

        <div className="p-4 space-y-4 text-xs">
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
            <div className="text-[11px] text-slate-500">연결 테이블</div>
            <div className="font-mono text-sky-300 font-semibold">
              {parent?.name || '?'} (부모 1) → {child?.name || '?'} (자식 N)
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">제약조건명 (Constraint Name)</label>
            <input
              type="text"
              disabled={readOnly}
              value={selectedRelation.name}
              onChange={(e) => updateRelation(selectedRelation.id, { name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100 outline-none focus:border-sky-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">관계 유형</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => updateRelation(selectedRelation.id, { identifying: true })}
                className={`py-2 rounded border font-medium transition-colors ${
                  selectedRelation.identifying
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                식별 관계 (실선 / PK)
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => updateRelation(selectedRelation.id, { identifying: false })}
                className={`py-2 rounded border font-medium transition-colors ${
                  !selectedRelation.identifying
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                비식별 관계 (점선 / FK)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">카디널리티</label>
              <select
                disabled={readOnly}
                value={selectedRelation.cardinality}
                onChange={(e) =>
                  updateRelation(selectedRelation.id, {
                    cardinality: e.target.value as RelationCardinality,
                  })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-100 outline-none"
              >
                <option value="1:N">1 : N (다대일)</option>
                <option value="1:1">1 : 1 (일대일)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">ON DELETE 옵션</label>
              <select
                disabled={readOnly}
                value={selectedRelation.onDelete}
                onChange={(e) =>
                  updateRelation(selectedRelation.id, {
                    onDelete: e.target.value as OnDeleteAction,
                  })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-100 outline-none"
              >
                <option value="NO ACTION">NO ACTION</option>
                <option value="CASCADE">ON DELETE CASCADE</option>
                <option value="SET NULL">ON DELETE SET NULL</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={selectedRelation.parentOptional}
                onChange={(e) =>
                  updateRelation(selectedRelation.id, { parentOptional: e.target.checked })
                }
              />
              부모 선택(0..1)
            </label>
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={selectedRelation.childOptional}
                onChange={(e) =>
                  updateRelation(selectedRelation.id, { childOptional: e.target.checked })
                }
              />
              자식 선택(0..N)
            </label>
          </div>

          <div>
            <div className="text-slate-400 mb-1.5">매핑 컬럼</div>
            <div className="rounded-lg bg-slate-950 border border-slate-800 divide-y divide-slate-800">
              {selectedRelation.parentColumnIds.map((pColId, idx) => {
                const pCol = parent?.columns.find((c) => c.id === pColId);
                const cCol = child?.columns.find((c) => c.id === selectedRelation.childColumnIds[idx]);
                return (
                  <div key={pColId} className="px-3 py-2 font-mono text-[11px] flex justify-between">
                    <span className="text-amber-300">{pCol?.name || '?'}</span>
                    <span className="text-slate-600">→</span>
                    <span className="text-sky-300">{cCol?.name || '?'}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // Table Inspector
  const tbl = selectedTable!;

  return (
    <aside className="w-full h-full bg-slate-900/95 border-l border-slate-800 flex flex-col">
      {/* Oracle type autocomplete datalist */}
      <datalist id="oracle-data-types">
        {ORACLE_COMMON_TYPES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      {/* Table Header & Meta */}
      <div className="p-3.5 border-b border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded" style={{ backgroundColor: tbl.color }} />
            <h2 className="text-sm font-bold text-slate-100">테이블 속성</h2>
          </div>
          <div className="flex items-center gap-1">
            {!readOnly && (
              <button
                type="button"
                onClick={() => deleteTable(tbl.id)}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="w-3.5 h-3.5" /> 삭제
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="우측 패널 숨기기"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {readOnly && (
          <div className="px-2.5 py-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0" /> 열람 전용 권한 — 수정할 수 없습니다.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-0.5">별칭 / 논리명 (Comment)</label>
            <input
              type="text"
              disabled={readOnly}
              value={tbl.logicalName}
              onChange={(e) => updateTable(tbl.id, { logicalName: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100 outline-none focus:border-sky-500 disabled:opacity-65"
            />
          </div>
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-0.5">물리명 (Table Name)</label>
            <input
              type="text"
              disabled={readOnly}
              value={tbl.name}
              onChange={(e) => updateTable(tbl.id, { name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100 outline-none focus:border-sky-500 disabled:opacity-65"
            />
          </div>
        </div>

        <div className="text-xs">
          <label className="block text-[10.5px] text-slate-400 mb-0.5">
            테이블 코멘트 (<code className="text-amber-300/90">COMMENT ON TABLE</code>)
          </label>
          <input
            type="text"
            disabled={readOnly}
            value={tbl.comment}
            onChange={(e) => updateTable(tbl.id, { comment: e.target.value })}
            placeholder="Oracle COMMENT ON TABLE에 반영될 설명"
            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100 outline-none focus:border-sky-500 disabled:opacity-65"
          />
        </div>

        {/* Color picker */}
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-[10.5px] text-slate-400">헤더 색상</span>
          <div className="flex items-center gap-1.5">
            {TABLE_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                disabled={readOnly}
                onClick={() => updateTable(tbl.id, { color: c.value })}
                className={`w-4 h-4 rounded-full transition-transform ${
                  tbl.color === c.value ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.value }}
                title={c.name}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Tabs: Columns vs Indexes */}
      <div className="flex border-b border-slate-800 px-3 pt-2 gap-1 text-xs">
        <button
          type="button"
          onClick={() => setTab('columns')}
          className={`px-3 py-1.5 rounded-t-md font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'columns'
              ? 'border-sky-400 text-sky-300 bg-slate-800/50'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" /> 컬럼 ({tbl.columns.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('indexes')}
          className={`px-3 py-1.5 rounded-t-md font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
            tab === 'indexes'
              ? 'border-sky-400 text-sky-300 bg-slate-800/50'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" /> 인덱스 ({tbl.indexes.length})
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {tab === 'columns' ? (
          <>
            {tbl.columns.map((col, idx) => (
              <div
                key={col.id}
                className="rounded-lg bg-slate-950/90 border border-slate-800 p-2.5 space-y-2 text-xs"
              >
                {/* Row 1: Comment/Alias -> Physical Name, Reorder & Delete */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    disabled={readOnly}
                    value={col.logicalName}
                    onChange={(e) => updateColumn(tbl.id, col.id, { logicalName: e.target.value })}
                    placeholder="별칭 (Comment)"
                    className="w-28 bg-slate-900 border border-slate-700/80 rounded px-2 py-1 text-[11.5px] text-slate-200 outline-none focus:border-sky-500 disabled:opacity-65"
                  />
                  <input
                    type="text"
                    disabled={readOnly}
                    value={col.name}
                    onChange={(e) => updateColumn(tbl.id, col.id, { name: e.target.value })}
                    placeholder="물리명"
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-700/80 rounded px-2 py-1 font-mono text-[11.5px] text-slate-100 outline-none focus:border-sky-500 disabled:opacity-65"
                  />
                  {!readOnly && (
                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveColumn(tbl.id, col.id, 'up')}
                        className="p-1 text-slate-500 hover:text-slate-200 disabled:opacity-25"
                        title="위로"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === tbl.columns.length - 1}
                        onClick={() => moveColumn(tbl.id, col.id, 'down')}
                        className="p-1 text-slate-500 hover:text-slate-200 disabled:opacity-25"
                        title="아래로"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteColumn(tbl.id, col.id)}
                        className="p-1 text-slate-500 hover:text-rose-400"
                        title="컬럼 삭제"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Row 2: Oracle Type & Default */}
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    list="oracle-data-types"
                    disabled={readOnly}
                    value={col.type}
                    onChange={(e) => updateColumn(tbl.id, col.id, { type: e.target.value })}
                    placeholder="VARCHAR2(100)"
                    className="bg-slate-900 border border-slate-700/80 rounded px-2 py-1 font-mono text-[11px] text-sky-300 outline-none focus:border-sky-500 disabled:opacity-65"
                  />
                  <input
                    type="text"
                    disabled={readOnly}
                    value={col.defaultValue}
                    onChange={(e) => updateColumn(tbl.id, col.id, { defaultValue: e.target.value })}
                    placeholder="DEFAULT (예: SYSDATE, 'Y')"
                    className="bg-slate-900 border border-slate-700/80 rounded px-2 py-1 font-mono text-[11px] text-slate-300 placeholder:text-slate-600 outline-none focus:border-sky-500 disabled:opacity-65"
                  />
                </div>

                {/* Row 3: Constraint flags */}
                <div className="flex items-center flex-wrap gap-2.5 text-[11px]">
                  <label className="flex items-center gap-1 cursor-pointer text-amber-300 font-medium">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={col.pk}
                      onChange={(e) => updateColumn(tbl.id, col.id, { pk: e.target.checked })}
                    />
                    PK
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-rose-300">
                    <input
                      type="checkbox"
                      disabled={readOnly || col.pk}
                      checked={col.notNull || col.pk}
                      onChange={(e) => updateColumn(tbl.id, col.id, { notNull: e.target.checked })}
                    />
                    NN
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-violet-300">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={col.unique}
                      onChange={(e) => updateColumn(tbl.id, col.id, { unique: e.target.checked })}
                    />
                    UQ
                  </label>
                  <label
                    className="flex items-center gap-1 cursor-pointer text-emerald-300"
                    title="GENERATED BY DEFAULT AS IDENTITY"
                  >
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={col.autoIncrement}
                      onChange={(e) =>
                        updateColumn(tbl.id, col.id, { autoIncrement: e.target.checked })
                      }
                    />
                    IDENTITY
                  </label>
                  {col.fk && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono text-[10px]">
                      FK
                    </span>
                  )}
                </div>

                {/* Row 4: Oracle Column Comment */}
                <input
                  type="text"
                  disabled={readOnly}
                  value={col.comment}
                  onChange={(e) => updateColumn(tbl.id, col.id, { comment: e.target.value })}
                  placeholder="COMMENT ON COLUMN 설명..."
                  className="w-full bg-slate-900/80 border border-slate-800 rounded px-2 py-1 text-[11px] text-slate-300 placeholder:text-slate-600 outline-none focus:border-amber-500/70 disabled:opacity-65"
                />
              </div>
            ))}

            {!readOnly && (
              <button
                type="button"
                onClick={() => addColumn(tbl.id)}
                className="w-full py-2 rounded-lg border border-dashed border-slate-700 hover:border-sky-500 text-slate-400 hover:text-sky-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> 컬럼 추가
              </button>
            )}
          </>
        ) : (
          <div className="space-y-3 text-xs">
            {tbl.indexes.map((ix) => (
              <div
                key={ix.id}
                className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-200 truncate">
                      {ix.name}
                    </span>
                    {ix.unique && (
                      <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
                        UNIQUE
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    ({ix.columns.join(', ')})
                  </div>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => deleteIndex(tbl.id, ix.id)}
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}

            {!readOnly && (
              <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2">
                <div className="font-semibold text-slate-300">새 인덱스 추가</div>
                <input
                  type="text"
                  value={newIdxName}
                  onChange={(e) => setNewIdxName(e.target.value)}
                  placeholder={`IX_${tbl.name}_01`}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-slate-100 outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {tbl.columns.map((c) => {
                    const checked = newIdxCols.includes(c.name);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setNewIdxCols((prev) =>
                            checked ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                          )
                        }
                        className={`px-2 py-0.5 rounded font-mono text-[10.5px] border ${
                          checked
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newIdxUnique}
                      onChange={(e) => setNewIdxUnique(e.target.checked)}
                    />
                    UNIQUE INDEX
                  </label>
                  <button
                    type="button"
                    disabled={newIdxCols.length === 0}
                    onClick={() => {
                      addIndex(tbl.id, {
                        name:
                          newIdxName.trim() ||
                          `${newIdxUnique ? 'UK' : 'IX'}_${tbl.name}_${newIdxCols[0]}`,
                        columns: newIdxCols,
                        unique: newIdxUnique,
                      });
                      setNewIdxName('');
                      setNewIdxCols([]);
                      setNewIdxUnique(false);
                    }}
                    className="px-3 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium disabled:opacity-40"
                  >
                    추가
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
