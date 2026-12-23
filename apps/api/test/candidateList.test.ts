import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCandidateList } from '../../web/src/lib/candidateList';

const people = (text: string) => readCandidateList(text).candidates.map((c) => [c.name, c.email, c.phone]);

test('reads cells pasted from a spreadsheet, with columns in any order', () => {
  assert.deepEqual(people('Roll No\tEmail\tStudent Name\tMobile\r\n17\tAsha@X.test\tAsha Rao\t98\r\n18\travi@x.test\tRavi\t\r\n'), [
    ['Asha Rao', 'asha@x.test', '98'],
    ['Ravi', 'ravi@x.test', undefined],
  ]);
});

test('reads CSV files from Excel, with quotes, semicolons or no heading', () => {
  assert.deepEqual(people('\uFEFFName,Email\n"Rao, Asha ""A""",asha@x.test'), [['Rao, Asha "A"', 'asha@x.test', undefined]]);
  assert.deepEqual(people('Asha;asha@x.test;98'), [['Asha', 'asha@x.test', '98']]);
  assert.deepEqual(people('asha@x.test, Asha Rao'), [['Asha Rao', 'asha@x.test', undefined]]);
});

test('says which lines cannot be used and leaves out repeated people', () => {
  const list = readCandidateList('Asha, asha@x.test\n\nRavi, ravi@x\nmeera@x.test\nAsha R, ASHA@x.test');
  assert.deepEqual(list.candidates.map((c) => c.name), ['Asha']);
  assert.deepEqual(list.problems.map((p) => [p.line, p.reason]), [[3, 'No valid email address'], [4, 'No name']]);
  assert.equal(list.repeated, 1);
  assert.deepEqual(readCandidateList(' \n'), { candidates: [], problems: [], repeated: 0 });
});
