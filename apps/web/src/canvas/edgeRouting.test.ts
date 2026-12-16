import { describe, it, expect } from 'vitest';
import { routeAllRelations, segmentIntersectsRect, Rect } from './edgeRouting';
import { ErdRelation, ErdTable } from '../model/types';

function makeTable(id: string, x: number, y: number): ErdTable {
  return {
    id,
    name: id,
    logicalName: id,
    comment: '',
    color: '#0284c7',
    x,
    y,
    columns: [
      {
        id: `${id}_pk`,
        name: 'ID',
        logicalName: 'ID',
        type: 'NUMBER',
        pk: true,
        fk: false,
        notNull: true,
        unique: false,
        autoIncrement: false,
        defaultValue: '',
        comment: '',
      },
    ],
    indexes: [],
  };
}

function makeRel(id: string, parentTableId: string, childTableId: string): ErdRelation {
  return {
    id,
    name: id,
    parentTableId,
    childTableId,
    parentColumnIds: [`${parentTableId}_pk`],
    childColumnIds: [`${childTableId}_pk`],
    identifying: false,
    cardinality: '1:N',
    parentOptional: false,
    childOptional: true,
    onDelete: 'NO ACTION',
  };
}

describe('Smart 4-Side Obstacle-Avoiding Edge Router', () => {
  it('routes around an intermediate blocking table so the line is never hidden behind it', () => {
    // Reproduces the exact user screenshot scenario:
    // TB_USER on left, TB_PRODUCT blocking in the middle, TB_ORDER on upper right
    const tables = [
      makeTable('TB_USER', 0, 200),
      makeTable('TB_PRODUCT', 320, 220),
      makeTable('TB_ORDER', 480, 0),
    ];
    const dims = {
      TB_USER: { width: 260, height: 180 },
      TB_PRODUCT: { width: 320, height: 180 },
      TB_ORDER: { width: 320, height: 180 },
    };
    const rels = [makeRel('rel_user_order', 'TB_USER', 'TB_ORDER')];

    const routed = routeAllRelations(tables, rels, dims);
    const geom = routed['rel_user_order'];
    expect(geom).toBeDefined();

    const productRect: Rect = { id: 'TB_PRODUCT', x: 320, y: 220, w: 320, h: 180 };
    for (let i = 0; i < geom.points.length - 1; i++) {
      expect(segmentIntersectsRect(geom.points[i], geom.points[i + 1], productRect)).toBe(false);
    }
  });

  it('spreads anchor points apart when multiple edges attach to the same side of a table', () => {
    const tables = [
      makeTable('TB_ORDER', 100, 50),
      makeTable('TB_PRODUCT', 100, 320),
      makeTable('TB_ORDER_ITEM', 640, 180),
    ];
    const dims = {
      TB_ORDER: { width: 300, height: 180 },
      TB_PRODUCT: { width: 300, height: 180 },
      TB_ORDER_ITEM: { width: 300, height: 220 },
    };
    const rels = [
      makeRel('rel_order_item', 'TB_ORDER', 'TB_ORDER_ITEM'),
      makeRel('rel_product_item', 'TB_PRODUCT', 'TB_ORDER_ITEM'),
    ];

    const routed = routeAllRelations(tables, rels, dims);
    const end1 = routed['rel_order_item'].points.at(-1)!;
    const end2 = routed['rel_product_item'].points.at(-1)!;

    const separation = Math.hypot(end2.x - end1.x, end2.y - end1.y);
    expect(separation).toBeGreaterThanOrEqual(24);
  });

  it('automatically uses top/bottom anchors when tables are stacked vertically', () => {
    const tables = [
      makeTable('TB_PARENT', 200, 40),
      makeTable('TB_CHILD', 220, 380),
    ];
    const dims = {
      TB_PARENT: { width: 320, height: 160 },
      TB_CHILD: { width: 320, height: 160 },
    };
    const rels = [makeRel('rel_vert', 'TB_PARENT', 'TB_CHILD')];

    const routed = routeAllRelations(tables, rels, dims);
    expect(routed['rel_vert'].startSide).toBe('bottom');
    expect(routed['rel_vert'].endSide).toBe('top');
  });
});
