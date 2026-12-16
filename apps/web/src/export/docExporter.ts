import { ErdDocument } from '../model/types';

function escHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportMarkdownSpec(doc: ErdDocument): string {
  const lines: string[] = [];
  lines.push(`# ${doc.name} — Oracle 테이블 정의서`);
  lines.push('');
  if (doc.schema) lines.push(`- **Schema**: \`${doc.schema}\``);
  lines.push(`- **테이블 수**: ${doc.tables.length}개`);
  lines.push(`- **관계 수**: ${doc.relations.length}개`);
  lines.push(`- **생성일시**: ${new Date().toLocaleString('ko-KR')}`);
  lines.push('');

  for (const tbl of doc.tables) {
    lines.push(`## ${tbl.name}${tbl.logicalName ? ` (${tbl.logicalName})` : ''}`);
    if (tbl.comment && tbl.comment !== tbl.logicalName) {
      lines.push(`> ${tbl.comment}`);
    }
    lines.push('');
    lines.push('| No | 컬럼명(물리) | 논리명 | 데이터 타입 | Key | NN | Default | 설명(Comment) |');
    lines.push('|---:|---|---|---|---|:---:|---|---|');
    tbl.columns.forEach((col, i) => {
      const keys = [col.pk ? 'PK' : '', col.fk ? 'FK' : '', col.unique && !col.pk ? 'UK' : '']
        .filter(Boolean)
        .join(', ');
      lines.push(
        `| ${i + 1} | \`${col.name}\` | ${col.logicalName || '-'} | \`${col.type}\` | ${keys || '-'} | ${
          col.notNull || col.pk ? 'Y' : 'N'
        } | ${col.defaultValue ? `\`${col.defaultValue}\`` : '-'} | ${(col.comment || '').replace(/\|/g, '\\|')} |`
      );
    });
    if (tbl.indexes.length > 0) {
      lines.push('');
      lines.push('**인덱스**:');
      for (const ix of tbl.indexes) {
        lines.push(`- \`${ix.name}\` (${ix.unique ? 'UNIQUE' : 'INDEX'}): \`${ix.columns.join(', ')}\``);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function exportHtmlSpec(doc: ErdDocument): string {
  const tableSections = doc.tables
    .map((tbl) => {
      const rows = tbl.columns
        .map((col, idx) => {
          const keys = [col.pk ? 'PK' : '', col.fk ? 'FK' : '', col.unique && !col.pk ? 'UK' : '']
            .filter(Boolean)
            .join(', ');
          return `
            <tr>
              <td class="num">${idx + 1}</td>
              <td><code>${escHtml(col.name)}</code></td>
              <td>${escHtml(col.logicalName || '-')}</td>
              <td><code>${escHtml(col.type)}</code></td>
              <td class="center">${escHtml(keys || '-')}</td>
              <td class="center">${col.notNull || col.pk ? 'Y' : 'N'}</td>
              <td><code>${escHtml(col.defaultValue || '-')}</code></td>
              <td>${escHtml(col.comment || '')}</td>
            </tr>`;
        })
        .join('');

      return `
        <section class="table-card">
          <div class="table-header" style="border-left: 5px solid ${escHtml(tbl.color)}">
            <h2>${escHtml(tbl.name)} <span class="logical">${escHtml(tbl.logicalName)}</span></h2>
            ${tbl.comment ? `<p class="comment">${escHtml(tbl.comment)}</p>` : ''}
          </div>
          <table>
            <thead>
              <tr>
                <th>No</th>
                <th>물리 컬럼명</th>
                <th>논리명</th>
                <th>Oracle 타입</th>
                <th>Key</th>
                <th>NN</th>
                <th>Default</th>
                <th>설명 (Comment)</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(doc.name)} - 테이블 정의서</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif; margin: 32px; color: #0f172a; background: #f8fafc; }
    header { margin-bottom: 28px; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
    h1 { margin: 0 0 8px 0; font-size: 24px; }
    .meta { font-size: 13px; color: #475569; display: flex; gap: 20px; }
    .table-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 24px; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,.04); }
    .table-header { padding: 14px 18px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
    .table-header h2 { margin: 0; font-size: 17px; }
    .logical { color: #0369a1; font-weight: 500; margin-left: 8px; font-size: 14px; }
    .comment { margin: 4px 0 0 0; font-size: 13px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; color: #334155; }
    .num, .center { text-align: center; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; }
    @media print { body { background: #fff; margin: 12px; } .table-card { break-inside: avoid; } }
  </style>
</head>
<body>
  <header>
    <h1>${escHtml(doc.name)} — Oracle 테이블 정의서</h1>
    <div class="meta">
      <span>Schema: <strong>${escHtml(doc.schema || '-')}</strong></span>
      <span>테이블: <strong>${doc.tables.length}</strong>개</span>
      <span>관계: <strong>${doc.relations.length}</strong>개</span>
      <span>생성일시: ${new Date().toLocaleString('ko-KR')}</span>
    </div>
  </header>
  ${tableSections}
</body>
</html>`;
}

export function exportCsvSpec(doc: ErdDocument): string {
  const escCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
  const rows: string[] = [
    ['테이블물리명', '테이블논리명', '컬럼물리명', '컬럼논리명', '데이터타입', 'PK', 'FK', 'NOT NULL', 'UNIQUE', 'DEFAULT', 'COMMENT']
      .map(escCsv)
      .join(','),
  ];

  for (const tbl of doc.tables) {
    for (const col of tbl.columns) {
      rows.push(
        [
          tbl.name,
          tbl.logicalName,
          col.name,
          col.logicalName,
          col.type,
          col.pk ? 'Y' : '',
          col.fk ? 'Y' : '',
          col.notNull || col.pk ? 'Y' : '',
          col.unique ? 'Y' : '',
          col.defaultValue,
          col.comment,
        ]
          .map(escCsv)
          .join(',')
      );
    }
  }
  // Prepend UTF-8 BOM for clean Excel Korean rendering
  return '\uFEFF' + rows.join('\r\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
