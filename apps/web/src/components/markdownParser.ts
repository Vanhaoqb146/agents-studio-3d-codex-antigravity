export type TableAlign = 'left' | 'center' | 'right';

export type BlockNode =
  | { type: 'code'; lang: string; code: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'table'; headers: string[]; alignments: TableAlign[]; rows: string[][] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; lines: string[] };

const HR_PATTERN = /^([-*_])(?:\s*\1){2,}$/;
const HEADING_PATTERN = /^(#{1,6})\s+(.+)$/;
const UL_PATTERN = /^[-*+•]\s+/;
const OL_PATTERN = /^\d+\.\s+/;
const BLOCKQUOTE_PATTERN = /^>\s?/;

/**
 * Splits a Markdown GFM table row into trimmed cells, preserving pipes inside inline code spans
 * and escaped pipes (`\|`).
 */
export function splitTableRowCells(line: string): string[] {
  let raw = line.trim();
  if (raw.startsWith('|')) {
    raw = raw.slice(1);
  }
  if (raw.endsWith('|') && !raw.endsWith('\\|')) {
    raw = raw.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  let inCodeSpan = false;

  for (let idx = 0; idx < raw.length; idx += 1) {
    const ch = raw[idx] ?? '';
    const next = raw[idx + 1] ?? '';

    if (ch === '\\' && next === '|') {
      current += '|';
      idx += 1;
      continue;
    }

    if (ch === '`') {
      inCodeSpan = !inCodeSpan;
      current += ch;
      continue;
    }

    if (ch === '|' && !inCodeSpan) {
      cells.push(current.trim());
      current = '';
      continue;
    }

    current += ch;
  }

  cells.push(current.trim());
  return cells;
}

export function parseTableAlignments(separatorLine: string): TableAlign[] | null {
  const trimmed = separatorLine.trim();
  if (!trimmed.includes('|')) {
    return null;
  }
  const cells = splitTableRowCells(trimmed);
  if (cells.length === 0) {
    return null;
  }

  const alignments: TableAlign[] = [];
  for (const cell of cells) {
    const cleaned = cell.trim();
    if (!/^:?-{2,}:?$/.test(cleaned)) {
      return null;
    }
    const startsColon = cleaned.startsWith(':');
    const endsColon = cleaned.endsWith(':');
    if (startsColon && endsColon) {
      alignments.push('center');
    } else if (endsColon) {
      alignments.push('right');
    } else {
      alignments.push('left');
    }
  }
  return alignments;
}

function isTableStart(lines: string[], index: number): boolean {
  const headerLine = (lines[index] ?? '').trim();
  const separatorLine = (lines[index + 1] ?? '').trim();
  if (!headerLine.includes('|') || !separatorLine) {
    return false;
  }
  const alignments = parseTableAlignments(separatorLine);
  if (!alignments) {
    return false;
  }
  const headers = splitTableRowCells(headerLine);
  return headers.length > 0 && headers.length === alignments.length;
}

function normalizeRowCells(cells: string[], columnCount: number): string[] {
  if (cells.length === columnCount) {
    return cells;
  }
  if (cells.length < columnCount) {
    return [...cells, ...Array<string>(columnCount - cells.length).fill('')];
  }
  return [
    ...cells.slice(0, columnCount - 1),
    cells.slice(columnCount - 1).join(' | '),
  ];
}

export function parseMarkdownBlocks(raw: string): BlockNode[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    const headingMatch = HEADING_PATTERN.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1]?.length ?? 3,
        text: headingMatch[2] ?? '',
      });
      i += 1;
      continue;
    }

    if (HR_PATTERN.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    if (isTableStart(lines, i)) {
      const headers = splitTableRowCells(lines[i] ?? '');
      const alignments = parseTableAlignments(lines[i + 1] ?? '') ?? headers.map(() => 'left');
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const cur = (lines[i] ?? '').trim();
        if (
          !cur ||
          !cur.includes('|') ||
          cur.startsWith('```') ||
          HEADING_PATTERN.test(cur) ||
          HR_PATTERN.test(cur)
        ) {
          break;
        }
        rows.push(normalizeRowCells(splitTableRowCells(lines[i] ?? ''), headers.length));
        i += 1;
      }
      blocks.push({ type: 'table', headers, alignments, rows });
      continue;
    }

    if (BLOCKQUOTE_PATTERN.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && BLOCKQUOTE_PATTERN.test((lines[i] ?? '').trim())) {
        quoteLines.push((lines[i] ?? '').trim().replace(BLOCKQUOTE_PATTERN, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    if (UL_PATTERN.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && UL_PATTERN.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(UL_PATTERN, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (OL_PATTERN.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && OL_PATTERN.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(OL_PATTERN, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? '').trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        HEADING_PATTERN.test(cur) ||
        HR_PATTERN.test(cur) ||
        isTableStart(lines, i) ||
        BLOCKQUOTE_PATTERN.test(cur) ||
        UL_PATTERN.test(cur) ||
        OL_PATTERN.test(cur)
      ) {
        break;
      }
      paraLines.push(lines[i] ?? '');
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return blocks;
}
