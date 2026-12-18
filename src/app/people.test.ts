import { beforeEach, expect, it, vi } from 'vitest';
import { createMemoryBackend } from '../backend/memory';
import { tokenize } from '../core/inline';
import { recognize } from '../core/records';
import { looseMentions } from '../core/people';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
vi.stubGlobal('location', { search: '?lang=zh' });
vi.mock('../ui/toast', () => ({ toast: () => ({ update: vi.fn() }) }));
const { S } = await import('./store');
const { openVault } = await import('./boot');
const A = await import('./actions');

/* The journal that showed a single contact on the People page (2026-12-18). */
const ZHOU = '---\nname: zhou lin\n---\n';
const seed = () => ({
  'journal/2026-12-17.md': '# 2026-12-17\n\n## Most important\n- [x] 跟 @jason 去看展览\n',
  'journal/2026-12-18.md': [
    '# 2026-12-18', '', '## Most important',
    '- [ ] @Sophia 的 newsletter 初稿',
    '- [ ] @jason 那边的海报 draft 看看配色',
    '- [ ] @zhou lin 提出的对 homepage 的反馈，颜色和间距上的',
    '- [ ] 和 @zhou 对一下',
    '- [ ] 报销', '',
  ].join('\n'),
  'people/zhou-lin.md': ZHOU,
});
const names = () => S.vault.people.map(p => p.name).sort();
const day = '2026-12-18';
const taskId = (text: string) => S.vault.days[day].first.find(t => t.text === text)!.id;

/** Whatever page counts people, it counts the same ones: contacts, plus the names the user still has to settle. */
function expectOneListOfPeople() {
  const lex = A.lex();
  const unsure = new Set(looseMentions(S.vault, lex).filter(x => x.near).map(x => x.name.toLowerCase()));
  const contacts = new Set(S.vault.people.flatMap(p => [p.name, ...p.aliases].map(n => n.toLowerCase())));
  for (const d of Object.values(S.vault.days)) {
    for (const t of [...d.first, ...d.second]) {
      for (const k of tokenize(t.text, lex)) if (k.t === 'who') expect(k.id ?? unsure.has(k.v.toLowerCase()) ? 'ok' : k.v).toBe('ok');
      for (const f of recognize(t.text, lex)) if (f.kind === 'person') expect(contacts.has(f.name.toLowerCase()) || unsure.has(f.name.toLowerCase())).toBe(true);
    }
  }
}

beforeEach(async () => {
  vi.useFakeTimers();
  await openVault(createMemoryBackend(seed(), { remote: null }), 'test');
});

it('gives every @name in an existing journal a contact on open, and leaves near matches to the user', async () => {
  await A.flush();
  const b = S.backend!;
  expect(names()).toEqual(['Sophia', 'jason', 'zhou lin']);
  expect(await b.readFile('people/jason.md')).toContain('name: jason');
  expect(await b.readFile('people/sophia.md')).toContain('name: Sophia');
  expect(await b.readFile('people/zhou-lin.md')).toBe(ZHOU);
  expect(await b.readFile('people/zhou.md')).toBeNull();
  expect(await b.readFile(`journal/${day}.md`)).toBe(seed()[`journal/${day}.md`]);
  expectOneListOfPeople();
});

it('matches a mention whatever its case and never makes a duplicate', async () => {
  A.addTask(day, 'first', '问 @JASON 和 @sophia');
  A.editTask(taskId('报销'), '报销 @Jason');
  await A.flush();
  expect(names()).toEqual(['Sophia', 'jason', 'zhou lin']);
  expectOneListOfPeople();
});

it('adds a contact when a task is saved with a new @name, and one undo takes it back', async () => {
  A.editTask(taskId('报销'), '报销 找 @Mia 签字');
  await A.flush();
  expect(await S.backend!.readFile('people/mia.md')).toContain('name: Mia');
  A.runUndo();
  await A.flush();
  expect(names()).not.toContain('Mia');
  expect(await S.backend!.readFile('people/mia.md')).toBeNull();
});

it('does not add a contact for a half-typed note; leaving the notes does', async () => {
  A.setNotes(day, '和 @Ro');
  A.setNotes(day, '和 @Rosa 吃饭');
  expect(names()).not.toContain('Ro');
  A.adoptMentions([day]);
  expect(names()).toContain('Rosa');
  expect(names()).not.toContain('Ro');
});

it('settles a near match as the same person without touching the journal', async () => {
  A.linkMention('zhou', 'zhou-lin');
  await A.flush();
  expect(S.vault.people.find(p => p.id === 'zhou-lin')!.aliases).toEqual(['zhou']);
  expect(looseMentions(S.vault, A.lex())).toEqual([]);
  expect(await S.backend!.readFile(`journal/${day}.md`)).toBe(seed()[`journal/${day}.md`]);
  expectOneListOfPeople();
});

it('settles a near match as a new person', () => {
  A.addPerson('zhou');
  expect(names()).toEqual(['Sophia', 'jason', 'zhou', 'zhou lin']);
  expect(looseMentions(S.vault, A.lex())).toEqual([]);
  expectOneListOfPeople();
});

it('does not bring a deleted contact back on the next save; undo restores both', async () => {
  A.removePerson('jason');
  A.editTask(taskId('报销'), '报销 @jason');
  await A.flush();
  expect(names()).not.toContain('jason');
  expect(await S.backend!.readFile('.inkday/ignored.md')).toContain('jason');
  A.runUndo(); // the edit
  A.runUndo(); // the deletion
  await A.flush();
  expect(names()).toContain('jason');
  expect(S.vault.ignored ?? []).not.toContain('jason');
});

it('does not turn "@zhou lin" into a new "zhou" after zhou lin is deleted', () => {
  A.removePerson('zhou-lin');
  A.editTask(taskId('报销'), '报销 again');
  expect(names()).toEqual(['Sophia', 'jason']);
});

it('confirming a recognizer suggestion adds the contact, and one undo takes back both', () => {
  A.editTask(taskId('报销'), '和 Rosa 吃饭');
  A.confirmGuess(taskId('和 Rosa 吃饭'), 2, 'Rosa');
  expect(S.vault.days[day].first.some(t => t.text === '和 @Rosa 吃饭')).toBe(true);
  expect(names()).toContain('Rosa');
  A.runUndo();
  expect(names()).not.toContain('Rosa');
  expect(S.vault.days[day].first.some(t => t.text === '和 Rosa 吃饭')).toBe(true);
});
