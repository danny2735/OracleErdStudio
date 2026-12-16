import {
  ErdColumn,
  ErdIndex,
  ErdRelation,
  ErdTable,
  OnDeleteAction,
  TABLE_COLORS,
  createId,
} from '../../model/types';

export interface ParseOracleOptions {
  existingTables?: ErdTable[];
}

export interface ParseOracleResult {
  tables: ErdTable[];
  updatedExistingTables: ErdTable[];
  relations: ErdRelation[];
  schema: string;
  stats: {
    tablesCount: number;
    columnsCount: number;
    relationsCount: number;
    commentsCount: number;
    indexesCount: number;
  };
  warnings: string[];
}

interface PendingFk {
  name: string;
  childTableKey: string;
  childColumns: string[];
  parentTableKey: string;
  parentColumns: string[];
  onDelete: OnDeleteAction;
}

/**
 * Splits Oracle SQL script into individual statements, respecting single/double quotes,
 * Oracle alternative quoting q'[...]', line comments (--), block comments (/* ... *\/),
 * and SQL*Plus slash (/) terminators.
 */
export function splitOracleStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let i = 0;
  const len = sql.length;

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) {
      statements.push(trimmed);
    }
    current = '';
  };

  while (i < len) {
    const ch = sql[i];
    const next = i + 1 < len ? sql[i + 1] : '';

    // Line comment --
    if (ch === '-' && next === '-') {
      while (i < len && sql[i] !== '\n') i++;
      current += '\n';
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(sql[i] === '*' && sql[i + 1] === '/')) {
        i++;
      }
      i += 2;
      current += ' ';
      continue;
    }

    // Oracle alternative quote literal q'[...]' / Q'(...)'
    if ((ch === 'q' || ch === 'Q') && next === "'" && i + 2 < len) {
      const openDelim = sql[i + 2];
      const closeDelimMap: Record<string, string> = {
        '[': ']',
        '(': ')',
        '{': '}',
        '<': '>',
      };
      const closeDelim = closeDelimMap[openDelim] ?? openDelim;
      current += sql.slice(i, i + 3);
      i += 3;
      while (i < len) {
        if (sql[i] === closeDelim && sql[i + 1] === "'") {
          current += closeDelim + "'";
          i += 2;
          break;
        }
        current += sql[i++];
      }
      continue;
    }

    // Single-quoted string literal
    if (ch === "'") {
      current += ch;
      i++;
      while (i < len) {
        if (sql[i] === "'") {
          current += "'";
          i++;
          if (sql[i] === "'") {
            current += "'";
            i++;
            continue;
          }
          break;
        }
        current += sql[i++];
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      current += ch;
      i++;
      while (i < len) {
        current += sql[i];
        if (sql[i] === '"') {
          i++;
          if (sql[i] === '"') {
            current += '"';
            i++;
            continue;
          }
          break;
        }
        i++;
      }
      continue;
    }

    // Semicolon statement separator
    if (ch === ';') {
      pushCurrent();
      i++;
      continue;
    }

    // SQL*Plus standalone slash on a line
    if (ch === '\n') {
      let j = i + 1;
      while (j < len && (sql[j] === ' ' || sql[j] === '\t' || sql[j] === '\r')) j++;
      if (sql[j] === '/') {
        let k = j + 1;
        while (k < len && (sql[k] === ' ' || sql[k] === '\t' || sql[k] === '\r')) k++;
        if (k >= len || sql[k] === '\n') {
          pushCurrent();
          i = k;
          continue;
        }
      }
    }

    current += ch;
    i++;
  }

  pushCurrent();
  return statements;
}

/**
 * Unquotes a single SQL identifier (preserving case if quoted, uppercasing if unquoted).
 */
export function normalizeIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/""/g, '"');
  }
  return trimmed.toUpperCase();
}

/**
 * Parses [schema.]object or [schema.]table.column identifiers cleanly.
 */
