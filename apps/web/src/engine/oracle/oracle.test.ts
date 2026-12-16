import { describe, it, expect } from 'vitest';
import { parseOracleDDL, splitOracleStatements } from './parser';
import { exportOracleDDL } from './exporter';
import { SAMPLE_ORACLE_DDL, SAMPLE_ORACLE_DOCUMENT } from '../../model/sampleData';

describe('Oracle DDL Parser & Exporter', () => {
  it('splits statements ignoring semicolons inside comments and quoted strings', () => {
    const sql = `
      -- comment with ; semicolon
      CREATE TABLE T1 (ID NUMBER PRIMARY KEY, NOTE VARCHAR2(50) DEFAULT 'a;b');
      /* block comment ; */
      COMMENT ON COLUMN T1.NOTE IS '세미콜론; 포함 ''따옴표'' 테스트';
    `;
    const stmts = splitOracleStatements(sql);
    expect(stmts).toHaveLength(2);
    expect(stmts[1]).toContain("'세미콜론; 포함 ''따옴표'' 테스트'");
  });

  it('parses SAMPLE_ORACLE_DDL with COMMENT ON TABLE/COLUMN, ALTER TABLE PK/FK, STORAGE clauses, and indexes', () => {
    const res = parseOracleDDL(SAMPLE_ORACLE_DDL);

    expect(res.schema).toBe('SHOP');
    expect(res.tables).toHaveLength(2);
    expect(res.relations).toHaveLength(2);
    expect(res.stats.commentsCount).toBe(14);
    expect(res.warnings).toHaveLength(0);

    const dept = res.tables.find((t) => t.name === 'TB_DEPT')!;
    expect(dept.comment).toBe('부서 마스터');
    expect(dept.logicalName).toBe('부서 마스터');
    expect(dept.columns.find((c) => c.name === 'DEPT_CD')?.pk).toBe(true);
    expect(dept.columns.find((c) => c.name === 'DEPT_CD')?.type).toBe('VARCHAR2(20 BYTE)');
    expect(dept.columns.find((c) => c.name === 'DEPT_NM')?.comment).toBe('부서명');
    expect(dept.columns.find((c) => c.name === 'USE_YN')?.defaultValue).toBe("'Y'");

    const emp = res.tables.find((t) => t.name === 'TB_EMP')!;
    expect(emp.comment).toBe('사원 정보');
    expect(emp.columns.find((c) => c.name === 'EMP_NO')?.autoIncrement).toBe(true);
    expect(emp.columns.find((c) => c.name === 'EMP_NO')?.pk).toBe(true);
    expect(emp.columns.find((c) => c.name === 'DEPT_CD')?.fk).toBe(true);
    expect(emp.columns.find((c) => c.name === 'MEMO')?.comment).toBe("비고 ('특이사항' 기록)");
    expect(emp.indexes.length).toBeGreaterThanOrEqual(2);

    const empDeptRel = res.relations.find((r) => r.name === 'FK_TB_EMP_DEPT')!;
    expect(empDeptRel.onDelete).toBe('CASCADE');
    expect(empDeptRel.identifying).toBe(false);

    const selfRel = res.relations.find((r) => r.name === 'FK_TB_DEPT_PARENT')!;
    expect(selfRel.parentTableId).toBe(dept.id);
    expect(selfRel.childTableId).toBe(dept.id);
    expect(selfRel.onDelete).toBe('SET NULL');
  });

  it('supports composite PK/FK identifying relationships and round-trip export -> import', () => {
    const ddl = exportOracleDDL(SAMPLE_ORACLE_DOCUMENT, {
      includeComments: true,
      separateConstraints: true,
      includeIndexes: true,
      includeSchema: true,
    });

    expect(ddl).toContain("COMMENT ON TABLE SHOP.TB_USER IS '서비스 가입 회원 마스터 테이블';");
    expect(ddl).toContain("COMMENT ON COLUMN SHOP.TB_USER.STATUS_CD IS 'A:활성, S:정지, W:탈퇴';");
    expect(ddl).toContain('ALTER TABLE SHOP.TB_ORDER_ITEM ADD CONSTRAINT PK_TB_ORDER_ITEM PRIMARY KEY (ORDER_ID, ITEM_SEQ);');
    expect(ddl).toContain('ON DELETE CASCADE;');

    const reparsed = parseOracleDDL(ddl);
    expect(reparsed.tables).toHaveLength(SAMPLE_ORACLE_DOCUMENT.tables.length);
    expect(reparsed.relations).toHaveLength(SAMPLE_ORACLE_DOCUMENT.relations.length);

    const orderItem = reparsed.tables.find((t) => t.name === 'TB_ORDER_ITEM')!;
    expect(orderItem.columns.filter((c) => c.pk).map((c) => c.name)).toEqual(['ORDER_ID', 'ITEM_SEQ']);

    const identifyingRel = reparsed.relations.find((r) => r.name === 'FK_TB_ORDER_ITEM_ORDER')!;
    expect(identifyingRel.identifying).toBe(true);
    expect(identifyingRel.onDelete).toBe('CASCADE');
  });

  it('handles Oracle q-quote literals and multi-word types like TIMESTAMP WITH TIME ZONE', () => {
    const sql = `
      CREATE TABLE LOG_AUDIT (
        AUDIT_ID NUMBER(19) PRIMARY KEY,
        CREATED_AT TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
        DURATION INTERVAL DAY(2) TO SECOND(6)
      );
      COMMENT ON TABLE LOG_AUDIT IS q'[감사 로그 ('보안' 필수)]';
      COMMENT ON COLUMN LOG_AUDIT.CREATED_AT IS '생성 일시';
    `;
    const res = parseOracleDDL(sql);
    expect(res.tables).toHaveLength(1);
    const tbl = res.tables[0];
    expect(tbl.comment).toBe("감사 로그 ('보안' 필수)");
    expect(tbl.columns[1].type).toBe('TIMESTAMP(6) WITH TIME ZONE');
    expect(tbl.columns[2].type).toBe('INTERVAL DAY(2) TO SECOND(6)');
  });

  it('supports incremental multi-file import: new table FK referencing existing table and standalone comments', () => {
    // File 1: TB_DEPT
    const file1 = parseOracleDDL(`
      CREATE TABLE TB_DEPT (
        DEPT_CD VARCHAR2(20) PRIMARY KEY,
        DEPT_NM VARCHAR2(100) NOT NULL
      );
    `);
    expect(file1.tables).toHaveLength(1);

    // File 2: TB_EMP in a separate SQL file referencing existing TB_DEPT
    const file2 = parseOracleDDL(
      `
      CREATE TABLE TB_EMP (
        EMP_NO NUMBER(10) PRIMARY KEY,
        DEPT_CD VARCHAR2(20) NOT NULL,
        CONSTRAINT FK_EMP_DEPT FOREIGN KEY (DEPT_CD) REFERENCES TB_DEPT (DEPT_CD)
      );
      COMMENT ON TABLE TB_DEPT IS '부서';
      COMMENT ON COLUMN TB_DEPT.DEPT_NM IS '부서명';
    `,
      { existingTables: file1.tables }
    );

    expect(file2.tables).toHaveLength(1);
    expect(file2.tables[0].name).toBe('TB_EMP');
    expect(file2.relations).toHaveLength(1);
    expect(file2.relations[0].parentTableId).toBe(file1.tables[0].id);
    expect(file2.relations[0].childTableId).toBe(file2.tables[0].id);
    expect(file2.updatedExistingTables).toHaveLength(1);
    expect(file2.updatedExistingTables[0].comment).toBe('부서');
    expect(file2.updatedExistingTables[0].columns[1].comment).toBe('부서명');
    expect(file2.warnings).toHaveLength(0);
  });
});
