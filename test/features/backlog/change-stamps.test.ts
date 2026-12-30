// Projects upgraded by Backlog.md 2.x (backlog.md 5.2): a change made in the panel writes what
// CLI 2.1.1 writes for it (test/fixtures/backlog/ops-2.1), with `field_updated_at` and
// `workflow_history`; a 1.x project gets neither.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { lineTexts, parseLines } from '../../../src/core/lines.ts';
import { applyEdits, type TextEdit } from '../../../src/core/patch.ts';
import { questionsText } from '../../../src/features/backlog/browser/render-detail.ts';
import { DEFAULT_CONFIG, parseConfig } from '../../../src/features/backlog/config.ts';
import type { ErrorReason, ExtensionMessage } from '../../../src/features/backlog/messages.ts';
import { BacklogSession } from '../../../src/features/backlog/session.ts';
import { openQuestionCount, parseTaskFile, taskData } from '../../../src/features/backlog/task-file.ts';
import { buildIndex } from '../../../src/features/backlog/task-index.ts';
import { buildTaskDetail } from '../../../src/features/backlog/view-build.ts';
import { DEFAULT_STRINGS, type BacklogView } from '../../../src/features/backlog/view.ts';
import { fieldOf } from '../../../src/features/backlog/yaml-lite.ts';

const fixtures = new URL('../../fixtures/backlog/ops-2.1/', import.meta.url);
const read = (name: string): string => readFileSync(new URL(name, fixtures), 'utf8');
const STATUSES = ['To Do', 'In Progress', 'Done'];
const PATH = 'tasks/task.md';

/** What the CLI rewrites on every edit and Notewell leaves as written (backlog.md 0, 5.2). */
const cliRewrites = (text: string): string =>
  text.replace(/^created_date: '(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})'$/m, "created_date: '$1T$2:00Z'").replace(/^ {2}- '(https?:[^'\s]*)'$/gm, '  - $1');

function open(text: string, now: Date, options: { v2?: boolean; confirm?: boolean; reassign?: boolean } = {}) {
  const state = { text, errors: [] as ErrorReason[], asked: [] as unknown[][], whileAsking: null as string | null };
  const session = new BacklogSession({
    view: () => ({ tasks: [], strings: DEFAULT_STRINGS }) as unknown as BacklogView,
    detail: () => null,
    readTask: async () => ({ text: state.text, version: 1 }),
    write: async (_, { before, after, edits }) => {
      if (state.text !== before) return 'stale';
      assert.equal(applyEdits(parseLines(before), edits as TextEdit[]), after);
      state.text = after;
      return 'written';
    },
    statuses: () => STATUSES,
    dataV2: () => options.v2 ?? true,
    confirmUnchecked: async (...args) => {
      state.asked.push(args);
      if (state.whileAsking !== null) state.text = state.whileAsking;
      return options.confirm ?? false;
    },
    confirmReassign: async (...args) => {
      state.asked.push(args);
      return options.reassign ?? false;
    },
    post: (message: ExtensionMessage) => {
      if (message.type === 'error') state.errors.push(message.reason);
    },
    openTask: async () => undefined,
    openPath: async () => undefined,
    openUrl: async () => undefined,
    now: () => now,
    setDetailPosition: async () => undefined,
    saveLayout: async () => undefined,
    dependencies: () => ({ keyOf: (id) => id, tasks: new Map() }),
    errors: {} as Record<ErrorReason, string>,
  });
  return { state, send: (message: unknown) => session.handle(message) };
}

const parsed = (text: string) => {
  const texts = lineTexts(parseLines(text));
  return { texts, file: parseTaskFile(texts) };
};
const source = (text: string, name: string): string | undefined => {
  const { texts, file } = parsed(text);
  const field = fieldOf(file.fields, name);
  return field === undefined ? undefined : texts.slice(field.line, field.end).join('\n');
};
const lineWith = (text: string, part: string): { line: number; source: string } => {
  const { texts } = parsed(text);
  const line = texts.findIndex((t) => t.includes(part));
  return { line, source: texts[line] };
};

const expected = (text: string, name: string) => (source(text, name) === undefined ? {} : { expected: source(text, name) });
const status = (value: string) => (text: string) => ({ type: 'setStatus', path: PATH, status: value, statusLine: source(text, 'status') });
const field = (name: string, value: string) => (text: string) => ({ type: 'setField', path: PATH, name, value, ...expected(text, name) });
const list = (name: string, values: string) => (text: string) => ({ type: 'setList', path: PATH, name, values, ...expected(text, name) });
const check = (kind: 'ac' | 'dod', part: string, checked: boolean) => (text: string) => ({ type: 'toggleCheck', path: PATH, list: kind, checked, ...lineWith(text, part) });
const section = (name: string, value: string) => () => ({ type: 'setSection', path: PATH, section: name, text: value });
const comment = () => ({ type: 'addComment', path: PATH, text: 'First', seen: 0 });

