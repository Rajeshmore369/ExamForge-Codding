import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitQuestion } from '../../web/src/lib/questionText';
import { QUESTION_BANK } from '../src/questionBank';

const noSpace = (text: string) => text.replace(/\s/g, '');

test("code on one line between ''' marks gets its lines back, apart from the question", () => {
  const typed = `''' Consider the following code. What will happen during compilation? interface Printable { void print(); } abstract class Document implements Printable { abstract void save(); } class PDF extends Document { public void print() { System.out.println("Printing PDF"); } } '''`;
  assert.deepEqual(splitQuestion(typed), [
    { code: false, text: 'Consider the following code. What will happen during compilation?' },
    {
      code: true,
      text: `interface Printable {
    void print();
}
abstract class Document implements Printable {
    abstract void save();
}
class PDF extends Document {
    public void print() {
        System.out.println("Printing PDF");
    }
}`,
    },
  ]);
});

test('code with its line breaks stays exactly as typed, with either mark', () => {
  const code = 'for x in d:\n    if x:\n        print(";{")';
  for (const mark of ['```', "'''", '’’’']) {
    for (const language of ['', 'python']) {
      assert.deepEqual(splitQuestion(`What prints?\n${mark}${language}\n${code}\n${mark}\nChoose one.`), [
        { code: false, text: 'What prints?' },
        { code: true, text: code },
        { code: false, text: 'Choose one.' },
      ]);
    }
  }
  assert.deepEqual(splitQuestion("```\ns = '''a\nb'''\n```"), [{ code: true, text: "s = '''a\nb'''" }]);
});

test('loops, lists, text and else keep their place', () => {
  const [{ text }] = splitQuestion(
    '```#include <stdio.h> int main() { int a[] = {1, 2}; for (int i = 0; i < 2; i++) { if (a[i] > 1) { printf("{;}"); } else { a[i]++; } } do { x(); } while (y); return 0; }```',
  );
  assert.equal(
    text,
    `#include <stdio.h>
int main() {
    int a[] = {1, 2};
    for (int i = 0; i < 2; i++) {
        if (a[i] > 1) {
            printf("{;}");
        } else {
            a[i]++;
        }
    }
    do {
        x();
    } while (y);
    return 0;
}`,
  );
});

test('only space is changed, and unclear code stays as it is', () => {
  for (const code of [
    'int x = 1; // set x int y = 2;',
    'if (a) { b();',
    'a(); }',
    'print("hi")',
    'String s = ok ? "a: b" : "c"; use(s);',
    'items.forEach(x => { log(x); done(); }); end();',
    "char c = '{'; char d = ';'; const f = () => { return { a: 1 }; };",
    'try { a(); } catch (E e) { } finally { b(); }',
  ]) {
    const parts = splitQuestion(`\`\`\`${code}\`\`\``);
    assert.equal(noSpace(parts.map((p) => p.text).join('')), noSpace(code), code);
    assert.ok(parts.every((p) => p.code), code);
    if (/\/\/|^if|^a\(|^print/.test(code)) assert.equal(parts[0].text, code);
  }
  assert.deepEqual(splitQuestion("It's the students''' answer"), [{ code: false, text: "It's the students''' answer" }]);
});

test('the question bank is shown as before', () => {
  for (const { description } of QUESTION_BANK.questions) {
    const before = description.split(/```(?:\w*\n)?/).map((text, i) => ({ code: i % 2 === 1, text: i % 2 ? text.trimEnd() : text.trim() }));
    assert.deepEqual(splitQuestion(description), before.filter((p) => p.text));
  }
});
