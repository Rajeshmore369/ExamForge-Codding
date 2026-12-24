import { randomUUID } from 'crypto';
import { z } from 'zod';
import type { NewQuestion, Question } from '@platform/shared';

const difficulty = z.enum(['Easy', 'Medium', 'Hard']).default('Medium');
const marks = (fallback: number) =>
  z.coerce.number().int().min(1, 'Marks must be at least 1').max(1000, 'Marks can be at most 1000').default(fallback);

const codingSchema = z.object({
  type: z.literal('CODING'),
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().min(1, 'Description is required').max(20_000),
  inputFormat: z.string().max(2000).optional(),
  outputFormat: z.string().max(2000).optional(),
  constraints: z.string().max(2000).optional(),
  difficulty,
  marks: marks(30),
  starterCode: z
    .object({
      javascript: z.string().max(20_000).optional(),
      typescript: z.string().max(20_000).optional(),
      python: z.string().max(20_000).optional(),
      java: z.string().max(20_000).optional(),
      c: z.string().max(20_000).optional(),
      cpp: z.string().max(20_000).optional(),
    })
    .optional(),
  testCases: z
    .array(
      z.object({
        input: z.string().max(100_000),
        expectedOutput: z.string().trim().min(1, 'Each test case needs an expected output').max(100_000),
        hidden: z.boolean().default(false),
      }),
    )
    .min(1, 'A coding question needs at least one test case')
    .max(50),
});

const mcqSchema = z.object({
  type: z.literal('MCQ'),
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().min(1, 'Question text is required').max(20_000),
  difficulty,
  marks: marks(2),
  options: z
    .array(z.object({ text: z.string().trim().min(1, 'An option is empty').max(2000), correct: z.boolean() }))
    .min(2, 'A multiple choice question needs at least 2 options')
    .max(10, 'A multiple choice question can have at most 10 options')
    .refine((options) => options.some((o) => o.correct), 'Mark at least one option as correct')
    .refine((options) => new Set(options.map((o) => o.text)).size === options.length, 'Two options are the same'),
  explanation: z.string().trim().max(5000).optional(),
});

const writtenSchema = z.object({
  type: z.literal('WRITTEN'),
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().min(1, 'Question text is required').max(20_000),
  difficulty,
  marks: marks(5),
  explanation: z.string().trim().max(20_000).optional(),
});

/** A question without a type is a coding question, as it was before multiple choice existed. */
export const newQuestionSchema = z.preprocess(
  (value) => (value && typeof value === 'object' && !('type' in value) ? { ...value, type: 'CODING' } : value),
  z.discriminatedUnion('type', [codingSchema, mcqSchema, writtenSchema], 'Question type must be CODING, MCQ or WRITTEN'),
);

// Java, C and C++ are left out: src/starters.ts makes their starter code from the test cases.
const BLANK_STARTER = {
  javascript: `function solution(input) {\n  // Your code here\n}`,
  typescript: `function solution(input: any): any {\n  // Your code here\n}`,
  python: `def solution(input):\n    # Your code here\n    pass`,
};

export function shortTitle(text: string): string {
  const line = text.split('\n')[0].trim();
  return line.length > 80 ? `${line.slice(0, 77).trimEnd()}...` : line;
}

export function buildQuestion(input: NewQuestion, order: number): Question {
  const id = `q_${randomUUID()}`;
  const common = {
    id,
    title: input.title || shortTitle(input.description),
    description: input.description,
    difficulty: input.difficulty ?? 'Medium',
    order,
    createdAt: new Date().toISOString(),
  };
  if (input.type === 'MCQ') {
    const options = input.options.map(({ text, correct }, i) => ({ id: `opt_${i + 1}`, text, correct }));
    const correctOptionIds = options.filter((o) => o.correct).map((o) => o.id);
    return {
      ...common,
      type: 'MCQ',
      marks: input.marks ?? 2,
      options: options.map(({ id, text }) => ({ id, text })),
      multipleAnswers: correctOptionIds.length > 1,
      correctOptionIds,
      explanation: input.explanation || undefined,
      testCases: [],
    };
  }
  if (input.type === 'WRITTEN') {
    return { ...common, type: 'WRITTEN', marks: input.marks ?? 5, explanation: input.explanation || undefined, testCases: [] };
  }
  return {
    ...common,
    type: 'CODING',
    marks: input.marks ?? 30,
    inputFormat: input.inputFormat,
    outputFormat: input.outputFormat,
    constraints: input.constraints,
    starterCode: { ...BLANK_STARTER, ...input.starterCode },
    testCases: input.testCases.map(({ input: testInput, expectedOutput, hidden }, i) => ({
      id: `tc_${id}_${i + 1}`,
      questionId: id,
      input: testInput,
      expectedOutput,
      hidden,
      timeLimitMs: 2000,
      memoryLimitMb: 256,
    })),
  };
}
