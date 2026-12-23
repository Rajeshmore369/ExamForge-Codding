import type { CodeLanguage, Question } from '@platform/shared';
import { parseInput } from './sandbox';

// Java, C and C++ need a type for every value. Questions do not store types, so they are read from the test cases.
// This also gives starter code in these languages to questions that were made before the languages were added.
type Scalar = 'bool' | 'int' | 'long' | 'double' | 'string';
interface Type {
  scalar: Scalar;
  /** 0 for a single value, 1 for an array, 2 for an array of arrays */
  depth: 0 | 1 | 2;
}
interface Parameter extends Type {
  name: string;
}

const TEXT: Type = { scalar: 'string', depth: 0 };
const NUMBERS: Scalar[] = ['int', 'long', 'double'];

function scalarOf(value: unknown): Scalar | undefined {
  if (typeof value === 'string') return 'string';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value !== 'number') return undefined;
  if (!Number.isSafeInteger(value)) return 'double';
  return Math.abs(value) < 2 ** 31 ? 'int' : 'long';
}

/** Mixed values, such as ["PUT", 1], are passed as text. */
const joinScalars = (a: Scalar, b: Scalar): Scalar =>
  a === b ? a : NUMBERS.includes(a) && NUMBERS.includes(b) ? NUMBERS[Math.max(NUMBERS.indexOf(a), NUMBERS.indexOf(b))] : 'string';

/** One type that fits all values. Values that no simple type fits are passed as their JSON text. */
export function typeOf(values: unknown[]): Type {
  let depth: 0 | 1 | 2 = 0;
  let items = values;
  while (items.some(Array.isArray)) {
    if (depth === 2 || !items.every(Array.isArray)) return TEXT;
    depth = depth === 0 ? 1 : 2;
    items = items.flat(1);
  }
  const scalars = items.map(scalarOf);
  if (scalars.includes(undefined)) return TEXT;
  return { scalar: scalars.length ? (scalars as Scalar[]).reduce(joinScalars) : 'int', depth };
}

const RESERVED = new Set(
  `abstract and asm assert auto bool boolean break byte case catch char class const continue default delete do double else
  enum extern extends false final finally float for goto if implements import inline int interface long namespace native new
  not null operator or package private protected public register restrict return short signed sizeof static string struct
  super switch template this throw throws true try typedef typename union unsigned using virtual void volatile while xor
  solution returnSize returnColumnSizes`.split(/\s+/),
);

/** The names from the JavaScript starter code, when it has one for each input. */
function parameterNames(question: Question, count: number): string[] {
  const names = /function\s+solution\s*\(([^)]*)\)/.exec(question.starterCode?.javascript ?? '')?.[1].split(',').map((n) => n.trim());
  const usable = names?.length === count && new Set(names).size === count && names.every((n) => /^[A-Za-z]\w*$/.test(n) && !RESERVED.has(n));
  return usable ? names : Array.from({ length: count }, (_, i) => (count === 1 ? 'input' : `input${i + 1}`));
}

const BODY = '// Your code here';

const JAVA: Record<Scalar, string> = { bool: 'boolean', int: 'int', long: 'long', double: 'double', string: 'String' };
const javaType = ({ scalar, depth }: Type) => JAVA[scalar] + '[]'.repeat(depth);
const java = (parameters: Parameter[], result: Type) => `import java.util.*;

class Solution {
    public ${javaType(result)} solution(${parameters.map((p) => `${javaType(p)} ${p.name}`).join(', ')}) {
        ${BODY}
    }
}`;

const CPP: Record<Scalar, string> = { bool: 'bool', int: 'int', long: 'long long', double: 'double', string: 'string' };
const cppType = ({ scalar, depth }: Type) => 'vector<'.repeat(depth) + CPP[scalar] + '>'.repeat(depth);
const cpp = (parameters: Parameter[], result: Type) => `#include <bits/stdc++.h>
using namespace std;

${cppType(result)} solution(${parameters.map((p) => `${cppType(p)}${p.depth || p.scalar === 'string' ? '&' : ''} ${p.name}`).join(', ')}) {
    ${BODY}
}`;

const cType = ({ scalar, depth }: Type) => (scalar === 'string' ? 'char*' : CPP[scalar]) + '*'.repeat(depth);
function c(parameters: Parameter[], result: Type): string {
  const list = parameters.flatMap((p) => [
    `${cType(p)} ${p.name}`,
    ...(p.depth ? [`int ${p.name}Size`] : []),
    ...(p.depth === 2 ? [`int* ${p.name}ColSize`] : []),
  ]);
  const notes = parameters.filter((p) => p.depth === 2).map((p) => `// ${p.name}ColSize[i] is the number of items in ${p.name}[i].`);
  if (result.depth) {
    list.push('int* returnSize');
    notes.push('// Allocate the result with malloc, and set *returnSize to its number of items.');
  }
  if (result.depth === 2) {
    list.push('int** returnColumnSizes');
    notes.push('// Allocate *returnColumnSizes too, and set (*returnColumnSizes)[i] to the number of items in row i.');
  }
  return `#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

${notes.map((note) => `${note}\n`).join('')}${cType(result)} solution(${list.join(', ') || 'void'}) {
    ${BODY}
}`;
}

const parseOutput = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** The starter code for every language. What staff wrote comes first. */
export function starterCodeOf(question: Question): Partial<Record<CodeLanguage, string>> {
  const own = Object.fromEntries(Object.entries(question.starterCode ?? {}).filter(([, code]) => code?.trim()));
  if (!question.testCases.length) return own;
  const inputs = question.testCases.map((tc) => parseInput(tc.input));
  const names = parameterNames(question, Math.max(...inputs.map((args) => args.length)));
  const parameters = names.map((name, i) => ({ name, ...typeOf(inputs.filter((args) => args.length > i).map((args) => args[i])) }));
  const result = typeOf(question.testCases.map((tc) => parseOutput(tc.expectedOutput)));
  return { java: java(parameters, result), c: c(parameters, result), cpp: cpp(parameters, result), ...own };
}
