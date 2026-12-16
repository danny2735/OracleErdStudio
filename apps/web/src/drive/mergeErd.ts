import {
  ErdColumn,
  ErdDocument,
  ErdIndex,
  ErdRelation,
  ErdTable,
} from '../model/types';

export interface MergeSummary {
  remoteTablesAdded: number;
  remoteTablesUpdated: number;
  remoteTablesDeleted: number;
  hadBothSideChanges: boolean;
}

export interface MergeErdResult {
  merged: ErdDocument;
  summary: MergeSummary;
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * 3-Way primitive/value field merge.
 * - Only local changed  -> keep local
 * - Only remote changed -> take remote
 * - Neither changed     -> keep remote/base
 * - Both changed to different values -> preserve local (active editor's input)
 */
function mergeField<T>(baseVal: T, localVal: T, remoteVal: T): T {
  const localChanged = !deepEqual(localVal, baseVal);
  const remoteChanged = !deepEqual(remoteVal, baseVal);
  if (localChanged && !remoteChanged) return localVal;
  if (!localChanged && remoteChanged) return remoteVal;
  if (!localChanged && !remoteChanged) return remoteVal;
  return localVal;
}

function mergeColumn(base: ErdColumn, local: ErdColumn, remote: ErdColumn): ErdColumn {
  return {
    id: local.id,
    name: mergeField(base.name, local.name, remote.name),
    logicalName: mergeField(base.logicalName, local.logicalName, remote.logicalName),
    type: mergeField(base.type, local.type, remote.type),
    pk: mergeField(base.pk, local.pk, remote.pk),
    fk: mergeField(base.fk, local.fk, remote.fk),
    notNull: mergeField(base.notNull, local.notNull, remote.notNull),
    unique: mergeField(base.unique, local.unique, remote.unique),
    autoIncrement: mergeField(base.autoIncrement, local.autoIncrement, remote.autoIncrement),
    defaultValue: mergeField(base.defaultValue, local.defaultValue, remote.defaultValue),
    comment: mergeField(base.comment, local.comment, remote.comment),
    checkExpr: mergeField(base.checkExpr, local.checkExpr, remote.checkExpr),
  };
}

function mergeIndex(base: ErdIndex, local: ErdIndex, remote: ErdIndex): ErdIndex {
  return {
    id: local.id,
    name: mergeField(base.name, local.name, remote.name),
    columns: mergeField(base.columns, local.columns, remote.columns),
    unique: mergeField(base.unique, local.unique, remote.unique),
  };
}

function mergeRelation(base: ErdRelation, local: ErdRelation, remote: ErdRelation): ErdRelation {
  return {
    id: local.id,
    name: mergeField(base.name, local.name, remote.name),
    parentTableId: mergeField(base.parentTableId, local.parentTableId, remote.parentTableId),
    childTableId: mergeField(base.childTableId, local.childTableId, remote.childTableId),
    parentColumnIds: mergeField(base.parentColumnIds, local.parentColumnIds, remote.parentColumnIds),
    childColumnIds: mergeField(base.childColumnIds, local.childColumnIds, remote.childColumnIds),
    identifying: mergeField(base.identifying, local.identifying, remote.identifying),
    cardinality: mergeField(base.cardinality, local.cardinality, remote.cardinality),
    parentOptional: mergeField(base.parentOptional, local.parentOptional, remote.parentOptional),
    childOptional: mergeField(base.childOptional, local.childOptional, remote.childOptional),
    onDelete: mergeField(base.onDelete, local.onDelete, remote.onDelete),
  };
}

/**
 * Generic 3-Way merge for ordered ID-keyed collections (tables, columns, indexes, relations).
 * - Additions from BOTH local and remote are always preserved.
 * - Deletions are respected if the other side did not modify the item.
 * - If one side deleted an item that the other side modified, the modified version is preserved (no silent data loss).
 */
function mergeIdList<T extends { id: string }>(
  baseList: T[],
  localList: T[],
  remoteList: T[],
  mergeItem: (b: T, l: T, r: T) => T
): T[] {
  const baseMap = new Map(baseList.map((x) => [x.id, x]));
  const localMap = new Map(localList.map((x) => [x.id, x]));
  const remoteMap = new Map(remoteList.map((x) => [x.id, x]));

  // Decide preferred base ordering: if local reordered existing items while remote didn't, keep local order
  const baseIds = baseList.map((x) => x.id);
  const localSharedOrder = localList.filter((x) => baseMap.has(x.id) && remoteMap.has(x.id)).map((x) => x.id);
  const remoteSharedOrder = remoteList.filter((x) => baseMap.has(x.id) && localMap.has(x.id)).map((x) => x.id);
  const baseSharedOrder = baseIds.filter((id) => localMap.has(id) && remoteMap.has(id));

  const localReordered = !deepEqual(localSharedOrder, baseSharedOrder);
  const remoteReordered = !deepEqual(remoteSharedOrder, baseSharedOrder);

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const pushId = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  };

  if (localReordered && !remoteReordered) {
    localList.forEach((x) => pushId(x.id));
    remoteList.forEach((x) => pushId(x.id));
  } else {
    remoteList.forEach((x) => pushId(x.id));
    localList.forEach((x) => pushId(x.id));
  }

  const result: T[] = [];
  for (const id of orderedIds) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);

