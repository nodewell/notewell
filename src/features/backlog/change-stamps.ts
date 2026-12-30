// What Backlog.md 2.x writes besides `updated_date` when a task changes (backlog.md 5.2):
// `field_updated_at` (when the status, assignee, labels or the rest last changed, which the CLI
// uses to combine branches) and `workflow_history` (status changes and ticked or cleared items,
// which its statistics count). Pure. Only for projects 2.x has upgraded: 1.x does not know the keys.
import type { ExpectedLine, LineOperation } from '../../core/patch.ts';
import { insertionFor, KEY_ORDER } from './field-ops.ts';
import { formatTimestamp, type OperationPlan } from './operations.ts';
import type { TaskFile } from './task-file.ts';
import { fieldOf, formatScalar, parseScalar } from './yaml-lite.ts';

export const STAMP_FIELDS = ['field_updated_at', 'workflow_history'] as const;

export type HistoryChange =
  | { readonly from: string; readonly status: string }
  /** `number` is the item's position in its list, from 1, as the CLI counts. */
  | { readonly list: 'ac' | 'dod'; readonly number: number; readonly checked: boolean };

export interface ChangeStamp {
  /** The time to advance; everything but status, assignee and labels is `content`. */
  readonly field: 'status' | 'assignee' | 'labels' | 'content';
  readonly history?: HistoryChange;
}

export const TIME_LINE = /^ +(status|assignee|labels|content): (.*)$/;
const HISTORY_LINE = /^(?: {2}- | {4})\S/;

/**
 * Adds the two keys to a planned change. A key with a shape the CLI does not write is left as it
 * is: the CLI then dates the change by the file, as it does for any edit by hand.
 */
export function addChangeStamp(texts: readonly string[], file: TaskFile, plan: OperationPlan, stamp: ChangeStamp, now: Date): OperationPlan {
  if (!plan.ok || plan.operations.length === 0 || file.frontmatter === null) return plan;
  const operations = [...plan.operations];
  const expectedLines: ExpectedLine[] = [...plan.expectedLines];
  const expect = (start: number, end: number): void => {
    for (let line = start; line < end; line++) expectedLines.push({ line, text: texts[line] });
  };

  const timeLine = (at: number): string => `  ${stamp.field}: '${new Date(at).toISOString()}'`;
  const times = fieldOf(file.fields, 'field_updated_at');
  if (times === undefined) {
    insertKey(operations, insertionFor(file, 'field_updated_at').at, ['field_updated_at:', timeLine(now.getTime())]);
  } else {
    const children = texts.slice(times.line + 1, times.end).map((text) => TIME_LINE.exec(text));
    if (/^field_updated_at:[ \t]*$/.test(texts[times.line]) && children.length > 0 && children.every((child) => child !== null)) {
      expect(times.line, times.end);
      const own = children.findIndex((child) => child![1] === stamp.field);
      if (own === -1) {
        insertKey(operations, times.end, [timeLine(now.getTime())]);
      } else {
        // Later than the time it replaces, even when that came from a faster clock (as the CLI).
        const last = Date.parse(parseScalar(children[own]![2])?.value ?? '') || 0;
        const line = times.line + 1 + own;
        operations.push({ kind: 'replace', start: line, end: line + 1, lines: [timeLine(Math.max(now.getTime(), last + 1))] });
      }
    }
  }

  if (stamp.history !== undefined) {
    const entry = historyEntry(stamp.history, now);
    const history = fieldOf(file.fields, 'workflow_history');
    if (history === undefined) {
      insertKey(operations, insertionFor(file, 'workflow_history').at, ['workflow_history:', ...entry]);
    } else {
      const children = texts.slice(history.line + 1, history.end);
      if (/^workflow_history:[ \t]*$/.test(texts[history.line]) && children.length > 0 && children.every((text) => HISTORY_LINE.test(text))) {
        expect(history.line, history.end);
        insertKey(operations, history.end, entry);
      }
    }
  }
  return { ok: true, expectedLines, operations };
}

function historyEntry(change: HistoryChange, now: Date): string[] {
  const at = `  - at: '${formatTimestamp(now)}'`;
  if ('status' in change) return [at, `    from: ${formatScalar(change.from, 'plain')}`, `    status: ${formatScalar(change.status, 'plain')}`];
  return [at, `    ${change.checked ? 'checked' : 'unchecked'}: {${change.list}: [${change.number}]}`];
}

/** Inserts frontmatter lines, joined with an insert already planned at the same line in key order. */
function insertKey(operations: LineOperation[], at: number, lines: readonly string[]): void {
  const same = operations.findIndex((op) => op.kind === 'insert' && op.at === at);
  if (same === -1) {
    operations.push({ kind: 'insert', at, lines });
    return;
  }
  const chunks: string[][] = [];
  for (const line of [...lines, ...(operations[same] as { lines: readonly string[] }).lines]) {
    // Leading indented lines continue the key above the insertion, so they stay first.
    if (/^\s/.test(line) && chunks.length > 0) chunks[chunks.length - 1].push(line);
    else chunks.push([line]);
  }
  const rank = (chunk: readonly string[]): number => KEY_ORDER.indexOf(chunk[0].split(':')[0]);
  const continued = chunks.filter((chunk) => /^\s/.test(chunk[0]));
  const keys = chunks.filter((chunk) => !/^\s/.test(chunk[0])).sort((a, b) => rank(a) - rank(b));
  operations[same] = { kind: 'insert', at, lines: [...continued, ...keys].flat() };
}
