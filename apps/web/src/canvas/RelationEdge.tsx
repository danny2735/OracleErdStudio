import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  EdgeProps,
  getSmoothStepPath,
} from '@xyflow/react';
import { ErdRelation } from '../model/types';

export interface RelationEdgeData extends Record<string, unknown> {
  relation: ErdRelation;
  isSelected: boolean;
}

export function RelationEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  const edgeData = data as RelationEdgeData | undefined;
  const rel = edgeData?.relation;
  const isSelected = Boolean(edgeData?.isSelected);

  const isSelfLoop = source === target;

  let edgePath: string;
  let labelX: number;
  let labelY: number;

  if (isSelfLoop) {
    // Draw a neat loop on the right side for self-referencing FK (e.g. DEPT -> PARENT_DEPT)
    const loopW = 55;
    const loopH = 55;
    edgePath = `M ${sourceX} ${sourceY - 12} L ${sourceX + loopW} ${sourceY - 12} L ${sourceX + loopW} ${sourceY + loopH} L ${sourceX} ${sourceY + loopH}`;
    labelX = sourceX + loopW;
    labelY = sourceY + 22;
  } else {
    [edgePath, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 10,
      offset: 28,
    });
  }

  const identifying = rel?.identifying ?? false;
  const strokeColor = isSelected
    ? '#38bdf8'
    : identifying
      ? '#f59e0b'
      : '#94a3b8';

  const startMarkerId = rel?.parentOptional ? 'url(#crows-zero-one)' : 'url(#crows-one)';
  const endMarkerId =
    rel?.cardinality === '1:1'
      ? rel?.childOptional
        ? 'url(#crows-zero-one-end)'
        : 'url(#crows-one-end)'
      : rel?.childOptional
        ? 'url(#crows-zero-many-end)'
        : 'url(#crows-many-end)';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={startMarkerId}
        markerEnd={endMarkerId}
        style={{
          stroke: strokeColor,
          strokeWidth: isSelected ? 2.4 : 1.75,
          strokeDasharray: identifying ? undefined : '6 4',
        }}
      />
      {rel && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-all select-none ${
              isSelected
                ? 'bg-sky-500/25 border-sky-400 text-sky-200 shadow-md'
                : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:border-sky-400/70'
            }`}
            title={`${rel.name} (${identifying ? '식별' : '비식별'} ${rel.cardinality}, ON DELETE ${rel.onDelete})`}
          >
            <span>{rel.cardinality}</span>
            {rel.onDelete !== 'NO ACTION' && (
              <span className="ml-1 text-[9px] text-amber-300">
                {rel.onDelete === 'CASCADE' ? 'DEL:C' : 'DEL:N'}
              </span>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
