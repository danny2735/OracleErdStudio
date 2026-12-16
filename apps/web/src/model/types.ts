export type ViewMode = 'both' | 'physical' | 'logical';
export type UserRole = 'editor' | 'viewer';
export type OnDeleteAction = 'NO ACTION' | 'CASCADE' | 'SET NULL';
export type RelationCardinality = '1:1' | '1:N';

export interface ErdColumn {
  id: string;
  name: string;
  logicalName: string;
  type: string;
  pk: boolean;
  fk: boolean;
  notNull: boolean;
  unique: boolean;
  autoIncrement: boolean;
  defaultValue: string;
  comment: string;
  checkExpr?: string;
}

export interface ErdIndex {
  id: string;
  name: string;
  columns: string[];
  unique: boolean;
}

export interface ErdTable {
  id: string;
  name: string;
  logicalName: string;
  comment: string;
  schema?: string;
  color: string;
  x: number;
  y: number;
  columns: ErdColumn[];
  indexes: ErdIndex[];
}

export interface ErdRelation {
  id: string;
  name: string;
  parentTableId: string;
  childTableId: string;
  parentColumnIds: string[];
  childColumnIds: string[];
  identifying: boolean;
  cardinality: RelationCardinality;
  parentOptional: boolean;
  childOptional: boolean;
  onDelete: OnDeleteAction;
}

export interface ErdDocument {
  version: '1.0';
  id: string;
  name: string;
  schema: string;
  tables: ErdTable[];
  relations: ErdRelation[];
  updatedAt: string;
}

export const TABLE_COLORS = [
  { name: 'Sky', value: '#0284c7' },
  { name: 'Indigo', value: '#4f46e5' },
  { name: 'Emerald', value: '#059669' },
  { name: 'Amber', value: '#d97706' },
  { name: 'Rose', value: '#e11d48' },
  { name: 'Violet', value: '#7c3aed' },
  { name: 'Teal', value: '#0d9488' },
  { name: 'Slate', value: '#475569' },
] as const;

export const ORACLE_COMMON_TYPES = [
  'NUMBER',
  'NUMBER(10)',
  'NUMBER(19)',
  'NUMBER(15, 2)',
  'VARCHAR2(50)',
  'VARCHAR2(100)',
  'VARCHAR2(255)',
  'VARCHAR2(4000)',
  'NVARCHAR2(100)',
  'CHAR(1)',
  'DATE',
  'TIMESTAMP',
  'TIMESTAMP(6)',
  'CLOB',
  'BLOB',
  'RAW(16)',
] as const;

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
