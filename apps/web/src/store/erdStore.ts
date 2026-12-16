import { create } from 'zustand';
import {
  ErdColumn,
  ErdDocument,
  ErdIndex,
  ErdRelation,
  ErdTable,
  RelationCardinality,
  TABLE_COLORS,
  UserRole,
  ViewMode,
  createId,
} from '../model/types';
import { SAMPLE_ORACLE_DOCUMENT } from '../model/sampleData';
import { parseOracleDDL } from '../engine/oracle/parser';
import { computeAutoLayout } from '../canvas/layout';
import {
  DriveConflictError,
  DriveFileMeta,
  DriveFileSummary,
  GoogleUserProfile,
  createDriveErdFile,
  extractDriveFileId,
  getCachedGoogleSession,
  getSavedGoogleClientId,
  listDriveErdFiles,
  loadDriveErdFile,
  parseDriveLaunchParams,
  saveDriveErdFile,
  setCachedGoogleSession,
  signInWithGoogle,
  trySilentSignInWithGoogle,
} from '../drive/googleDrive';
import { DrivePoller } from '../drive/driveSync';
import { mergeErdDocuments } from '../drive/mergeErd';

interface ToastState {
  type: 'info' | 'success' | 'error';
  message: string;
}

export interface RelationDraftTool {
  identifying: boolean;
  cardinality: RelationCardinality;
  sourceTableId: string | null;
}

export type DriveSyncStatus = 'local' | 'synced' | 'saving' | 'dirty' | 'conflict' | 'error';

export interface DriveConflictInfo {
  remoteRevisionId: string;
  modifiedBy: string;
  modifiedTime?: string;
}

interface ErdState {
  doc: ErdDocument;
  past: ErdDocument[];
  future: ErdDocument[];

  // UI state
  selectedTableId: string | null;
  selectedRelationId: string | null;
  viewMode: ViewMode;
  searchQuery: string;
  relationTool: RelationDraftTool | null;
  toast: ToastState | null;

  // Permission
  role: UserRole;
  roleLockedByDrive: boolean;

  // Google Drive serverless sync
  googleClientId: string;
  googleAccessToken: string | null;
  googleUser: GoogleUserProfile | null;
  driveFiles: DriveFileSummary[];
  driveFileId: string | null;
  driveCreateFolderId: string | null;
  driveLaunchAction: 'open' | 'create' | null;
  driveFileName: string | null;
  driveWebViewLink: string | null;
  driveRevisionId: string | null;
  driveBaseDoc: ErdDocument | null;
  driveLastModifiedBy: string;
  driveSyncStatus: DriveSyncStatus;
  driveConflict: DriveConflictInfo | null;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;

  // Helpers
  commitDoc: (updater: (draft: ErdDocument) => ErdDocument, recordHistory?: boolean) => void;
  showToast: (type: ToastState['type'], message: string) => void;
  clearToast: () => void;

  // Document metadata
  setDocMeta: (patch: Partial<Pick<ErdDocument, 'name' | 'schema'>>) => void;
  loadDocument: (doc: ErdDocument, resetHistory?: boolean) => void;
  resetToBlankDocument: () => void;

  // Selection & View
  selectTable: (tableId: string | null) => void;
  selectRelation: (relationId: string | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setSearchQuery: (q: string) => void;
  startRelationTool: (identifying: boolean, cardinality: RelationCardinality) => void;
  setRelationToolSource: (tableId: string | null) => void;
  cancelRelationTool: () => void;

  // Table CRUD
  addTable: (x?: number, y?: number) => void;
  updateTable: (tableId: string, patch: Partial<ErdTable>) => void;
  moveTable: (tableId: string, x: number, y: number) => void;
  deleteTable: (tableId: string) => void;
  duplicateTable: (tableId: string) => void;

  // Column CRUD
  addColumn: (tableId: string, initial?: Partial<ErdColumn>) => void;
  updateColumn: (tableId: string, columnId: string, patch: Partial<ErdColumn>) => void;
  deleteColumn: (tableId: string, columnId: string) => void;
  moveColumn: (tableId: string, columnId: string, direction: 'up' | 'down') => void;

  // Index CRUD
  addIndex: (tableId: string, idx: Omit<ErdIndex, 'id'>) => void;
  deleteIndex: (tableId: string, indexId: string) => void;

  // Relation CRUD
  createRelation: (
    parentTableId: string,
    childTableId: string,
    identifying?: boolean,
    cardinality?: RelationCardinality
  ) => void;
  updateRelation: (relationId: string, patch: Partial<ErdRelation>) => void;
  deleteRelation: (relationId: string) => void;

  // Layout & DDL
  applyAutoLayout: (direction?: 'LR' | 'TB') => void;
  importOracleDDL: (sql: string, mode?: 'merge' | 'replace') => {
    tablesCount: number;
    updatedExistingCount: number;
    relationsCount: number;
    commentsCount: number;
    warnings: string[];
  };

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Role & Local cross-tab sync
  setRole: (role: UserRole) => void;
  setGoogleClientId: (clientId: string) => void;
  initLocalSync: () => () => void;

  // Google Drive actions
  restoreGoogleSession: () => Promise<boolean>;
  signInGoogle: () => Promise<{ openedPendingFile: boolean }>;
  signOutGoogle: () => void;
  refreshDriveFiles: () => Promise<void>;
  openDriveFile: (fileIdOrUrl: string) => Promise<boolean>;
  createNewDriveFile: (fileName?: string, folderId?: string | null) => Promise<boolean>;
  saveCurrentToDrive: (options?: { silent?: boolean; force?: boolean }) => Promise<boolean>;
  syncFromDriveNow: (silent?: boolean) => Promise<void>;
  resolveConflictUseRemote: () => Promise<void>;
  resolveConflictOverwriteRemote: () => Promise<void>;
  disconnectDriveFile: () => void;
}

const LOCAL_DRAFT_KEY = 'ora_erd_local_draft_v1';
const BROADCAST_CHANNEL_NAME = 'ora_erd_local_sync';

let drivePoller: DrivePoller | null = null;
let driveSaveTimer: number | null = null;
let toastTimer: number | null = null;
let localChannel: BroadcastChannel | null = null;

function cloneDoc(doc: ErdDocument): ErdDocument {
  return JSON.parse(JSON.stringify(doc)) as ErdDocument;
}

function getInitialUrlParams() {
  if (typeof window === 'undefined') {
    return {
      role: 'editor' as UserRole,
      fileId: null as string | null,
      launchAction: null as 'open' | 'create' | null,
      createFolderId: null as string | null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const roleParam = params.get('role');
  const role: UserRole = roleParam === 'viewer' ? 'viewer' : 'editor';
  const launch = parseDriveLaunchParams(window.location.search);
  return {
    role,
    fileId: launch.fileId,
    launchAction: launch.action,
    createFolderId: launch.folderId,
  };
}

function createFreshBlankDoc(): ErdDocument {
  return {
    version: '1.0',
    id: createId('doc'),
    name: '새 Oracle ERD',
    schema: '',
    updatedAt: new Date().toISOString(),
    tables: [],
    relations: [],
  };
}

function loadInitialLocalDoc(): ErdDocument {
  if (typeof localStorage === 'undefined') return cloneDoc(SAMPLE_ORACLE_DOCUMENT);
  try {
    const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ErdDocument;
      if (Array.isArray(parsed.tables)) return parsed;
    }
  } catch {
    // fallback to sample document
  }
  return cloneDoc(SAMPLE_ORACLE_DOCUMENT);
}

function persistLocalDraft(doc: ErdDocument) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(doc));
  } catch {
    // ignore storage quota errors
  }
}

