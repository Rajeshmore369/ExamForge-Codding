export interface QuestionPart {
  code: boolean;
  text: string;
}

export const BLOCK = '    ';
const LANGUAGE = /^(?:java|javascript|js|typescript|ts|python|py|cpp|c\+\+|c|sql|html|css)(?:[ \t]*\n|[ \t]+)/i;

/**
 * Splits a question into text and code. Code stands between ``` marks, or between ''' marks, which people also type.
 * Code that lost its line breaks before it was saved gets them back where braces and semicolons show their place.
 */
export function splitQuestion(text: string): QuestionPart[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('```')
    .flatMap((part, i): QuestionPart[] => {
      if (i % 2) return codeParts(part);
      const pieces = part.split(/['‘’]{3}/);
      // A mark without a partner is part of the text.
      if (pieces.length % 2 === 0) return [{ code: false, text: part.trim() }];
      return pieces.flatMap((piece, j) => (j % 2 ? codeParts(piece) : [{ code: false, text: piece.trim() }]));
    })
    .filter((part) => part.text.trim());
}

function codeParts(marked: string): QuestionPart[] {
  const text = marked.replace(LANGUAGE, '').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  if (text.includes('\n')) return [{ code: true, text }];
  const start = codeStart(text);
  const code = addLineBreaks(text.slice(start).trim());
  // Text that cannot be laid out with certainty stays as it was typed.
  if (!code.includes('\n')) return [{ code: true, text: text.trim() }];
  return [
    { code: false, text: text.slice(0, start).trim() },
    { code: true, text: code },
  ];
}

/** Where the code begins when a question like "What does this print?" stands on the same line before it. */
function codeStart(line: string): number {
  const head = line.slice(0, line.search(/[{;]|#include/));
  const sentence = /^.*[A-Za-z)][.?:!]\s+/.exec(head)?.[0] ?? '';
  const isSentence = sentence.trim().split(/\s+/).length >= 3 && !/[=<>]/.test(sentence);
  return isSentence ? sentence.length : 0;
}

/** Lays out one line of Java, C, C++ or JavaScript. Changes only the space between the parts of the code. */
function addLineBreaks(line: string): string {
  const lines = [''];
  let depth = 0;
  let brackets = 0; // Inside (...), [...] and lists of values, everything stays on one line.
  const closers: ('block' | 'list')[] = [];
  const add = (s: string) => {
    const last = lines.length - 1;
    if (!lines[last].trim()) lines[last] = BLOCK.repeat(depth) + s.trimStart();
    else lines[last] += s;
  };
  const breakLine = () => {
    lines[lines.length - 1] = lines[lines.length - 1].trimEnd();
    if (lines[lines.length - 1]) lines.push('');
  };

  for (let i = 0; i < line.length; i++) {
    const rest = line.slice(i);
    const whole = /^(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*.*?\*\/)/.exec(rest)?.[0];
    const include = /^#include\s*(?:<[^>]*>|"[^"]*")/.exec(rest)?.[0];
    const c = line[i];
    if (include) {
      breakLine();
      add(include);
      breakLine();
      i += include.length - 1;
    } else if (whole) {
      add(whole);
      i += whole.length - 1;
    } else if (rest.startsWith('//')) {
      // Where a comment to the end of the line stopped cannot be known.
      return line;
    } else if (c === '{') {
      const before = line.slice(0, i).trimEnd();
      const list = brackets > 0 || /[=\],({]$/.test(before) || /\breturn$/.test(before);
      const empty = /^\{\s*\}/.exec(rest)?.[0];
      add(c);
      if (empty) {
        add('}');
        i += empty.length - 1;
        if (!list && !staysOnLine(line.slice(i + 1))) breakLine();
      } else if (list) {
        closers.push('list');
        brackets++;
      } else {
        closers.push('block');
        depth++;
        breakLine();
      }
    } else if (c === '}') {
      const closes = closers.pop();
      if (!closes) return line;
      if (closes === 'list') {
        brackets--;
        add(c);
      } else {
        breakLine();
        depth--;
        add(c);
        if (!staysOnLine(line.slice(i + 1))) breakLine();
      }
    } else {
      if (c === '(' || c === '[') brackets++;
      if (c === ')' || c === ']') brackets--;
      add(c);
      if (c === ';' && brackets === 0) breakLine();
    }
  }
  if (closers.length || brackets) return line;
  return lines.join('\n').trimEnd();
}

const staysOnLine = (next: string) => /^\s*(?:else\b|catch\b|finally\b|while\b|[;,)])/.test(next);