    if (b && l && r) {
      result.push(mergeItem(b, l, r));
    } else if (!b && l && !r) {
      // Added locally
      result.push(l);
    } else if (!b && !l && r) {
      // Added remotely
      result.push(r);
    } else if (!b && l && r) {
      // Both added same id
      result.push(l);
    } else if (b && !l && r) {
      // Deleted locally: only keep if remote modified it
      if (!deepEqual(b, r)) {
        result.push(r);
      }
    } else if (b && l && !r) {
      // Deleted remotely: only keep if local modified it
      if (!deepEqual(b, l)) {
        result.push(l);
      }
    }
  }

  return result;
}

function mergeTable(base: ErdTable, local: ErdTable, remote: ErdTable): ErdTable {
  return {
    id: local.id,
    name: mergeField(base.name, local.name, remote.name),
    logicalName: mergeField(base.logicalName, local.logicalName, remote.logicalName),
    comment: mergeField(base.comment, local.comment, remote.comment),
    schema: mergeField(base.schema, local.schema, remote.schema),
    color: mergeField(base.color, local.color, remote.color),
    x: mergeField(base.x, local.x, remote.x),
    y: mergeField(base.y, local.y, remote.y),
    columns: mergeIdList(base.columns, local.columns, remote.columns, mergeColumn),
    indexes: mergeIdList(base.indexes, local.indexes, remote.indexes, mergeIndex),
  };
}

/**
 * Performs a lossless 3-Way structural merge of two concurrently edited ERD documents
 * (`local` = current user A, `remote` = teammate B) against their common ancestor (`base`).
 */
export function mergeErdDocuments(
  base: ErdDocument,
  local: ErdDocument,
  remote: ErdDocument
): MergeErdResult {
  const mergedTables = mergeIdList(base.tables, local.tables, remote.tables, mergeTable);
  const rawMergedRelations = mergeIdList(
    base.relations,
    local.relations,
    remote.relations,
    mergeRelation
  );

  // Referential integrity guard: drop relations pointing to deleted tables/columns
  const tableById = new Map(mergedTables.map((t) => [t.id, t]));
  const mergedRelations = rawMergedRelations.filter((rel) => {
    const parent = tableById.get(rel.parentTableId);
    const child = tableById.get(rel.childTableId);
    if (!parent || !child) return false;
    const parentColIds = new Set(parent.columns.map((c) => c.id));
    const childColIds = new Set(child.columns.map((c) => c.id));
    return (
      rel.parentColumnIds.every((id) => parentColIds.has(id)) &&
      rel.childColumnIds.every((id) => childColIds.has(id))
    );
  });

  const merged: ErdDocument = {
    version: '1.0',
    id: local.id || remote.id,
    name: mergeField(base.name, local.name, remote.name),
    schema: mergeField(base.schema, local.schema, remote.schema),
    tables: mergedTables,
    relations: mergedRelations,
    updatedAt: new Date().toISOString(),
  };

  // Compute human-friendly summary of remote changes merged in
  const baseTableMap = new Map(base.tables.map((t) => [t.id, t]));
  const remoteTableMap = new Map(remote.tables.map((t) => [t.id, t]));
  let remoteTablesAdded = 0;
  let remoteTablesUpdated = 0;
  let remoteTablesDeleted = 0;

  for (const [id, rt] of remoteTableMap) {
    const bt = baseTableMap.get(id);
    if (!bt) remoteTablesAdded++;
    else if (!deepEqual(bt, rt)) remoteTablesUpdated++;
  }
  for (const id of baseTableMap.keys()) {
    if (!remoteTableMap.has(id)) remoteTablesDeleted++;
  }

  const localHadChanges = !deepEqual(
    { ...base, updatedAt: '' },
    { ...local, updatedAt: '' }
  );
  const remoteHadChanges = !deepEqual(
    { ...base, updatedAt: '' },
    { ...remote, updatedAt: '' }
  );

  return {
    merged,
    summary: {
      remoteTablesAdded,
      remoteTablesUpdated,
      remoteTablesDeleted,
      hadBothSideChanges: localHadChanges && remoteHadChanges,
    },
  };
}