const initParams = getInitialUrlParams();
const initialDoc =
  initParams.launchAction === 'create'
    ? createFreshBlankDoc()
    : initParams.fileId
      ? cloneDoc(SAMPLE_ORACLE_DOCUMENT)
      : loadInitialLocalDoc();

function stopDrivePoller() {
  drivePoller?.stop();
  drivePoller = null;
}

export const useErdStore = create<ErdState>((set, get) => {
  const startDrivePoller = (accessToken: string, fileId: string) => {
    stopDrivePoller();
    drivePoller = new DrivePoller({
      accessToken,
      fileId,
      intervalMs: 3000,
      getKnownRevisionId: () => get().driveRevisionId,
      getKnownRole: () => get().role,
      onRoleChanged: (newRole) => {
        set({ role: newRole, relationTool: null });
        get().showToast(
          'info',
          newRole === 'editor'
            ? 'Google Drive 권한이 편집자(Editor)로 변경되었습니다.'
            : 'Google Drive 권한이 열람 전용(Viewer)으로 변경되었습니다.'
        );
      },
      onRemoteUpdateDetected: () => {
        // Skip polling pull if a save is already actively in flight (save handles merge+retry)
        if (get().driveSyncStatus === 'saving') return;
        // Automatically pull and 3-Way merge remote changes without erasing local edits!
        void get().syncFromDriveNow(false);
      },
    });
    drivePoller.start();
  };

  return {
    doc: initialDoc,
    past: [],
    future: [],

    selectedTableId: initialDoc.tables[0]?.id ?? null,
    selectedRelationId: null,
    viewMode: 'both',
    searchQuery: '',
    relationTool: null,
    toast: null,

    role: initParams.role,
    roleLockedByDrive: false,

    googleClientId: getSavedGoogleClientId(),
    googleAccessToken: null,
    googleUser: null,
    driveFiles: [],
    driveFileId: initParams.fileId,
    driveCreateFolderId: initParams.createFolderId,
    driveLaunchAction: initParams.launchAction,
    driveFileName: null,
    driveWebViewLink: null,
    driveRevisionId: null,
    driveBaseDoc: null,
    driveLastModifiedBy: '',
    driveSyncStatus: 'local',
    driveConflict: null,
    hasUnsavedChanges: false,
    lastSavedAt: null,

    showToast: (type, message) => {
      if (toastTimer) window.clearTimeout(toastTimer);
      set({ toast: { type, message } });
      toastTimer = window.setTimeout(() => set({ toast: null }), 4000);
    },

    clearToast: () => set({ toast: null }),

    commitDoc: (updater, recordHistory = true) => {
      const state = get();
      if (state.role !== 'editor') {
        state.showToast('info', '열람 전용(Viewer) 권한입니다. 수정할 수 없습니다.');
        return;
      }

      const prev = state.doc;
      const next = updater(cloneDoc(prev));
      next.updatedAt = new Date().toISOString();

      const isDriveLinked = Boolean(state.driveFileId && state.googleAccessToken);

      set({
        doc: next,
        past: recordHistory ? [...state.past.slice(-49), prev] : state.past,
        future: recordHistory ? [] : state.future,
        hasUnsavedChanges: isDriveLinked ? true : false,
        driveSyncStatus: isDriveLinked
          ? state.driveConflict
            ? 'conflict'
            : 'dirty'
          : 'local',
      });

      if (isDriveLinked) {
        // Schedule debounced auto-save to Google Drive (1s debounce; skip while unresolved conflict exists)
        if (!state.driveConflict) {
          if (driveSaveTimer) window.clearTimeout(driveSaveTimer);
          driveSaveTimer = window.setTimeout(() => {
            driveSaveTimer = null;
            void get().saveCurrentToDrive({ silent: true });
          }, 1000);
        }
      } else {
        // Persist local draft & broadcast to other local browser tabs (serverless!)
        persistLocalDraft(next);
        localChannel?.postMessage({ type: 'doc-update', doc: next });
      }
    },

    setDocMeta: (patch) => {
      get().commitDoc((draft) => ({ ...draft, ...patch }));
    },

    loadDocument: (newDoc, resetHistory = true) => {
      const cloned = cloneDoc(newDoc);
      set({
        doc: cloned,
        selectedTableId: cloned.tables[0]?.id ?? null,
        selectedRelationId: null,
        past: resetHistory ? [] : get().past,
        future: resetHistory ? [] : get().future,
      });
      if (!get().driveFileId) {
        persistLocalDraft(cloned);
        localChannel?.postMessage({ type: 'doc-update', doc: cloned });
      }
    },

    resetToBlankDocument: () => {
      stopDrivePoller();
      if (driveSaveTimer) {
        window.clearTimeout(driveSaveTimer);
        driveSaveTimer = null;
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LOCAL_DRAFT_KEY);
      }
      const blank = createFreshBlankDoc();
      set({
        doc: blank,
        past: [],
        future: [],
        selectedTableId: null,
        selectedRelationId: null,
        relationTool: null,
        role: 'editor',
        roleLockedByDrive: false,
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        driveRevisionId: null,
        driveBaseDoc: null,
        driveLastModifiedBy: '',
        driveSyncStatus: 'local',
        driveConflict: null,
        driveLaunchAction: null,
        driveCreateFolderId: null,
        hasUnsavedChanges: false,
      });
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('fileId');
        url.searchParams.delete('state');
        url.searchParams.delete('role');
        window.history.replaceState({}, '', url.toString());
      }
      localChannel?.postMessage({ type: 'doc-update', doc: blank });
      get().showToast('info', '새 빈 ERD 문서를 시작했습니다.');
    },

    selectTable: (tableId) => {
      set({ selectedTableId: tableId, selectedRelationId: null });
    },

    selectRelation: (relationId) => {
      set({ selectedRelationId: relationId, selectedTableId: null });
    },

    setViewMode: (viewMode) => set({ viewMode }),
    setSearchQuery: (searchQuery) => set({ searchQuery }),

    startRelationTool: (identifying, cardinality) => {
      if (get().role !== 'editor') {
        get().showToast('info', '열람 전용 모드에서는 관계를 생성할 수 없습니다.');
        return;
      }
      set({ relationTool: { identifying, cardinality, sourceTableId: null } });
    },

    setRelationToolSource: (sourceTableId) => {
      const tool = get().relationTool;
      if (!tool) return;
      set({ relationTool: { ...tool, sourceTableId } });
    },

    cancelRelationTool: () => set({ relationTool: null }),

    addTable: (x, y) => {
      const state = get();
      if (state.role !== 'editor') {
        state.showToast('info', '열람 전용(Viewer) 권한입니다.');
        return;
      }
      const count = state.doc.tables.length + 1;
      const newId = createId('tbl');
      const color = TABLE_COLORS[(count - 1) % TABLE_COLORS.length].value;
      const newTable: ErdTable = {
        id: newId,
        name: `TB_NEW_${count}`,
        logicalName: `새 테이블 ${count}`,
        comment: '',
        color,
        x: x ?? 120 + (count % 4) * 60,
        y: y ?? 120 + (count % 4) * 50,
        columns: [
          {
            id: createId('col'),
            name: `NEW_${count}_ID`,
            logicalName: '식별자',
            type: 'NUMBER(19)',
            pk: true,
            fk: false,
            notNull: true,
            unique: false,
            autoIncrement: true,
            defaultValue: '',
            comment: '기본키',
          },
        ],
        indexes: [],
      };
      state.commitDoc((draft) => {
        draft.tables.push(newTable);
        return draft;
      });
      set({ selectedTableId: newId, selectedRelationId: null });
    },

    updateTable: (tableId, patch) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (tbl) Object.assign(tbl, patch);
        return draft;
      });
    },

    moveTable: (tableId, x, y) => {
      const state = get();
      if (state.role !== 'editor') return;
      state.commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (tbl) {
          tbl.x = Math.round(x);
          tbl.y = Math.round(y);
        }
        return draft;
      }, false);
    },

    deleteTable: (tableId) => {
      const state = get();
      if (state.role !== 'editor') return;
      state.commitDoc((draft) => {
        draft.tables = draft.tables.filter((t) => t.id !== tableId);
        draft.relations = draft.relations.filter(
          (r) => r.parentTableId !== tableId && r.childTableId !== tableId
        );
        return draft;
      });
      if (state.selectedTableId === tableId) {
        set({ selectedTableId: null });
      }
    },

    duplicateTable: (tableId) => {
      const state = get();
      if (state.role !== 'editor') return;
      const src = state.doc.tables.find((t) => t.id === tableId);
      if (!src) return;
      const newId = createId('tbl');
      const copy: ErdTable = {
        ...cloneDoc(state.doc).tables.find((t) => t.id === tableId)!,
        id: newId,
        name: `${src.name}_COPY`,
        logicalName: src.logicalName ? `${src.logicalName} 복사본` : '',
        x: src.x + 50,
        y: src.y + 50,
        columns: src.columns.map((c) => ({ ...c, id: createId('col'), fk: false })),
        indexes: [],
      };
      state.commitDoc((draft) => {
        draft.tables.push(copy);
        return draft;
      });
      set({ selectedTableId: newId, selectedRelationId: null });
    },

    addColumn: (tableId, initial) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (!tbl) return draft;
        const idx = tbl.columns.length + 1;
        tbl.columns.push({
          id: createId('col'),
          name: initial?.name ?? `COL_${idx}`,
          logicalName: initial?.logicalName ?? `컬럼${idx}`,
          type: initial?.type ?? 'VARCHAR2(100)',
          pk: initial?.pk ?? false,
          fk: initial?.fk ?? false,
          notNull: initial?.notNull ?? false,
          unique: initial?.unique ?? false,
          autoIncrement: initial?.autoIncrement ?? false,
          defaultValue: initial?.defaultValue ?? '',
          comment: initial?.comment ?? '',
        });
        return draft;
      });
    },

    updateColumn: (tableId, columnId, patch) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        const col = tbl?.columns.find((c) => c.id === columnId);
        if (!tbl || !col) return draft;

        Object.assign(col, patch);
        if (patch.pk === true) {
          col.notNull = true;
        }

        if (patch.type !== undefined) {
          for (const rel of draft.relations) {
            if (rel.parentTableId === tableId) {
              const pIdx = rel.parentColumnIds.indexOf(columnId);
              if (pIdx !== -1 && rel.childColumnIds[pIdx]) {
                const childTbl = draft.tables.find((t) => t.id === rel.childTableId);
                const childCol = childTbl?.columns.find((c) => c.id === rel.childColumnIds[pIdx]);
                if (childCol) {
                  childCol.type = patch.type;
                }
              }
            }
          }
        }
        return draft;
      });
    },

    deleteColumn: (tableId, columnId) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (!tbl) return draft;
        tbl.columns = tbl.columns.filter((c) => c.id !== columnId);
        draft.relations = draft.relations.filter(
          (r) =>
            !(r.parentTableId === tableId && r.parentColumnIds.includes(columnId)) &&
            !(r.childTableId === tableId && r.childColumnIds.includes(columnId))
        );
        return draft;
      });
    },

    moveColumn: (tableId, columnId, direction) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (!tbl) return draft;
        const idx = tbl.columns.findIndex((c) => c.id === columnId);
        if (idx === -1) return draft;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= tbl.columns.length) return draft;
        const [item] = tbl.columns.splice(idx, 1);
        tbl.columns.splice(targetIdx, 0, item);
        return draft;
      });
    },

    addIndex: (tableId, idx) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (!tbl) return draft;
        tbl.indexes.push({ ...idx, id: createId('idx') });
        return draft;
      });
    },

    deleteIndex: (tableId, indexId) => {
      get().commitDoc((draft) => {
        const tbl = draft.tables.find((t) => t.id === tableId);
        if (!tbl) return draft;
        tbl.indexes = tbl.indexes.filter((ix) => ix.id !== indexId);
        return draft;
      });
    },

    createRelation: (parentTableId, childTableId, identifying = false, cardinality = '1:N') => {
      const state = get();
      if (state.role !== 'editor') {
        state.showToast('info', '열람 전용 모드에서는 관계를 생성할 수 없습니다.');
        return;
      }

      const parent = state.doc.tables.find((t) => t.id === parentTableId);
      const child = state.doc.tables.find((t) => t.id === childTableId);
      if (!parent || !child) return;

      const parentPks = parent.columns.filter((c) => c.pk);
      if (parentPks.length === 0) {
        state.showToast('error', `부모 테이블(${parent.name})에 PK 컬럼이 있어야 관계를 연결할 수 있습니다.`);
        return;
      }

      const relId = createId('rel');
      state.commitDoc((draft) => {
        const pTbl = draft.tables.find((t) => t.id === parentTableId)!;
        const cTbl = draft.tables.find((t) => t.id === childTableId)!;
        const pCols = pTbl.columns.filter((c) => c.pk);

        const childColIds: string[] = [];
        for (const pCol of pCols) {
          const candidateName =
            parentTableId === childTableId ? `PARENT_${pCol.name}` : pCol.name;
          const existing =
            parentTableId !== childTableId
              ? cTbl.columns.find((c) => c.name.toUpperCase() === candidateName.toUpperCase())
              : undefined;

          if (existing) {
            existing.fk = true;
            if (identifying) {
              existing.pk = true;
              existing.notNull = true;
            }
            childColIds.push(existing.id);
          } else {
            let uniqueName = candidateName;
            let suffix = 2;
            while (cTbl.columns.some((c) => c.name.toUpperCase() === uniqueName.toUpperCase())) {
              uniqueName = `${candidateName}_${suffix++}`;
            }
            const newCol: ErdColumn = {
              id: createId('col'),
              name: uniqueName,
              logicalName: pCol.logicalName,
              type: pCol.type,
              pk: identifying,
              fk: true,
              notNull: true,
              unique: cardinality === '1:1',
              autoIncrement: false,
              defaultValue: '',
              comment: pCol.comment || `${pTbl.logicalName || pTbl.name} 참조키`,
            };
            if (identifying) {
              const lastPkIdx = cTbl.columns.reduce((acc, c, i) => (c.pk ? i : acc), -1);
              cTbl.columns.splice(lastPkIdx + 1, 0, newCol);
            } else {
              cTbl.columns.push(newCol);
            }
            childColIds.push(newCol.id);
          }
        }

        const relName = `FK_${cTbl.name}_${pTbl.name}`.slice(0, 30);
        draft.relations.push({
          id: relId,
          name: relName,
          parentTableId,
          childTableId,
          parentColumnIds: pCols.map((c) => c.id),
          childColumnIds: childColIds,
          identifying,
          cardinality,
          parentOptional: false,
          childOptional: true,
          onDelete: identifying ? 'CASCADE' : 'NO ACTION',
        });
        return draft;
      });

      set({ selectedRelationId: relId, selectedTableId: null, relationTool: null });
      state.showToast('success', `${parent.name} → ${child.name} 관계가 생성되었습니다.`);
    },

    updateRelation: (relationId, patch) => {
      get().commitDoc((draft) => {
        const rel = draft.relations.find((r) => r.id === relationId);
        if (!rel) return draft;
        Object.assign(rel, patch);

        if (patch.identifying !== undefined) {
          const child = draft.tables.find((t) => t.id === rel.childTableId);
          if (child) {
            for (const colId of rel.childColumnIds) {
              const col = child.columns.find((c) => c.id === colId);
              if (col) {
                col.pk = patch.identifying;
                if (patch.identifying) col.notNull = true;
              }
            }
          }
        }
        return draft;
      });
    },

    deleteRelation: (relationId) => {
      const state = get();
      if (state.role !== 'editor') return;
      state.commitDoc((draft) => {
        const target = draft.relations.find((r) => r.id === relationId);
        draft.relations = draft.relations.filter((r) => r.id !== relationId);
        if (target) {
          const child = draft.tables.find((t) => t.id === target.childTableId);
          if (child) {
            for (const colId of target.childColumnIds) {
              const stillFk = draft.relations.some(
                (r) => r.childTableId === child.id && r.childColumnIds.includes(colId)
              );
              const col = child.columns.find((c) => c.id === colId);
              if (col && !stillFk) col.fk = false;
            }
          }
        }
        return draft;
      });
      if (state.selectedRelationId === relationId) {
        set({ selectedRelationId: null });
      }
    },

    applyAutoLayout: (direction = 'LR') => {
      get().commitDoc((draft) => {
        draft.tables = computeAutoLayout(draft.tables, draft.relations, direction);
        return draft;
      });
      get().showToast('success', '테이블 자동 배치를 완료했습니다.');
    },

    importOracleDDL: (sql, mode = 'merge') => {
      const currentDoc = get().doc;
      const parsed = parseOracleDDL(sql, {
        existingTables: mode === 'merge' ? currentDoc.tables : undefined,
      });

      const laidOutNewTables =
        parsed.tables.length > 0
          ? computeAutoLayout(parsed.tables, parsed.relations, 'LR')
          : [];

      get().commitDoc((draft) => {
        if (mode === 'replace') {
          draft.tables = laidOutNewTables;
          draft.relations = parsed.relations;
          if (parsed.schema) draft.schema = parsed.schema;
        } else {
          if (parsed.updatedExistingTables.length > 0) {
            const patchById = new Map(parsed.updatedExistingTables.map((t) => [t.id, t]));
            draft.tables = draft.tables.map((existing) => patchById.get(existing.id) ?? existing);
          }

          if (laidOutNewTables.length > 0) {
            const hasExisting = draft.tables.length > 0;
            const maxX = hasExisting
              ? draft.tables.reduce((m, t) => Math.max(m, t.x + 440), 60)
              : 60;
            const minNewX = laidOutNewTables.reduce((m, t) => Math.min(m, t.x), Infinity);
            const minNewY = laidOutNewTables.reduce((m, t) => Math.min(m, t.y), Infinity);
            const offsetX = hasExisting ? maxX - (Number.isFinite(minNewX) ? minNewX : 0) : 0;
            const offsetY = hasExisting ? 80 - (Number.isFinite(minNewY) ? minNewY : 0) : 0;

            const positioned = laidOutNewTables.map((t) => ({
              ...t,
              x: Math.round(t.x + offsetX),
              y: Math.round(t.y + offsetY),
            }));
            draft.tables.push(...positioned);
          }

          for (const rel of parsed.relations) {
            const dup = draft.relations.some(
              (r) =>
                r.parentTableId === rel.parentTableId &&
                r.childTableId === rel.childTableId &&
                r.name.toUpperCase() === rel.name.toUpperCase()
            );
            if (!dup) {
              draft.relations.push(rel);
            }
          }

          if (!draft.schema && parsed.schema) draft.schema = parsed.schema;
        }
        return draft;
      });

      if (laidOutNewTables[0]) {
        set({ selectedTableId: laidOutNewTables[0].id, selectedRelationId: null });
      }

      return {
        tablesCount: parsed.stats.tablesCount,
        updatedExistingCount: parsed.updatedExistingTables.length,
        relationsCount: parsed.stats.relationsCount,
        commentsCount: parsed.stats.commentsCount,
        warnings: parsed.warnings,
      };
    },

    undo: () => {
      const state = get();
      if (state.role !== 'editor' || state.past.length === 0) return;
      const prev = state.past[state.past.length - 1];
      set({
        doc: prev,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future.slice(0, 49)],
      });
      if (!state.driveFileId) {
        persistLocalDraft(prev);
        localChannel?.postMessage({ type: 'doc-update', doc: prev });
      } else {
        set({ hasUnsavedChanges: true, driveSyncStatus: 'dirty' });
        if (driveSaveTimer) window.clearTimeout(driveSaveTimer);
        driveSaveTimer = window.setTimeout(() => {
          driveSaveTimer = null;
          void get().saveCurrentToDrive({ silent: true });
        }, 1000);
      }
    },

    redo: () => {
      const state = get();
      if (state.role !== 'editor' || state.future.length === 0) return;
      const next = state.future[0];
      set({
        doc: next,
        past: [...state.past, state.doc],
        future: state.future.slice(1),
      });
      if (!state.driveFileId) {
        persistLocalDraft(next);
        localChannel?.postMessage({ type: 'doc-update', doc: next });
      } else {
        set({ hasUnsavedChanges: true, driveSyncStatus: 'dirty' });
        if (driveSaveTimer) window.clearTimeout(driveSaveTimer);
        driveSaveTimer = window.setTimeout(() => {
          driveSaveTimer = null;
          void get().saveCurrentToDrive({ silent: true });
        }, 1000);
      }
    },

    setRole: (role) => {
      if (get().roleLockedByDrive) {
        get().showToast('info', 'Google Drive 파일 권한으로 역할이 고정되어 있습니다.');
        return;
      }
      set({ role, relationTool: null });
    },

    setGoogleClientId: (googleClientId) => {
      set({ googleClientId });
    },

    initLocalSync: () => {
      if (typeof BroadcastChannel === 'undefined') return () => {};
      localChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      localChannel.onmessage = (event) => {
        const msg = event.data;
        if (msg?.type === 'doc-update' && !get().driveFileId && msg.doc) {
          set({ doc: msg.doc as ErdDocument });
        }
      };
      return () => {
        localChannel?.close();
        localChannel = null;
        stopDrivePoller();
      };
    },

    restoreGoogleSession: async () => {
      let session = getCachedGoogleSession();
      const pendingFileId = get().driveFileId;
      const pendingAction = get().driveLaunchAction;
      const pendingFolderId = get().driveCreateFolderId;

      // If cross-tab cached token exists, verify it works; if expired/revoked, attempt silent refresh
      const activateSession = async (
        candidate: { accessToken: string; profile: GoogleUserProfile }
      ): Promise<boolean> => {
        set({
          googleAccessToken: candidate.accessToken,
          googleUser: candidate.profile,
        });
        try {
          await get().refreshDriveFiles();
          return true;
        } catch {
          setCachedGoogleSession(null);
          set({ googleAccessToken: null, googleUser: null });
          return false;
        }
      };

      let valid = false;
      if (session) {
        valid = await activateSession(session);
      }

      if (!valid) {
        const silent = await trySilentSignInWithGoogle(get().googleClientId);
        if (silent) {
          valid = await activateSession(silent);
        }
      }

      if (!valid) return false;

      if (pendingAction === 'create') {
        return await get().createNewDriveFile(get().doc.name, pendingFolderId);
      }
      if (pendingFileId) {
        return await get().openDriveFile(pendingFileId);
      }
      return true;
    },

    signOutGoogle: () => {
      stopDrivePoller();
      if (driveSaveTimer) {
        window.clearTimeout(driveSaveTimer);
        driveSaveTimer = null;
      }
      setCachedGoogleSession(null, true);
      set({
        googleAccessToken: null,
        googleUser: null,
        driveFiles: [],
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        driveRevisionId: null,
        driveBaseDoc: null,
        driveLastModifiedBy: '',
        driveSyncStatus: 'local',
        driveConflict: null,
        hasUnsavedChanges: false,
        roleLockedByDrive: false,
      });
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('fileId');
        url.searchParams.delete('state');
        window.history.replaceState({}, '', url.toString());
      }
      get().showToast('info', 'Google 계정에서 로그아웃했습니다.');
    },

    signInGoogle: async () => {
      const { googleClientId, showToast } = get();
      const { accessToken, profile } = await signInWithGoogle(googleClientId);
      set({
        googleAccessToken: accessToken,
        googleUser: profile,
      });
      showToast('success', `${profile.name}님으로 Google 로그인되었습니다.`);

      try {
        await get().refreshDriveFiles();
      } catch (err: any) {
        showToast('error', err?.message || 'Google Drive 파일 목록을 불러오지 못했습니다.');
      }

      const pendingAction = get().driveLaunchAction;
      const pendingFolderId = get().driveCreateFolderId;
      if (pendingAction === 'create') {
        const created = await get().createNewDriveFile(get().doc.name, pendingFolderId);
        return { openedPendingFile: created };
      }

      const pendingFileId = get().driveFileId;
      if (pendingFileId) {
        const opened = await get().openDriveFile(pendingFileId);
        return { openedPendingFile: opened };
      }
      return { openedPendingFile: false };
    },

    refreshDriveFiles: async () => {
      const token = get().googleAccessToken;
      if (!token) return;
      const files = await listDriveErdFiles(token);
      set({ driveFiles: files });
    },

    openDriveFile: async (fileIdOrUrl: string) => {
      const token = get().googleAccessToken;
      if (!token) {
        get().showToast('error', '먼저 Google 계정으로 로그인해 주세요.');
        return false;
      }
      const parsedId = extractDriveFileId(fileIdOrUrl);
      if (!parsedId) {
        get().showToast('error', '올바른 Google Drive 링크 또는 File ID가 아닙니다.');
        return false;
      }

      try {
        const loaded = await loadDriveErdFile(token, parsedId);
        set({
          doc: loaded.document,
          driveFileId: loaded.meta.id,
          driveFileName: loaded.meta.name,
          driveWebViewLink: loaded.meta.webViewLink ?? null,
          driveRevisionId: loaded.meta.revisionId,
          driveBaseDoc: cloneDoc(loaded.document),
          driveLastModifiedBy: loaded.meta.lastModifiedBy,
          driveSyncStatus: 'synced',
          driveConflict: null,
          hasUnsavedChanges: false,
          role: loaded.role,
          roleLockedByDrive: true,
          selectedTableId: loaded.document.tables[0]?.id ?? null,
          selectedRelationId: null,
          past: [],
          future: [],
          lastSavedAt: new Date().toLocaleTimeString('ko-KR'),
        });

        const url = new URL(window.location.href);
        url.searchParams.set('fileId', loaded.meta.id);
        url.searchParams.delete('state');
        url.searchParams.delete('role');
        window.history.replaceState({}, '', url.toString());
        set({ driveLaunchAction: null, driveCreateFolderId: null });

        startDrivePoller(token, loaded.meta.id);
        get().showToast(
          'success',
          loaded.role === 'editor'
            ? `Drive 파일(${loaded.meta.name})을 편집 권한으로 열었습니다.`
            : `Drive 파일(${loaded.meta.name})을 열람 전용(Viewer) 권한으로 열었습니다.`
        );
        return true;
      } catch (err: any) {
        get().showToast('error', err?.message || 'Google Drive 파일을 열지 못했습니다.');
        return false;
      }
    },

    createNewDriveFile: async (fileName, folderId) => {
      const token = get().googleAccessToken;
      if (!token) {
        get().showToast('error', '먼저 Google 계정으로 로그인해 주세요.');
        return false;
      }
      set({ driveSyncStatus: 'saving' });
      try {
        const currentDocSnapshot = cloneDoc(get().doc);
        const targetFolderId = folderId ?? get().driveCreateFolderId;
        const created = await createDriveErdFile(token, currentDocSnapshot, fileName, targetFolderId);
        set({
          driveFileId: created.id,
          driveFileName: created.name,
          driveWebViewLink: created.webViewLink ?? null,
          driveRevisionId: created.revisionId,
          driveBaseDoc: currentDocSnapshot,
          driveLastModifiedBy: created.lastModifiedBy || get().googleUser?.name || '',
          driveSyncStatus: 'synced',
          driveConflict: null,
          driveLaunchAction: null,
          driveCreateFolderId: null,
          hasUnsavedChanges: false,
          role: 'editor',
          roleLockedByDrive: true,
          lastSavedAt: new Date().toLocaleTimeString('ko-KR'),
        });

        const url = new URL(window.location.href);
        url.searchParams.set('fileId', created.id);
        url.searchParams.delete('state');
        url.searchParams.delete('role');
        window.history.replaceState({}, '', url.toString());

        startDrivePoller(token, created.id);
        try {
          await get().refreshDriveFiles();
        } catch {
          // ignore list refresh error after successful creation
        }
        get().showToast('success', `Google Drive에 "${created.name}" 파일을 생성하고 저장했습니다.`);
        return true;
      } catch (err: any) {
        set({ driveSyncStatus: 'error' });
        get().showToast('error', err?.message || 'Google Drive 파일 생성에 실패했습니다.');
        return false;
      }
    },

    saveCurrentToDrive: async (options = {}) => {
      const { silent = false, force = false } = options;
      if (driveSaveTimer) {
        window.clearTimeout(driveSaveTimer);
        driveSaveTimer = null;
      }
      const initial = get();
      if (!initial.googleAccessToken || !initial.driveFileId || initial.role !== 'editor') {
        return false;
      }

      const token = initial.googleAccessToken;
      const fileId = initial.driveFileId;
      const MAX_MERGE_RETRIES = 3;

      set({ driveSyncStatus: 'saving' });

      let mergedWithRemoteBy: string | null = null;

      for (let attempt = 0; attempt <= MAX_MERGE_RETRIES; attempt++) {
        const current = get();
        const docToSave = cloneDoc(current.doc);
        const expectedRev = current.driveRevisionId;

        try {
          const updatedMeta = await saveDriveErdFile(token, fileId, docToSave, {
            expectedRevisionId: expectedRev,
            force,
          });
          const nextFileName = updatedMeta.name || current.driveFileName;

          // Check if user kept typing while PATCH was in flight
          const editedDuringSave =
            JSON.stringify({ ...get().doc, updatedAt: '' }) !==
            JSON.stringify({ ...docToSave, updatedAt: '' });

          set((prev) => ({
            driveFileName: nextFileName,
            driveRevisionId: updatedMeta.revisionId || expectedRev,
            driveBaseDoc: docToSave,
            driveLastModifiedBy: updatedMeta.lastModifiedBy || prev.googleUser?.name || '',
            driveFiles: prev.driveFiles.map((f) =>
              f.id === fileId
                ? {
                    ...f,
                    name: nextFileName || f.name,
                    modifiedTime: updatedMeta.modifiedTime ?? f.modifiedTime,
                  }
                : f
            ),
            driveSyncStatus: editedDuringSave ? 'dirty' : 'synced',
            driveConflict: null,
            hasUnsavedChanges: editedDuringSave,
            lastSavedAt: new Date().toLocaleTimeString('ko-KR'),
          }));

          if (editedDuringSave) {
            if (driveSaveTimer) window.clearTimeout(driveSaveTimer);
            driveSaveTimer = window.setTimeout(() => {
              driveSaveTimer = null;
              void get().saveCurrentToDrive({ silent: true });
            }, 1000);
          }

          if (mergedWithRemoteBy) {
            get().showToast(
              'success',
              `${mergedWithRemoteBy}님의 변경사항과 자동 병합하여 저장했습니다.`
            );
          } else if (!silent) {
            get().showToast('success', 'Google Drive에 저장되었습니다.');
          }
          return true;
        } catch (err: any) {
          if (err instanceof DriveConflictError) {
            // Automatically fetch remote version, 3-Way merge, and retry saving!
            if (attempt < MAX_MERGE_RETRIES && get().driveBaseDoc) {
              try {
                const remoteLoaded = await loadDriveErdFile(token, fileId);
                const latestBase = get().driveBaseDoc ?? remoteLoaded.document;
                const latestLocal = get().doc;
                const { merged } = mergeErdDocuments(latestBase, latestLocal, remoteLoaded.document);
                mergedWithRemoteBy = remoteLoaded.meta.lastModifiedBy || '팀원';

                set({
                  doc: merged,
                  driveFileName: remoteLoaded.meta.name,
                  driveRevisionId: remoteLoaded.meta.revisionId,
                  driveBaseDoc: cloneDoc(remoteLoaded.document),
                  driveLastModifiedBy: remoteLoaded.meta.lastModifiedBy,
                  driveConflict: null,
                });
                continue;
              } catch {
                // Fall through to conflict banner if remote fetch fails
              }
            }

            set({
              driveSyncStatus: 'conflict',
              driveConflict: {
                remoteRevisionId: err.remoteMeta.revisionId,
                modifiedBy: err.remoteMeta.lastModifiedBy || '다른 사용자',
                modifiedTime: err.remoteMeta.modifiedTime,
              },
            });
            get().showToast('error', err.message);
            return false;
          }

          set({ driveSyncStatus: 'error' });
          get().showToast('error', err?.message || 'Google Drive 저장 중 오류가 발생했습니다.');
          return false;
        }
      }

      return false;
    },

    syncFromDriveNow: async (silent = false) => {
      const { googleAccessToken, driveFileId, showToast } = get();
      if (!googleAccessToken || !driveFileId) return;
      try {
        const loaded = await loadDriveErdFile(googleAccessToken, driveFileId);
        const st = get();

        // If user has active unsaved edits, 3-Way merge remote changes seamlessly instead of overwriting!
        if (st.hasUnsavedChanges && st.role === 'editor' && st.driveBaseDoc) {
          const { merged, summary } = mergeErdDocuments(
            st.driveBaseDoc,
            st.doc,
            loaded.document
          );
          set({
            doc: merged,
            driveFileName: loaded.meta.name,
            driveRevisionId: loaded.meta.revisionId,
            driveBaseDoc: cloneDoc(loaded.document),
            driveLastModifiedBy: loaded.meta.lastModifiedBy,
            driveSyncStatus: 'dirty',
            driveConflict: null,
            hasUnsavedChanges: true,
            role: loaded.role,
            roleLockedByDrive: true,
            lastSavedAt: new Date().toLocaleTimeString('ko-KR'),
          });

          // Schedule auto-save so the merged document is pushed cleanly on top of the new revision
          if (loaded.role === 'editor') {
            if (driveSaveTimer) window.clearTimeout(driveSaveTimer);
            driveSaveTimer = window.setTimeout(() => {
              driveSaveTimer = null;
              void get().saveCurrentToDrive({ silent: true });
            }, 1000);
          }

          if (!silent && summary.hadBothSideChanges) {
            showToast(
              'info',
              `${loaded.meta.lastModifiedBy || '팀원'}님의 변경사항을 내 작업에 자동 병합했습니다.`
            );
          }
          return;
        }

        // Clean sync (Viewer or idle Editor)
        set({
          doc: loaded.document,
          driveFileName: loaded.meta.name,
          driveRevisionId: loaded.meta.revisionId,
          driveBaseDoc: cloneDoc(loaded.document),
          driveLastModifiedBy: loaded.meta.lastModifiedBy,
          driveSyncStatus: 'synced',
          driveConflict: null,
          hasUnsavedChanges: false,
          role: loaded.role,
          roleLockedByDrive: true,
          lastSavedAt: new Date().toLocaleTimeString('ko-KR'),
        });
        if (!silent) {
          showToast(
            'info',
            loaded.meta.lastModifiedBy
              ? `${loaded.meta.lastModifiedBy}님의 최신 변경사항을 반영했습니다.`
              : 'Google Drive에서 최신 내용을 불러왔습니다.'
          );
        }
      } catch (err: any) {
        set({ driveSyncStatus: 'error' });
        if (!silent) showToast('error', err?.message || '최신 파일 불러오기 실패');
      }
    },

    resolveConflictUseRemote: async () => {
      await get().syncFromDriveNow(false);
    },

    resolveConflictOverwriteRemote: async () => {
      await get().saveCurrentToDrive({ silent: false, force: true });
    },

    disconnectDriveFile: () => {
      stopDrivePoller();
      if (driveSaveTimer) window.clearTimeout(driveSaveTimer);
      set({
        driveFileId: null,
        driveFileName: null,
        driveWebViewLink: null,
        driveRevisionId: null,
        driveBaseDoc: null,
        driveLastModifiedBy: '',
        driveSyncStatus: 'local',
        driveConflict: null,
        hasUnsavedChanges: false,
        roleLockedByDrive: false,
      });
      const url = new URL(window.location.href);
      url.searchParams.delete('fileId');
      window.history.replaceState({}, '', url.toString());
      get().showToast('info', 'Google Drive 연결을 해제하고 로컬 편집 모드로 전환했습니다.');
    },
  };
});