const CASES: Record<string, (text: string) => unknown> = {
  status: status('In Progress'),
  'status-done': status('Done'),
  check: check('ac', 'Typecheck passes', true),
  'uncheck-dod': check('dod', 'Docs updated', false),
  title: field('title', 'Parser v2'),
  'priority-add': field('priority', 'high'),
  'due-add': field('due_date', '2026-12-01'),
  assignee: list('assignee', '@carol'),
  label: list('labels', 'ui\ninfra'),
  comment,
  decisions: list('modified_files', 'src/a.ts'),
  'questions-status': status('In Progress'),
  'questions-comment': comment,
  'questions-final': section('finalSummary', 'Done.'),
  'questions-summary': section('finalSummary', 'F'),
  'questions-plan': section('plan', 'P'),
  'questions-desc': section('description', 'D'),
};

for (const [name, message] of Object.entries(CASES)) {
  test(`CLI 2.1.1 parity: ops-2.1/${name}`, async () => {
    const before = cliRewrites(read(`${name}.before.md`));
    const after = read(`${name}.after.md`);
    // The CLI's own clock: the newest change time it wrote.
    const now = new Date(source(after, 'field_updated_at')!.match(/\d{4}-[^']+/g)!.sort().at(-1)!);
    const { state, send } = open(before, now);
    await send(message(before));
    assert.deepEqual(state.errors, []);
    assert.equal(state.text, after);
    await send({ type: 'undo' });
    assert.equal(state.text, before, 'undo restores the file, records included');
  });
}

test('every ops-2.1 pair has a case; an order change records nothing (the CLI neither)', () => {
  const names = readdirSync(fixtures).filter((n) => n.endsWith('.before.md')).map((n) => n.slice(0, -'.before.md'.length));
  assert.deepEqual(names.filter((n) => n !== 'ordinal').sort(), Object.keys(CASES).sort());
  for (const key of ['field_updated_at', 'workflow_history', 'updated_date']) assert.equal(source(read('ordinal.after.md'), key), source(read('ordinal.before.md'), key));
});

const NOW = new Date('2026-12-30T10:00:00.500Z');

test('a 1.x project: neither key is written, and finishing asks nothing', async () => {
  const before = read('status.before.md');
  const { state, send } = open(before, NOW, { v2: false });
  await send(status('Done')(before));
  assert.match(state.text, /^status: Done$/m);
  assert.doesNotMatch(state.text, /field_updated_at|workflow_history/);
  assert.deepEqual(state.asked, []);
});

test('a project whose upgrade could not finish: a task that already has 2.x records is treated as 2.x', async () => {
  const before = read('label.before.md');
  const { state, send } = open(before, NOW, { v2: false, confirm: true });
  await send(status('Done')(before));
  assert.equal(state.asked.length, 1);
  assert.equal(source(state.text, 'workflow_history')!.split('\n').filter((l) => l.startsWith('  - at:')).length, 2);
});

test('finishing with unchecked items asks first; refusing changes nothing', async () => {
  const before = read('check.before.md');
  const no = open(before, NOW, { confirm: false });
  await no.send(status('Done')(before));
  assert.deepEqual(no.state.asked, [['Done', [2], [1]]]);
  assert.equal(no.state.text, before);
  assert.deepEqual(no.state.errors, []);
  const yes = open(before, NOW, { confirm: true });
  await yes.send(status('Done')(before));
  assert.match(yes.state.text, /^status: Done$/m);
  const other = open(before, NOW);
  await other.send(status('To Do')(before));
  assert.deepEqual(other.state.asked, [], 'only for the final status');
});

test('a file changed while the question is open is not overwritten; an out-of-date request asks nothing', async () => {
  const before = read('check.before.md');
  const late = open(before, NOW, { confirm: true });
  late.state.whileAsking = before.replace('title: Set up the build', 'title: Changed meanwhile');
  await late.send(status('Done')(before));
  assert.equal(late.state.text, late.state.whileAsking);
  assert.deepEqual(late.state.errors, ['stale']);
  const old = open(before, NOW, { confirm: true });
  await old.send({ type: 'setStatus', path: PATH, status: 'Done', statusLine: 'status: To Do' });
  assert.deepEqual([old.state.asked, old.state.errors], [[], ['stale']]);
});

test('changing the assignees of an assigned task asks first, as 2.x does', async () => {
  const before = read('check.before.md');
  const no = open(before, NOW);
  await no.send(list('assignee', '@bob')(before));
  assert.deepEqual(no.state.asked, [['TASK-1', ['@alice'], ['@bob']]]);
  assert.equal(no.state.text, before);
  const yes = open(before, NOW, { reassign: true });
  await yes.send(list('assignee', '')(before));
  assert.deepEqual(yes.state.asked, [['TASK-1', ['@alice'], []]]);
  assert.match(yes.state.text, /^assignee: \[\]$/m);
  const same = open(before, NOW);
  await same.send(list('assignee', '@alice')(before));
  await same.send(list('labels', 'x')(before));
  const old = open(before, NOW, { v2: false });
  await old.send(list('assignee', '@bob')(before));
  assert.deepEqual([same.state.asked, old.state.asked], [[], []]);
  assert.match(old.state.text, /@bob/);
});

test('open questions are counted: unanswered ones only, never from quoted text', () => {
  assert.equal(openQuestionCount(null), 0);
  const count = (name: string) => openQuestionCount(taskData(parsed(read(name)).texts).questions);
  assert.equal(count('questions-final.after.md'), 1);
  assert.equal(count('questions-status.after.md'), 1);
  assert.equal(count('status.after.md'), 0);
  assert.equal(openQuestionCount('### Q1\n\nAsked 2026-12-30T02:07:26Z\n\n> ### Q9\n> Answered x'), 1);
});

test('a change time never goes back, and keys of another shape are left alone', async () => {
  const ahead = read('label.before.md').replace(/^ {2}status: .*$/m, "  status: '2027-01-01T00:00:00.000Z'");
  const first = open(ahead, NOW);
  await first.send(status('To Do')(ahead));
  assert.match(first.state.text, /^ {2}status: '2027-01-01T00:00:00\.001Z'$/m);
  assert.equal(source(first.state.text, 'workflow_history')!.split('\n').filter((l) => l.startsWith('  - at:')).length, 2);

  const flow = read('status.before.md').replace(/^labels:/m, "field_updated_at: {status: '2026-01-01T00:00:00.000Z'}\nworkflow_history: []\nlabels:");
  const second = open(flow, NOW);
  await second.send(status('In Progress')(flow));
  assert.deepEqual(second.state.errors, []);
  assert.match(second.state.text, /^status: In Progress$/m);
  for (const key of ['field_updated_at', 'workflow_history']) assert.equal(source(second.state.text, key), source(flow, key));
});

test('CRLF files keep their line endings', async () => {
  const before = read('status-done.before.md').replaceAll('\n', '\r\n');
  const { state, send } = open(before, NOW);
  await send(status('Done')(before));
  assert.deepEqual(state.errors, []);
  assert.match(state.text, /    status: Done\r\n---\r\n/);
  assert.doesNotMatch(state.text, /[^\r]\n/);
});

test('a task with questions can be edited and shows them; change records are not listed as other fields', () => {
  const text = read('questions-final.after.md');
  const index = buildIndex([{ path: PATH, text }], [], DEFAULT_CONFIG);
  const detail = buildTaskDetail(index, PATH)!;
  assert.equal(detail.readOnly, null);
  assert.equal(detail.otherBody, '');
  assert.deepEqual(detail.otherFields, []);
  assert.match(detail.questions!, /^### Q1\n/);
  assert.match(detail.questions!, /> Minify\?$/);
  assert.deepEqual(taskData(parsed(read('decisions.after.md')).texts).decisions, ['decision-1']);
});

test('questionsText: local times, promotion marks hidden, quoted text untouched', () => {
  const text = 'Asked 2026-12-30T02:07:26Z by @sam\n\n> Asked 2026-12-30T02:07:26Z\n\nDecision: decision-1 (A2) <!-- promotion: ab-1 -->';
  const shown = questionsText(text).split('\n');
  assert.match(shown[0], /^Asked 2026-12-(29|30) \d{2}:\d{2} by @sam$/);
  assert.equal(shown[2], '> Asked 2026-12-30T02:07:26Z');
  assert.equal(shown[4], 'Decision: decision-1 (A2)');
});

test('config: backlog_data_version tells a project 2.x has upgraded', () => {
  const v2 = (line: string) => parseConfig(`project_name: "x"\n${line}\n`).config.dataV2;
  for (const line of ['backlog_data_version: "v2.0.2"', 'backlog_data_version: 2', 'backlog_data_version: v3.0.0']) assert.equal(v2(line), true, line);
  for (const line of ['', 'backlog_data_version: "v1.9.0"', 'backlog_data_version: next']) assert.equal(v2(line), false, line);
});

const block = (heading: string, marker: string, ...lines: string[]): string => `\n## ${heading}\n\n<!-- ${marker}:BEGIN -->\n${lines.join('\n')}\n<!-- ${marker}:END -->\n`;
const task = (...blocks: string[]): string => `---\nid: TASK-1\ntitle: T\nstatus: To Do\ncreated_date: '2026-12-30T00:00:00Z'\n---\n${blocks.join('')}`;
const QUESTION = (...lines: string[]): string => block('Questions & answers', 'SECTION:QUESTIONS', '### Q1', '', 'Asked 2026-12-30T00:00:00Z', '', ...lines.map((line) => `> ${line}`));
const DESCRIPTION = block('Description', 'SECTION:DESCRIPTION', 'd');
const AC = block('Acceptance Criteria', 'AC', '- [ ] #1 a');

test('a new section goes where CLI 2.1.1 puts it in a task with questions', async () => {
  const final = block('Final Summary', 'SECTION:FINAL_SUMMARY', 'f');
  const headings = (text: string): string[] => [...text.matchAll(/^## (\w+)/gm)].map((m) => m[1]);
  const cases: [string, unknown, string[]][] = [
    [task(QUESTION('why?')), section('notes', 'n')(), ['Questions', 'Implementation']],
    [task(DESCRIPTION, QUESTION('why?')), section('notes', 'n')(), ['Description', 'Questions', 'Implementation']],
    [task(DESCRIPTION, QUESTION('why?')), section('finalSummary', 'f')(), ['Description', 'Questions', 'Final']],
    [task(DESCRIPTION, QUESTION('why?')), comment(), ['Description', 'Comments', 'Questions']],
    [task(AC, QUESTION('why?')), section('notes', 'n')(), ['Acceptance', 'Implementation', 'Questions']],
    [task(final, QUESTION('why?')), comment(), ['Comments', 'Final', 'Questions']],
  ];
  for (const [before, message, order] of cases) {
    const { state, send } = open(before, NOW);
    await send(message);
    assert.deepEqual(state.errors, []);
    assert.deepEqual(headings(state.text), order);
  }
});

test('a question that quotes section markers does not stop edits of those sections', async () => {
  const markers = ['<!-- AC:BEGIN -->', '- [ ] #1 fake', '<!-- AC:END -->', '<!-- SECTION:DESCRIPTION:END -->', '<!-- COMMENTS:BEGIN -->'];
  const before = task(DESCRIPTION, AC, QUESTION(...markers));
  const { state, send } = open(before, NOW);
  await send(check('ac', '- [ ] #1 a', true)(before));
  await send({ type: 'setSection', path: PATH, section: 'description', text: 'new', expected: 'd' });
  await send(comment());
  assert.deepEqual(state.errors, []);
  assert.match(state.text, /^- \[x\] #1 a$/m);
  assert.match(state.text, /BEGIN -->\nnew\n<!--/);
  assert.match(state.text, /^First$/m);
  assert.ok(state.text.includes(QUESTION(...markers)));
  // The same marker unquoted, anywhere, still does.
  const loose = before.replace('> <!-- COMMENTS:BEGIN -->', 'x <!-- AC:BEGIN -->');
  const second = open(loose, NOW);
  await second.send(check('ac', '- [ ] #1 a', true)(loose));
  assert.deepEqual(second.state.errors, ['unsafe']);
  assert.equal(second.state.text, loose);
});

test('finishing asks about unchecked items without a number too, as the CLI counts them', async () => {
  const cases: [string[], number[]][] = [
    [['- [ ] a', '- [x] b'], [1]],
    [['- [x] #1 a', '- [ ] b', '- [ ] #3 c'], [2, 3]],
    [['- [ ] #1\ta'], [1]],
    [['- [x] #3 a', '- [ ] #5 b'], [5]],
    [['- [x] a', '* [ ] b', '  - [ ] c', '- [ ] '], []],
  ];
  for (const [lines, unchecked] of cases) {
    for (const marker of ['AC', 'DOD']) {
      const before = task(block('List', marker, ...lines));
      const { state, send } = open(before, NOW);
      await send(status('Done')(before));
      assert.deepEqual(state.asked, unchecked.length === 0 ? [] : [['Done', marker === 'AC' ? unchecked : [], marker === 'AC' ? [] : unchecked]], lines.join('|'));
      assert.equal(state.text === before, unchecked.length > 0);
    }
  }
});
