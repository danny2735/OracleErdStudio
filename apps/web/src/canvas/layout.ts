import dagre from 'dagre';
import { ErdRelation, ErdTable } from '../model/types';

export function computeAutoLayout(
  tables: ErdTable[],
  relations: ErdRelation[],
  direction: 'LR' | 'TB' = 'LR'
): ErdTable[] {
  if (tables.length === 0) return tables;

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: 80,
    ranksep: 130,
    marginx: 40,
    marginy: 40,
  });

  const dims = new Map<string, { w: number; h: number }>();

  for (const tbl of tables) {
    const w = 410;
    const h = Math.max(135, 86 + tbl.columns.length * 29 + 24);
    dims.set(tbl.id, { w, h });
    g.setNode(tbl.id, { width: w, height: h });
  }

  for (const rel of relations) {
    if (rel.parentTableId !== rel.childTableId) {
      g.setEdge(rel.parentTableId, rel.childTableId);
    }
  }

  dagre.layout(g);

  return tables.map((tbl) => {
    const pos = g.node(tbl.id);
    const dim = dims.get(tbl.id)!;
    if (!pos) return tbl;
    return {
      ...tbl,
      x: Math.round(pos.x - dim.w / 2),
      y: Math.round(pos.y - dim.h / 2),
    };
  });
}