function parseQualifiedName(raw: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      inQuote = !inQuote;
      cur += ch;
    } else if (ch === '.' && !inQuote) {
      parts.push(normalizeIdentifier(cur));
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) {
    parts.push(normalizeIdentifier(cur));
  }
  return parts;
}

/**
 * Decodes an Oracle single-quoted literal (or q'[...]' literal) into a JS string.
 */
function decodeOracleString(raw: string): string {
  const trimmed = raw.trim();
  if ((trimmed.startsWith("q'") || trimmed.startsWith("Q'")) && trimmed.endsWith("'") && trimmed.length >= 5) {
    return trimmed.slice(3, -2);
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

/**
 * Finds the matching closing parenthesis index for the '(' at startIdx.
 */
function findMatchingParen(text: string, startIdx: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (inSingle) {
      if (ch === "'") {
        if (text[i + 1] === "'") {
          i++;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (inDouble) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          i++;
        } else {
          inDouble = false;
        }
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Splits a comma-separated list at parenthesis depth 0, respecting quotes.
 */
function splitTopLevelCommas(body: string): string[] {
  const items: string[] = [];
  let cur = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inSingle) {
      cur += ch;
      if (ch === "'") {
        if (body[i + 1] === "'") {
          cur += body[++i];
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (inDouble) {
      cur += ch;
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cur += body[++i];
        } else {
          inDouble = false;
        }
      }
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      cur += ch;
    } else if (ch === '"') {
      inDouble = true;
      cur += ch;
    } else if (ch === '(') {
      depth++;
      cur += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      if (cur.trim()) items.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}

/**
 * Extracts a single SQL identifier (quoted or unquoted) from the beginning of text.
 */
function consumeIdentifier(text: string): { name: string; rest: string } | null {
  const trimmed = text.trimStart();
  if (!trimmed) return null;
  if (trimmed[0] === '"') {
    let i = 1;
    while (i < trimmed.length) {
      if (trimmed[i] === '"') {
        if (trimmed[i + 1] === '"') {
          i += 2;
          continue;
        }
        return {
          name: normalizeIdentifier(trimmed.slice(0, i + 1)),
          rest: trimmed.slice(i + 1).trimStart(),
        };
      }
      i++;
    }
    return null;
  }
  const m = trimmed.match(/^([A-Za-z_#$][A-Za-z0-9_#$]*)/);
  if (!m) return null;
  return {
    name: m[1].toUpperCase(),
    rest: trimmed.slice(m[0].length).trimStart(),
  };
}

/**
 * Parses an Oracle data type from the beginning of a column tail string,
 * returning { dataType, rest }.
 */
function consumeOracleDataType(text: string): { dataType: string; rest: string } {
  const trimmed = text.trimStart();

  // Multi-word Oracle data types (longest match first)
  const multiWordPatterns = [
    /^TIMESTAMP(?:\s*\(\s*\d+\s*\))?\s+WITH\s+LOCAL\s+TIME\s+ZONE/i,
    /^TIMESTAMP(?:\s*\(\s*\d+\s*\))?\s+WITH\s+TIME\s+ZONE/i,
    /^INTERVAL\s+YEAR(?:\s*\(\s*\d+\s*\))?\s+TO\s+MONTH/i,
    /^INTERVAL\s+DAY(?:\s*\(\s*\d+\s*\))?\s+TO\s+SECOND(?:\s*\(\s*\d+\s*\))?/i,
    /^NATIONAL\s+CHARACTER\s+VARYING(?:\s*\([^)]*\))?/i,
    /^NATIONAL\s+CHAR\s+VARYING(?:\s*\([^)]*\))?/i,
    /^CHARACTER\s+VARYING(?:\s*\([^)]*\))?/i,
    /^CHAR\s+VARYING(?:\s*\([^)]*\))?/i,
    /^NCHAR\s+VARYING(?:\s*\([^)]*\))?/i,
    /^DOUBLE\s+PRECISION/i,
    /^LONG\s+RAW/i,
  ];

  for (const pat of multiWordPatterns) {
    const m = trimmed.match(pat);
    if (m) {
      return {
        dataType: m[0].replace(/\s+/g, ' ').trim().toUpperCase(),
        rest: trimmed.slice(m[0].length).trimStart(),
      };
    }
  }

  // Standard single-word (or schema.type) with optional (...) precision/scale/char semantics
  const m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_$.]*)/);
  if (!m) {
    return { dataType: 'VARCHAR2(100)', rest: trimmed };
  }
  let end = m[0].length;
  let after = trimmed.slice(end);
  const parenMatch = after.match(/^\s*\(/);
  if (parenMatch) {
    const openIdx = end + parenMatch[0].length - 1;
    const closeIdx = findMatchingParen(trimmed, openIdx);
    if (closeIdx !== -1) {
      end = closeIdx + 1;
    }
  }

  const rawType = trimmed.slice(0, end).replace(/\s+/g, ' ').replace(/\s*\(\s*/g, '(').replace(/\s*\)/g, ')').trim();
  return {
    dataType: rawType.toUpperCase(),
    rest: trimmed.slice(end).trimStart(),
  };
}

/**
 * Extracts DEFAULT expression from column constraint clauses cleanly,
 * stopping before known Oracle constraint keywords at paren depth 0.
 */
function extractDefaultValue(rest: string): { value: string; remaining: string } | null {
  const m = rest.match(/\bDEFAULT(?:\s+ON\s+NULL)?\s+/i);
  if (!m || m.index === undefined) return null;

  const start = m.index + m[0].length;
  let i = start;
  let depth = 0;
  let inSingle = false;

  const stopKeywords =
    /^(NOT\s+NULL|NULL|PRIMARY\s+KEY|UNIQUE|CHECK|CONSTRAINT|REFERENCES|ENABLE|DISABLE|DEFERRABLE|NOT\s+DEFERRABLE|GENERATED|ENCRYPT|VISIBLE|INVISIBLE|COMMENT)\b/i;

  while (i < rest.length) {
    const ch = rest[i];
    if (inSingle) {
      if (ch === "'") {
        if (rest[i + 1] === "'") {
          i += 2;
          continue;
        }
        inSingle = false;
      }
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      i++;
      continue;
    }
    if (ch === '(') {
      depth++;
      i++;
      continue;
    }
    if (ch === ')') {
      if (depth === 0) break;
      depth--;
      i++;
      continue;
    }
    if (depth === 0 && (i === start || /\s/.test(rest[i - 1]))) {
      const slice = rest.slice(i);
      if (stopKeywords.test(slice)) {
        break;
      }
    }
    i++;
  }

  const value = rest.slice(start, i).trim();
  const remaining = (rest.slice(0, m.index) + ' ' + rest.slice(i)).trim();
  return { value, remaining };
}

function parseOnDelete(clause: string): OnDeleteAction {
  if (/\bON\s+DELETE\s+CASCADE\b/i.test(clause)) return 'CASCADE';
  if (/\bON\s+DELETE\s+SET\s+NULL\b/i.test(clause)) return 'SET NULL';
  return 'NO ACTION';
}

function parseColumnList(listStr: string): string[] {
  return splitTopLevelCommas(listStr)
    .map((item) => {
      // Strip ASC / DESC or index expressions
      const cleaned = item.replace(/\s+(ASC|DESC)\s*$/i, '').trim();
      return normalizeIdentifier(cleaned);
    })
    .filter(Boolean);
}

function deriveLogicalNameFromComment(comment: string): string {
  const firstLine = comment.split(/\r?\n/)[0].trim();
  if (!firstLine) return '';
  // If user wrote "논리명 - 상세설명" or "논리명: 상세설명", keep logical name concise
  const sepMatch = firstLine.match(/^([^:-]{1,40})\s*(?:[-:])\s+(.+)$/);
  if (sepMatch) {
    return sepMatch[1].trim();
  }
  return firstLine.length > 40 ? firstLine.slice(0, 40) : firstLine;
}

function parseTableConstraint(
  clause: string,
  table: ErdTable,
  tableKey: string,
  pendingFks: PendingFk[]
): boolean {
  const trimmed = clause.trim();
  const isConstraintStart = /^(CONSTRAINT\b|PRIMARY\s+KEY\b|FOREIGN\s+KEY\b|UNIQUE\b|CHECK\b|SUPPLEMENTAL\b|PERIOD\s+FOR\b)/i.test(
    trimmed
  );
  if (!isConstraintStart) return false;

  let rest = trimmed;
  let constraintName = '';
  const nameMatch = rest.match(/^CONSTRAINT\s+("[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)\s+/i);
  if (nameMatch) {
    constraintName = normalizeIdentifier(nameMatch[1]);
    rest = rest.slice(nameMatch[0].length).trimStart();
  }

  // PRIMARY KEY (col1, col2)
  const pkMatch = rest.match(/^PRIMARY\s+KEY\s*\(([^)]+)\)/i);
  if (pkMatch) {
    const pkCols = parseColumnList(pkMatch[1]);
    for (const colName of pkCols) {
      const col = table.columns.find((c) => c.name.toUpperCase() === colName.toUpperCase());
      if (col) {
        col.pk = true;
        col.notNull = true;
      }
    }
    return true;
  }

  // FOREIGN KEY (c1, c2) REFERENCES [schema.]parent [(p1, p2)] [ON DELETE ...]
  const fkMatch = rest.match(
    /^FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s*(?:\(([^)]+)\))?(.*)$/i
  );
  if (fkMatch) {
    const childCols = parseColumnList(fkMatch[1]);
    const refParts = parseQualifiedName(fkMatch[2]);
    const parentTableName = refParts[refParts.length - 1];
    const parentCols = fkMatch[3] ? parseColumnList(fkMatch[3]) : [];
    const tail = fkMatch[4] || '';
    pendingFks.push({
      name: constraintName || `FK_${table.name}_${parentTableName}`,
      childTableKey: tableKey,
      childColumns: childCols,
      parentTableKey: parentTableName.toUpperCase(),
      parentColumns: parentCols,
      onDelete: parseOnDelete(tail),
    });
    return true;
  }

  // UNIQUE (c1, c2)
  const ukMatch = rest.match(/^UNIQUE\s*\(([^)]+)\)/i);
  if (ukMatch) {
    const ukCols = parseColumnList(ukMatch[1]);
    if (ukCols.length === 1) {
      const col = table.columns.find((c) => c.name.toUpperCase() === ukCols[0].toUpperCase());
      if (col) col.unique = true;
    }
    if (ukCols.length > 0) {
      const idxName = constraintName || `UK_${table.name}_${ukCols.join('_')}`;
      if (!table.indexes.some((ix) => ix.name.toUpperCase() === idxName.toUpperCase())) {
        table.indexes.push({
          id: createId('idx'),
          name: idxName,
          columns: ukCols,
          unique: true,
        });
      }
    }
    return true;
  }

  // CHECK (...) — attach to single column if obvious, otherwise ignore gracefully
  return true;
}

function parseColumnDefinition(
  clause: string,
  table: ErdTable,
  tableKey: string,
  pendingFks: PendingFk[]
): ErdColumn | null {
  const idRes = consumeIdentifier(clause);
  if (!idRes) return null;

  const colName = idRes.name;
  const { dataType, rest: initialRest } = consumeOracleDataType(idRes.rest);
  let rest = initialRest;

  // Check and strip GENERATED ... AS IDENTITY BEFORE extracting DEFAULT
  // (otherwise "BY DEFAULT AS IDENTITY" would be mistaken for a DEFAULT clause)
  const identityPattern =
    /\bGENERATED\s+(?:ALWAYS|BY\s+DEFAULT(?:\s+ON\s+NULL)?)\s+AS\s+IDENTITY(?:\s*\([^)]*\))?/i;
  const autoIncrement = identityPattern.test(rest);
  if (autoIncrement) {
    rest = rest.replace(identityPattern, ' ').trim();
  }

  let defaultValue = '';
  const defRes = extractDefaultValue(rest);
  if (defRes) {
    defaultValue = defRes.value;
    rest = defRes.remaining;
  }

  // Extract inline CHECK (...)
  let checkExpr: string | undefined;
  const checkMatch = rest.match(/\bCHECK\s*\(/i);
  if (checkMatch && checkMatch.index !== undefined) {
    const openIdx = checkMatch.index + checkMatch[0].length - 1;
    const closeIdx = findMatchingParen(rest, openIdx);
    if (closeIdx !== -1) {
      checkExpr = rest.slice(openIdx + 1, closeIdx).trim();
    }
  }

  // Extract inline REFERENCES
  const refMatch = rest.match(
    /(?:CONSTRAINT\s+("[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)\s+)?REFERENCES\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s*(?:\(([^)]+)\))?(.*)$/i
  );
  if (refMatch) {
    const fkName = refMatch[1] ? normalizeIdentifier(refMatch[1]) : '';
    const refParts = parseQualifiedName(refMatch[2]);
    const parentTableName = refParts[refParts.length - 1];
    const parentCols = refMatch[3] ? parseColumnList(refMatch[3]) : [];
    pendingFks.push({
      name: fkName || `FK_${table.name}_${parentTableName}`,
      childTableKey: tableKey,
      childColumns: [colName],
      parentTableKey: parentTableName.toUpperCase(),
      parentColumns: parentCols,
      onDelete: parseOnDelete(refMatch[4] || ''),
    });
  }

  // Extract optional inline COMMENT '...' (non-Oracle convenience)
  let comment = '';
  let logicalName = '';
  const inlineCommentMatch = rest.match(/\bCOMMENT\s+('(?:''|[^'])*')/i);
  if (inlineCommentMatch) {
    comment = decodeOracleString(inlineCommentMatch[1]);
    logicalName = deriveLogicalNameFromComment(comment);
  }

  const pk = /\bPRIMARY\s+KEY\b/i.test(rest);
  const notNull = pk || autoIncrement || /\bNOT\s+NULL\b/i.test(rest);
  const unique = /\bUNIQUE\b/i.test(rest);

  return {
    id: createId('col'),
    name: colName,
    logicalName,
    type: dataType,
    pk,
    fk: false,
    notNull,
    unique,
    autoIncrement,
    defaultValue,
    comment,
    checkExpr,
  };
}

/**
 * Parses an Oracle DDL script into ERD tables, columns, indexes, comments, and relations.
 * When `options.existingTables` is provided, supports incremental multi-file import:
 * new tables can reference existing tables via FOREIGN KEY, and standalone
 * ALTER TABLE / COMMENT ON / CREATE INDEX statements can also target existing tables.
 */
export function parseOracleDDL(sql: string, options: ParseOracleOptions = {}): ParseOracleResult {
  const statements = splitOracleStatements(sql);
  const newTableMap = new Map<string, ErdTable>();
  const existingTableMap = new Map<string, ErdTable>();
  const touchedExistingKeys = new Set<string>();

  if (options.existingTables) {
    for (const t of options.existingTables) {
      // Deep clone so parser never mutates caller state
      existingTableMap.set(t.name.toUpperCase(), JSON.parse(JSON.stringify(t)) as ErdTable);
    }
  }

  const findTable = (key: string): ErdTable | undefined => {
    const upper = key.toUpperCase();
    return newTableMap.get(upper) ?? existingTableMap.get(upper);
  };

  const markIfExisting = (key: string) => {
    const upper = key.toUpperCase();
    if (!newTableMap.has(upper) && existingTableMap.has(upper)) {
      touchedExistingKeys.add(upper);
    }
  };

  const pendingFks: PendingFk[] = [];
  const warnings: string[] = [];
  let detectedSchema = '';
  let commentsCount = 0;
  let indexesCount = 0;

  for (const stmt of statements) {
    // 1. CREATE TABLE
    const createTableMatch = stmt.match(
      /^CREATE\s+(?:(?:GLOBAL|PRIVATE)\s+TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s*\(/i
    );
    if (createTableMatch) {
      const qualParts = parseQualifiedName(createTableMatch[1]);
      const tableSchema = qualParts.length > 1 ? qualParts[0] : '';
      const tableName = qualParts[qualParts.length - 1];
      if (tableSchema && !detectedSchema) detectedSchema = tableSchema;

      const openParenIdx = createTableMatch[0].length - 1;
      const closeParenIdx = findMatchingParen(stmt, openParenIdx);
      if (closeParenIdx === -1) {
        warnings.push(`테이블 ${tableName}의 괄호가 올바르게 닫히지 않았습니다.`);
        continue;
      }

      const body = stmt.slice(openParenIdx + 1, closeParenIdx);
      const clauses = splitTopLevelCommas(body);
      const tableKey = tableName.toUpperCase();
      const colorIndex = existingTableMap.size + newTableMap.size;
      const color = TABLE_COLORS[colorIndex % TABLE_COLORS.length].value;

      const table: ErdTable = {
        id: createId('tbl'),
        name: tableName,
        logicalName: '',
        comment: '',
        schema: tableSchema || undefined,
        color,
        x: 0,
        y: 0,
        columns: [],
        indexes: [],
      };

      const deferredTableConstraints: string[] = [];
      for (const clause of clauses) {
        const trimmed = clause.trim();
        if (!trimmed) continue;
        if (
          /^(CONSTRAINT\b|PRIMARY\s+KEY\b|FOREIGN\s+KEY\b|UNIQUE\b|CHECK\b|SUPPLEMENTAL\b|PERIOD\s+FOR\b)/i.test(
            trimmed
          )
        ) {
          deferredTableConstraints.push(trimmed);
        } else {
          const col = parseColumnDefinition(trimmed, table, tableKey, pendingFks);
          if (col) table.columns.push(col);
        }
      }

      for (const c of deferredTableConstraints) {
        parseTableConstraint(c, table, tableKey, pendingFks);
      }

      newTableMap.set(tableKey, table);
      continue;
    }

    // 2. COMMENT ON TABLE [schema.]table IS '...'
    const commentTableMatch = stmt.match(
      /^COMMENT\s+ON\s+TABLE\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s+IS\s+((?:[qQ]'(?:[\s\S]*?)'|'(?:''|[^'])*'))\s*$/i
    );
    if (commentTableMatch) {
      const qualParts = parseQualifiedName(commentTableMatch[1]);
      const tableName = qualParts[qualParts.length - 1];
      const table = findTable(tableName);
      const text = decodeOracleString(commentTableMatch[2]);
      if (table) {
        table.comment = text;
        if (!table.logicalName) {
          table.logicalName = deriveLogicalNameFromComment(text);
        }
        markIfExisting(tableName);
        commentsCount++;
      } else {
        warnings.push(`COMMENT ON TABLE 대상 테이블을 찾을 수 없습니다: ${tableName}`);
      }
      continue;
    }

    // 3. COMMENT ON COLUMN [schema.]table.column IS '...'
    const commentColMatch = stmt.match(
      /^COMMENT\s+ON\s+COLUMN\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)){1,2})\s+IS\s+((?:[qQ]'(?:[\s\S]*?)'|'(?:''|[^'])*'))\s*$/i
    );
    if (commentColMatch) {
      const qualParts = parseQualifiedName(commentColMatch[1]);
      if (qualParts.length >= 2) {
        const colName = qualParts[qualParts.length - 1];
        const tableName = qualParts[qualParts.length - 2];
        const table = findTable(tableName);
        const text = decodeOracleString(commentColMatch[2]);
        if (table) {
          const col = table.columns.find((c) => c.name.toUpperCase() === colName.toUpperCase());
          if (col) {
            col.comment = text;
            if (!col.logicalName) {
              col.logicalName = deriveLogicalNameFromComment(text);
            }
            markIfExisting(tableName);
            commentsCount++;
          } else {
            warnings.push(`COMMENT ON COLUMN 대상 컬럼을 찾을 수 없습니다: ${tableName}.${colName}`);
          }
        } else {
          warnings.push(`COMMENT ON COLUMN 대상 테이블을 찾을 수 없습니다: ${tableName}`);
        }
      }
      continue;
    }

    // 4. ALTER TABLE [schema.]table ADD ... / MODIFY ...
    const alterMatch = stmt.match(
      /^ALTER\s+TABLE\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s+(ADD|MODIFY)\s+([\s\S]+)$/i
    );
    if (alterMatch) {
      const qualParts = parseQualifiedName(alterMatch[1]);
      const tableName = qualParts[qualParts.length - 1];
      const tableKey = tableName.toUpperCase();
      const table = findTable(tableKey);
      const action = alterMatch[2].toUpperCase();
      let payload = alterMatch[3].trim();

      if (!table) {
        warnings.push(`ALTER TABLE 대상 테이블을 찾을 수 없습니다: ${tableName}`);
        continue;
      }

      if (action === 'ADD') {
        // Handle parenthesized ADD (...)
        if (payload.startsWith('(')) {
          const closeIdx = findMatchingParen(payload, 0);
          if (closeIdx !== -1) {
            const inner = payload.slice(1, closeIdx);
            for (const sub of splitTopLevelCommas(inner)) {
              if (!parseTableConstraint(sub, table, tableKey, pendingFks)) {
                const col = parseColumnDefinition(sub, table, tableKey, pendingFks);
                if (col) table.columns.push(col);
              }
            }
          }
        } else {
          if (!parseTableConstraint(payload, table, tableKey, pendingFks)) {
            const col = parseColumnDefinition(payload, table, tableKey, pendingFks);
            if (col) table.columns.push(col);
          }
        }
        markIfExisting(tableKey);
      } else if (action === 'MODIFY') {
        if (payload.startsWith('(')) {
          const closeIdx = findMatchingParen(payload, 0);
          if (closeIdx !== -1) payload = payload.slice(1, closeIdx);
        }
        for (const sub of splitTopLevelCommas(payload)) {
          const idRes = consumeIdentifier(sub);
          if (!idRes) continue;
          const col = table.columns.find((c) => c.name.toUpperCase() === idRes.name.toUpperCase());
          if (col) {
            if (/\bNOT\s+NULL\b/i.test(idRes.rest)) col.notNull = true;
            else if (/\bNULL\b/i.test(idRes.rest)) col.notNull = false;
            markIfExisting(tableKey);
          }
        }
      }
      continue;
    }

    // 5. CREATE [UNIQUE | BITMAP] INDEX [schema.]idx_name ON [schema.]table_name (cols...)
    const idxMatch = stmt.match(
      /^CREATE\s+(UNIQUE\s+)?(?:BITMAP\s+)?INDEX\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s+ON\s+((?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*)(?:\.(?:"[^"]+"|[A-Za-z_#$][A-Za-z0-9_#$]*))?)\s*\(([^)]+)\)/i
    );
    if (idxMatch) {
      const isUnique = Boolean(idxMatch[1]);
      const idxParts = parseQualifiedName(idxMatch[2]);
      const idxName = idxParts[idxParts.length - 1];
      const tblParts = parseQualifiedName(idxMatch[3]);
      const tblName = tblParts[tblParts.length - 1];
      const cols = parseColumnList(idxMatch[4]);
      const table = findTable(tblName);
      if (table && cols.length > 0) {
        if (!table.indexes.some((ix) => ix.name.toUpperCase() === idxName.toUpperCase())) {
          const newIdx: ErdIndex = {
            id: createId('idx'),
            name: idxName,
            columns: cols,
            unique: isUnique,
          };
          table.indexes.push(newIdx);
          indexesCount++;
          markIfExisting(tblName);
        }
        if (isUnique && cols.length === 1) {
          const col = table.columns.find((c) => c.name.toUpperCase() === cols[0].toUpperCase());
          if (col) {
            col.unique = true;
            markIfExisting(tblName);
          }
        }
      }
      continue;
    }
  }

  // Resolve deferred FK relations (supports cross-file references to existingTables!)
  const relations: ErdRelation[] = [];
  for (const fk of pendingFks) {
    const childTable = findTable(fk.childTableKey);
    const parentTable = findTable(fk.parentTableKey);
    if (!childTable || !parentTable) {
      warnings.push(
        `외래키 ${fk.name}의 참조 테이블(${fk.parentTableKey})을 찾을 수 없어 관계선을 생성하지 못했습니다.`
      );
      continue;
    }

    const childCols = fk.childColumns
      .map((name) => childTable.columns.find((c) => c.name.toUpperCase() === name.toUpperCase()))
      .filter((c): c is ErdColumn => Boolean(c));

    let parentCols: ErdColumn[];
    if (fk.parentColumns.length > 0) {
      parentCols = fk.parentColumns
        .map((name) => parentTable.columns.find((c) => c.name.toUpperCase() === name.toUpperCase()))
        .filter((c): c is ErdColumn => Boolean(c));
    } else {
      parentCols = parentTable.columns.filter((c) => c.pk);
    }

    if (childCols.length === 0 || parentCols.length === 0) {
      warnings.push(`외래키 ${fk.name}의 컬럼 매핑을 완료할 수 없습니다.`);
      continue;
    }

    for (const col of childCols) {
      col.fk = true;
    }
    markIfExisting(fk.childTableKey);

    const identifying = childCols.every((c) => c.pk);
    const parentOptional = childCols.some((c) => !c.notNull);
    const childPkIds = childTable.columns.filter((c) => c.pk).map((c) => c.id);
    const isExactPk =
      childCols.length === childPkIds.length &&
      childCols.every((c) => childPkIds.includes(c.id));
    const isUniqueSingle = childCols.length === 1 && childCols[0].unique;
    const cardinality = isExactPk || isUniqueSingle ? '1:1' : '1:N';

    relations.push({
      id: createId('rel'),
      name: fk.name,
      parentTableId: parentTable.id,
      childTableId: childTable.id,
      parentColumnIds: parentCols.map((c) => c.id),
      childColumnIds: childCols.map((c) => c.id),
      identifying,
      cardinality,
      parentOptional,
      childOptional: true,
      onDelete: fk.onDelete,
    });
  }

  // Initial grid placement for newly created tables
  const tables = Array.from(newTableMap.values());
  const colsPerRow = Math.max(2, Math.ceil(Math.sqrt(tables.length || 1)));
  tables.forEach((tbl, idx) => {
    const colIdx = idx % colsPerRow;
    const rowIdx = Math.floor(idx / colsPerRow);
    tbl.x = 60 + colIdx * 430;
    tbl.y = 60 + rowIdx * 340;
  });

  const updatedExistingTables = Array.from(touchedExistingKeys)
    .map((key) => existingTableMap.get(key))
    .filter((t): t is ErdTable => Boolean(t));

  const columnsCount = tables.reduce((acc, t) => acc + t.columns.length, 0);

  return {
    tables,
    updatedExistingTables,
    relations,
    schema: detectedSchema,
    stats: {
      tablesCount: tables.length,
      columnsCount,
      relationsCount: relations.length,
      commentsCount,
      indexesCount,
    },
    warnings,
  };
}
