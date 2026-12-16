import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Connection,
  Controls,
  Edge,
  MiniMap,
  Node,
  NodeChange,
  ReactFlow,
  ReactFlowInstance,
} from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';
import { X } from 'lucide-react';
import { useErdStore } from '../store/erdStore';
import { TableNode, TableNodeData } from './TableNode';
import { RelationEdge, RelationEdgeData } from './RelationEdge';
import { routeAllRelations } from './edgeRouting';

const nodeTypes = { tableNode: TableNode };
const edgeTypes = { relationEdge: RelationEdge };

export interface CanvasHandle {
  fitView: () => void;
  focusTable: (tableId: string) => void;
  exportImage: (format: 'png' | 'svg') => Promise<void>;
}

interface ErdCanvasProps {
  canvasRef: React.MutableRefObject<CanvasHandle | null>;
}

export function ErdCanvas({ canvasRef }: ErdCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const rfInstance = useRef<ReactFlowInstance<Node<TableNodeData>, Edge<RelationEdgeData>> | null>(null);
  const [measuredDims, setMeasuredDims] = useState<
    Record<string, { width: number; height: number }>
  >({});

  const doc = useErdStore((s) => s.doc);
  const viewMode = useErdStore((s) => s.viewMode);
  const selectedTableId = useErdStore((s) => s.selectedTableId);
  const selectedRelationId = useErdStore((s) => s.selectedRelationId);
  const searchQuery = useErdStore((s) => s.searchQuery);
  const role = useErdStore((s) => s.role);
  const relationTool = useErdStore((s) => s.relationTool);

  const selectTable = useErdStore((s) => s.selectTable);
  const selectRelation = useErdStore((s) => s.selectRelation);
  const moveTable = useErdStore((s) => s.moveTable);
  const createRelation = useErdStore((s) => s.createRelation);
  const setRelationToolSource = useErdStore((s) => s.setRelationToolSource);
  const cancelRelationTool = useErdStore((s) => s.cancelRelationTool);
  const deleteTable = useErdStore((s) => s.deleteTable);
  const deleteRelation = useErdStore((s) => s.deleteRelation);
  const undo = useErdStore((s) => s.undo);
  const redo = useErdStore((s) => s.redo);
  const showToast = useErdStore((s) => s.showToast);

  // Expose imperative actions to parent (TopBar / Sidebar)
  useEffect(() => {
    canvasRef.current = {
      fitView: () => {
        rfInstance.current?.fitView({ padding: 0.16, duration: 300 });
      },
      focusTable: (tableId: string) => {
        const tbl = useErdStore.getState().doc.tables.find((t) => t.id === tableId);
        if (!tbl || !rfInstance.current) return;
        rfInstance.current.setCenter(tbl.x + 150, tbl.y + 120, { zoom: 1, duration: 350 });
      },
      exportImage: async (format) => {
        const el = wrapperRef.current?.querySelector('.react-flow__viewport') as HTMLElement | null;
        const container = wrapperRef.current;
        if (!container || !el) return;
        try {
          const dataUrl =
            format === 'png'
              ? await toPng(container, { backgroundColor: '#020617', pixelRatio: 2 })
              : await toSvg(container, { backgroundColor: '#020617' });
          const link = document.createElement('a');
          link.download = `${useErdStore.getState().doc.name || 'erd'}.${format}`;
          link.href = dataUrl;
          link.click();
          showToast('success', `ERD를 ${format.toUpperCase()} 이미지로 저장했습니다.`);
        } catch {
          showToast('error', '이미지 내보내기에 실패했습니다.');
        }
      },
    };
  }, [canvasRef, showToast]);

  // Global keyboard shortcuts (Undo / Redo / Escape / Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && useErdStore.getState().relationTool) {
        cancelRelationTool();
        return;
      }

      if (isEditingInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const st = useErdStore.getState();
        if (st.role !== 'editor') return;
        if (st.selectedRelationId) {
          deleteRelation(st.selectedRelationId);
        } else if (st.selectedTableId) {
          deleteTable(st.selectedTableId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, cancelRelationTool, deleteTable, deleteRelation]);

  const query = searchQuery.trim().toLowerCase();

  const nodes: Node<TableNodeData>[] = useMemo(() => {
    return doc.tables.map((table) => {
      const matches =
        !query ||
        table.name.toLowerCase().includes(query) ||
        table.logicalName.toLowerCase().includes(query) ||
        table.comment.toLowerCase().includes(query) ||
        table.columns.some(
          (c) =>
            c.name.toLowerCase().includes(query) ||
            c.logicalName.toLowerCase().includes(query) ||
            c.comment.toLowerCase().includes(query)
        );

      const measured = measuredDims[table.id];
      const fallbackHeight = Math.max(120, 86 + table.columns.length * 29);

      return {
        id: table.id,
        type: 'tableNode',
        position: { x: table.x, y: table.y },
        measured: measured ?? { width: 390, height: fallbackHeight },
        draggable: role === 'editor',
        data: {
          table,
          viewMode,
          isSelected: selectedTableId === table.id,
          isRelationSource: relationTool?.sourceTableId === table.id,
          isDimmed: Boolean(query) && !matches,
        },
      };
    });
  }, [doc.tables, viewMode, selectedTableId, relationTool?.sourceTableId, query, role, measuredDims]);

  const routedGeometries = useMemo(() => {
    return routeAllRelations(doc.tables, doc.relations, measuredDims);
  }, [doc.tables, doc.relations, measuredDims]);

  const edges: Edge<RelationEdgeData>[] = useMemo(() => {
    return doc.relations.map((rel) => {
      const routed = routedGeometries[rel.id];
      const startSide = routed?.startSide ?? 'right';
      const endSide = routed?.endSide ?? 'left';
      return {
        id: rel.id,
        source: rel.parentTableId,
        target: rel.childTableId,
        sourceHandle: `${startSide}-source`,
        targetHandle: `${endSide}-target`,
        type: 'relationEdge',
        data: {
          relation: rel,
          isSelected: selectedRelationId === rel.id,
          routed,
        },
      };
    });
  }, [doc.relations, routedGeometries, selectedRelationId]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      // Always track measured dimensions (for both Editor & Viewer) so MiniMap renders nodes accurately
      const dimUpdates: Record<string, { width: number; height: number }> = {};
      let hasDimUpdate = false;

      for (const ch of changes) {
        if (ch.type === 'dimensions' && ch.dimensions && ch.dimensions.width > 0 && ch.dimensions.height > 0) {
          dimUpdates[ch.id] = {
            width: Math.round(ch.dimensions.width),
            height: Math.round(ch.dimensions.height),
          };
          hasDimUpdate = true;
        } else if (role === 'editor' && ch.type === 'position' && ch.position) {
          moveTable(ch.id, ch.position.x, ch.position.y);
        }
      }

      if (hasDimUpdate) {
        setMeasuredDims((prev) => {
          let changed = false;
          for (const [id, d] of Object.entries(dimUpdates)) {
            if (!prev[id] || prev[id].width !== d.width || prev[id].height !== d.height) {
              changed = true;
              break;
            }
          }
          return changed ? { ...prev, ...dimUpdates } : prev;
        });
      }
    },
    [moveTable, role]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (role !== 'editor' || !connection.source || !connection.target) return;
      createRelation(connection.source, connection.target, false, '1:N');
    },
    [createRelation, role]
  );

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      if (relationTool) {
        if (!relationTool.sourceTableId) {
          setRelationToolSource(node.id);
        } else {
          createRelation(
            relationTool.sourceTableId,
            node.id,
            relationTool.identifying,
            relationTool.cardinality
          );
        }
        return;
      }
      selectTable(node.id);
    },
    [relationTool, setRelationToolSource, createRelation, selectTable]
  );

  const handleEdgeClick = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      selectRelation(edge.id);
    },
    [selectRelation]
  );

  const handlePaneClick = useCallback(() => {
    if (relationTool) {
      cancelRelationTool();
    } else {
      selectTable(null);
    }
  }, [relationTool, cancelRelationTool, selectTable]);

  return (
    <div ref={wrapperRef} className="relative flex-1 h-full bg-slate-950">
      {/* Crow's Foot SVG Markers */}
      <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
        <defs>
          {/* Start (Parent 1 side): Mandatory One (||) */}
          <marker
            id="crows-one"
            viewBox="0 0 16 16"
            refX="2"
            refY="8"
            markerWidth="14"
            markerHeight="14"
            orient="auto-start-reverse"
          >
            <line x1="6" y1="3" x2="6" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
            <line x1="10" y1="3" x2="10" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
          </marker>

          {/* Start (Parent 0..1 side): Optional One (|O) */}
          <marker
            id="crows-zero-one"
            viewBox="0 0 20 16"
            refX="2"
            refY="8"
            markerWidth="16"
            markerHeight="14"
            orient="auto-start-reverse"
          >
            <line x1="5" y1="3" x2="5" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
            <circle cx="12" cy="8" r="3.5" fill="#020617" stroke="#94a3b8" strokeWidth="1.8" />
          </marker>

          {/* End (Child 1:1 Mandatory): || */}
          <marker
            id="crows-one-end"
            viewBox="0 0 16 16"
            refX="14"
            refY="8"
            markerWidth="14"
            markerHeight="14"
            orient="auto"
          >
            <line x1="6" y1="3" x2="6" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
            <line x1="10" y1="3" x2="10" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
          </marker>

          {/* End (Child 0..1): O| */}
          <marker
            id="crows-zero-one-end"
            viewBox="0 0 20 16"
            refX="18"
            refY="8"
            markerWidth="16"
            markerHeight="14"
            orient="auto"
          >
            <circle cx="7" cy="8" r="3.5" fill="#020617" stroke="#94a3b8" strokeWidth="1.8" />
            <line x1="14" y1="3" x2="14" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
          </marker>

          {/* End (Child 1..N Crow's Foot): |< */}
          <marker
            id="crows-many-end"
            viewBox="0 0 20 16"
            refX="18"
            refY="8"
            markerWidth="16"
            markerHeight="14"
            orient="auto"
          >
            <line x1="5" y1="3" x2="5" y2="13" stroke="#94a3b8" strokeWidth="1.8" />
            <path d="M 18 2 L 8 8 L 18 14" fill="none" stroke="#94a3b8" strokeWidth="1.8" />
          </marker>

          {/* End (Child 0..N Crow's Foot): O< */}
          <marker
            id="crows-zero-many-end"
            viewBox="0 0 24 16"
            refX="22"
            refY="8"
            markerWidth="18"
            markerHeight="14"
            orient="auto"
          >
            <circle cx="6" cy="8" r="3.5" fill="#020617" stroke="#94a3b8" strokeWidth="1.8" />
            <path d="M 22 2 L 12 8 L 22 14" fill="none" stroke="#94a3b8" strokeWidth="1.8" />
          </marker>
        </defs>
      </svg>

      {/* Relation creation helper banner */}
      {relationTool && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2 rounded-2xl sm:rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-[11px] sm:text-xs font-medium shadow-lg backdrop-blur max-w-[92vw]">
          <span className="truncate sm:whitespace-normal">
            {relationTool.identifying ? '식별(실선)' : '비식별(점선)'} {relationTool.cardinality}:{' '}
            <strong>
              {!relationTool.sourceTableId
                ? '1단계 — 부모(1) 테이블 선택'
                : '2단계 — 자식(N) 테이블 선택'}
            </strong>
          </span>
          <button
            type="button"
            onClick={cancelRelationTool}
            className="p-0.5 rounded-full hover:bg-emerald-500/30 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Viewer mode watermark pill */}
      {role === 'viewer' && (
        <div className="absolute top-3 right-3 z-20 px-2.5 sm:px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10.5px] sm:text-xs font-medium max-w-[90vw] truncate">
          열람 전용 (Viewer)
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={(inst) => {
          rfInstance.current = inst;
        }}
        onNodesChange={handleNodesChange}
        onConnect={handleConnect}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onPaneClick={handlePaneClick}
        nodesConnectable={role === 'editor'}
        nodesDraggable={role === 'editor'}
        elevateEdgesOnSelect
        fitView
        fitViewOptions={{ padding: 0.16 }}
        minZoom={0.15}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#1e293b" />
        <Controls />
        <MiniMap
          className="hidden sm:block"
          pannable
          zoomable
          bgColor="#0f172a"
          nodeBorderRadius={4}
          nodeStrokeWidth={2}
          nodeStrokeColor="#e2e8f0"
          nodeColor={(n) => (n.data as TableNodeData)?.table?.color || '#38bdf8'}
          maskColor="rgba(2, 6, 23, 0.65)"
        />
      </ReactFlow>
    </div>
  );
}
