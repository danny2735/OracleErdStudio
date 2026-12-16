import { describe, it, expect } from 'vitest';
import { mergeErdDocuments } from './mergeErd';
import { SAMPLE_ORACLE_DOCUMENT } from '../model/sampleData';
import { ErdDocument, ErdTable } from '../model/types';

function clone(doc: ErdDocument): ErdDocument {
  return JSON.parse(JSON.stringify(doc)) as ErdDocument;
}

function makeExtraTable(id: string, name: string, logicalName: string): ErdTable {
  return {
    id,
    name,
    logicalName,
    comment: `${logicalName} 테이블`,
    color: '#7c3aed',
    x: 400,
    y: 500,
    columns: [
      {
        id: `${id}_pk`,
        name: `${name}_ID`,
        logicalName: '식별자',
        type: 'NUMBER(19)',
        pk: true,
        fk: false,
        notNull: true,
        unique: false,
        autoIncrement: true,
        defaultValue: '',
        comment: 'PK',
      },
    ],
    indexes: [],
  };
}

describe('3-Way Structural ERD Merger', () => {
  it('preserves BOTH User A and User B newly added tables without overwriting either', () => {
    const base = clone(SAMPLE_ORACLE_DOCUMENT);
    const localA = clone(base);
    const remoteB = clone(base);

    // A adds TB_PAYMENT, B adds TB_AUDIT simultaneously
    localA.tables.push(makeExtraTable('tbl_pay', 'TB_PAYMENT', '결제'));
    remoteB.tables.push(makeExtraTable('tbl_audit', 'TB_AUDIT', '감사로그'));

    const { merged, summary } = mergeErdDocuments(base, localA, remoteB);

    const names = merged.tables.map((t) => t.name);
    expect(names).toContain('TB_PAYMENT');
    expect(names).toContain('TB_AUDIT');
    expect(merged.tables).toHaveLength(base.tables.length + 2);
    expect(summary.remoteTablesAdded).toBe(1);
    expect(summary.hadBothSideChanges).toBe(true);
  });

  it('merges concurrent edits to DIFFERENT columns inside the SAME table seamlessly', () => {
    const base = clone(SAMPLE_ORACLE_DOCUMENT);
    const localA = clone(base);
    const remoteB = clone(base);

    // User A edits TB_USER.EMAIL comment and adds a new column PHONE_NO
    const userA = localA.tables.find((t) => t.id === 'tbl_users')!;
    userA.columns.find((c) => c.id === 'col_u_email')!.comment = 'A가 수정한 이메일 설명';
    userA.columns.push({
      id: 'col_u_phone',
      name: 'PHONE_NO',
      logicalName: '전화번호',
      type: 'VARCHAR2(20)',
      pk: false,
      fk: false,
      notNull: false,
      unique: false,
      autoIncrement: false,
      defaultValue: '',
      comment: '휴대전화',
    });

    // User B moves TB_USER position and edits TB_USER.USER_NM type + adds GRADE_CD
    const userB = remoteB.tables.find((t) => t.id === 'tbl_users')!;
    userB.x = 220;
    userB.y = 140;
    userB.columns.find((c) => c.id === 'col_u_name')!.type = 'VARCHAR2(120)';
    userB.columns.push({
      id: 'col_u_grade',
      name: 'GRADE_CD',
      logicalName: '회원등급',
      type: 'VARCHAR2(10)',
      pk: false,
      fk: false,
      notNull: true,
      unique: false,
      autoIncrement: false,
      defaultValue: "'BRONZE'",
      comment: '등급코드',
    });

    const { merged } = mergeErdDocuments(base, localA, remoteB);
    const mergedUser = merged.tables.find((t) => t.id === 'tbl_users')!;

    // B's position & column edit & new column preserved
    expect(mergedUser.x).toBe(220);
    expect(mergedUser.y).toBe(140);
    expect(mergedUser.columns.find((c) => c.id === 'col_u_name')?.type).toBe('VARCHAR2(120)');
    expect(mergedUser.columns.some((c) => c.id === 'col_u_grade')).toBe(true);

    // A's comment edit & new column preserved
    expect(mergedUser.columns.find((c) => c.id === 'col_u_email')?.comment).toBe('A가 수정한 이메일 설명');
    expect(mergedUser.columns.some((c) => c.id === 'col_u_phone')).toBe(true);
  });

  it('respects deletions on unchanged items while preserving edits if the other side modified it', () => {
    const base = clone(SAMPLE_ORACLE_DOCUMENT);
    const localA = clone(base);
    const remoteB = clone(base);

    // B deletes TB_PRODUCT (A did not touch TB_PRODUCT), while A edits TB_USER
    remoteB.tables = remoteB.tables.filter((t) => t.id !== 'tbl_products');
    remoteB.relations = remoteB.relations.filter((r) => r.parentTableId !== 'tbl_products');
    localA.tables.find((t) => t.id === 'tbl_users')!.logicalName = '서비스회원';

    const { merged } = mergeErdDocuments(base, localA, remoteB);
    expect(merged.tables.some((t) => t.id === 'tbl_products')).toBe(false);
    expect(merged.relations.some((r) => r.parentTableId === 'tbl_products')).toBe(false);
    expect(merged.tables.find((t) => t.id === 'tbl_users')?.logicalName).toBe('서비스회원');
  });

  it('keeps remote table if local deleted it while remote concurrently edited it', () => {
    const base = clone(SAMPLE_ORACLE_DOCUMENT);
    const localA = clone(base);
    const remoteB = clone(base);

    localA.tables = localA.tables.filter((t) => t.id !== 'tbl_products');
    remoteB.tables.find((t) => t.id === 'tbl_products')!.comment = 'B가 중요 정보 추가';

    const { merged } = mergeErdDocuments(base, localA, remoteB);
    const prod = merged.tables.find((t) => t.id === 'tbl_products');
    expect(prod).toBeDefined();
    expect(prod?.comment).toBe('B가 중요 정보 추가');
  });
});
