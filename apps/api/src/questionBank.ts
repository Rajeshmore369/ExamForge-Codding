import type { BankQuestion, NewCodingQuestion, NewMcqQuestion, QuestionBank } from '@platform/shared';

type Difficulty = 'Easy' | 'Medium' | 'Hard';
const MCQ_MARKS = { Easy: 2, Medium: 3, Hard: 4 };

/** Options that start with "*" are correct. */
const mcq = (
  id: string,
  topic: string,
  difficulty: Difficulty,
  title: string,
  description: string,
  options: string[],
  explanation: string,
): BankQuestion & NewMcqQuestion => ({
  id,
  type: 'MCQ',
  topic,
  difficulty,
  marks: MCQ_MARKS[difficulty],
  title,
  description,
  options: options.map((o) => ({ text: o.replace(/^\*/, ''), correct: o.startsWith('*') })),
  explanation,
});

const starter = (args: string, tsArgs: string, tsResult: string): NewCodingQuestion['starterCode'] => ({
  javascript: `function solution(${args}) {\n  // Your code here\n}`,
  typescript: `function solution(${tsArgs}): ${tsResult} {\n  // Your code here\n}`,
  python: `def solution(${args}):\n    # Your code here\n    pass`,
});
const sample = (input: string, expectedOutput: string) => ({ input, expectedOutput, hidden: false });
const hidden = (input: string, expectedOutput: string) => ({ input, expectedOutput, hidden: true });

const MULTIPLE_CHOICE = [
  // JavaScript and TypeScript
  mcq('js-closure-var', 'JavaScript', 'Medium', 'var in a loop with setTimeout',
    'What does this code print?\n```\nfor (var i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i), 0);\n}\n```',
    ['0 1 2', '*3 3 3', '2 2 2', 'undefined undefined undefined'],
    'var is shared by the whole function. The callbacks run after the loop, when i is already 3.'),
  mcq('js-event-loop', 'JavaScript', 'Medium', 'Order of promises and timers',
    "In which order does this code print?\n```\nconsole.log('A');\nsetTimeout(() => console.log('B'), 0);\nPromise.resolve().then(() => console.log('C'));\nconsole.log('D');\n```",
    ['A B C D', 'A D B C', '*A D C B', 'A C D B'],
    'Code that is not asynchronous runs first. Promise callbacks (microtasks) run before timers.'),
  mcq('js-strict-equality', 'JavaScript', 'Easy', 'Loose and strict equality',
    'Which expression is `true`?',
    ["*0 == ''", "0 === ''", 'NaN === NaN', 'null === undefined'],
    'With ==, the empty string is converted to 0. With ===, values of different types are never equal, and NaN is not equal to itself.'),
  mcq('js-array-mutation', 'JavaScript', 'Medium', 'Array methods that change the array',
    'Which of these array methods change the original array?',
    ['*sort', 'map', '*splice', 'filter', 'slice'],
    'sort and splice work in place. map, filter and slice return a new array.'),
  mcq('js-const-object', 'JavaScript', 'Easy', 'Changing a const object',
    'What happens when this code runs?\n```\nconst user = { name: \'Asha\' };\nuser.name = \'Ravi\';\nconsole.log(user.name);\n```',
    ['TypeError: Assignment to constant variable', 'It prints Asha', 'It prints undefined', '*It prints Ravi'],
    'const stops the variable from pointing to another object. The object itself can still change.'),
  mcq('ts-unknown', 'TypeScript', 'Medium', 'unknown compared with any',
    'What is the main difference between `unknown` and `any` in TypeScript?',
    ['There is no difference', '*A value of type unknown must be checked or narrowed before it is used', 'unknown can hold only null and undefined', 'any is checked more strictly than unknown'],
    'any turns type checking off. unknown accepts every value too, but needs a check before use.'),
  mcq('ts-runtime-types', 'TypeScript', 'Easy', 'Interfaces at run time',
    'What is left of a TypeScript `interface` after the code is compiled to JavaScript?',
    ['A class with the same name', 'An object that describes the fields', '*Nothing', 'A function that checks the type'],
    'Interfaces are used only while type checking. They are removed from the output.'),

  // Python
  mcq('py-mutable-default', 'Python', 'Medium', 'Mutable default argument',
    'What does this code print?\n```\ndef add(item, items=[]):\n    items.append(item)\n    return items\n\nadd(1)\nprint(add(2))\n```',
    ['[2]', '*[1, 2]', '[1]', 'TypeError'],
    'The default list is created once, when the function is defined, and every call shares it.'),
  mcq('py-slice', 'Python', 'Easy', 'Reversing a string with a slice',
    "What is the value of `'python'[::-1]`?",
    ["'python'", "'n'", "*'nohtyp'", 'IndexError'],
    'A step of -1 walks through the string from the end to the start.'),
  mcq('py-immutable', 'Python', 'Easy', 'Immutable types',
    'Which of these Python types are immutable?',
    ['*tuple', 'list', 'dict', '*str', '*frozenset'],
    'A tuple, a str and a frozenset cannot change after they are created.'),
  mcq('py-is-vs-eq', 'Python', 'Medium', 'is compared with ==',
    'What does this code print?\n```\na = [1, 2]\nb = [1, 2]\nprint(a == b, a is b)\n```',
    ['*True False', 'True True', 'False False', 'False True'],
    '== compares the contents. is checks whether both names point to the same object.'),
  mcq('py-generator', 'Python', 'Hard', 'Using a generator twice',
    'What does this code print?\n```\nsquares = (n * n for n in range(4))\nprint(sum(squares), sum(squares))\n```',
    ['14 14', '30 30', 'TypeError', '*14 0'],
    'The first sum uses the generator up, so the second sum has nothing left to add.'),

  // SQL
  mcq('sql-left-join', 'SQL', 'Easy', 'Rows returned by LEFT JOIN',
    'What does `customers LEFT JOIN orders` return for a customer who has no orders?',
    ['Nothing: the customer is left out', '*One row, with NULL in the columns of orders', 'One row for every order in the table', 'An error'],
    'A LEFT JOIN keeps every row of the left table and fills the missing side with NULL.'),
  mcq('sql-having', 'SQL', 'Medium', 'Filtering groups',
    'Which query lists the departments that have more than 5 employees?',
    ['SELECT dept FROM employees WHERE COUNT(*) > 5 GROUP BY dept', 'SELECT dept FROM employees GROUP BY dept WHERE COUNT(*) > 5', 'SELECT dept FROM employees ORDER BY COUNT(*) > 5', '*SELECT dept FROM employees GROUP BY dept HAVING COUNT(*) > 5'],
    'WHERE filters rows before they are grouped. HAVING filters the groups.'),
  mcq('sql-null', 'SQL', 'Medium', 'Comparing with NULL',
    'Which condition finds the rows where `email` has no value?',
    ['email = NULL', '*email IS NULL', "email = ''", 'email == NULL'],
    'A comparison with NULL using = is never true. IS NULL is the correct test.'),
  mcq('sql-index', 'SQL', 'Medium', 'Effects of an index',
    'Which statements about adding an index to a large table are usually true?',
    ['*Searches on the indexed column can become faster', '*Inserts and updates become a little slower', 'The table uses less disk space', 'Every query on the table becomes faster'],
    'An index is extra data that has to be stored and kept up to date. It helps only the queries that can use it.'),

  // Data structures and algorithms
  mcq('dsa-binary-search', 'Data structures', 'Easy', 'Binary search',
    'What must be true before binary search can be used on an array?',
    ['It has an even number of items', 'It has no duplicates', '*It is sorted', 'It contains only numbers'],
    'Binary search drops half of the items at each step, which works only when they are in order.'),
  mcq('dsa-stack', 'Data structures', 'Easy', 'Last in, first out',
    'Which data structure removes the most recently added item first?',
    ['Queue', '*Stack', 'Binary search tree', 'Hash table'],
    'A stack works last in, first out. A queue works first in, first out.'),
  mcq('dsa-hash-lookup', 'Data structures', 'Easy', 'Hash table lookup',
    'What is the average time to find a key in a hash table with n items?',
    ['*O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    'The hash gives the position directly. The worst case, with many collisions, is O(n).'),
  mcq('dsa-nested-loop', 'Data structures', 'Medium', 'Complexity of nested loops',
    'What is the time complexity of this code?\n```\nfor (let i = 0; i < n; i++) {\n  for (let j = 1; j < n; j *= 2) {\n    count++;\n  }\n}\n```',
    ['O(n)', 'O(n^2)', 'O(log n)', '*O(n log n)'],
    'The outer loop runs n times. The inner loop doubles j each time, so it runs about log n times.'),
  mcq('dsa-worst-case-sort', 'Data structures', 'Hard', 'Sorting in the worst case',
    'Which sorting algorithms take O(n log n) time even in the worst case?',
    ['Quicksort that always picks the first item as pivot', '*Merge sort', '*Heapsort', 'Insertion sort', 'Bubble sort'],
    'Quicksort with a poor pivot, insertion sort and bubble sort all take O(n^2) in the worst case.'),

  // Web
  mcq('web-status-401', 'Web', 'Easy', 'Status code for a missing sign-in',
    'Which HTTP status code should an API return when the request has no valid sign-in?',
    ['400', '*401', '404', '500'],
    '401 means that the request is not authenticated. 403 means that the user is known but not allowed.'),
  mcq('web-idempotent', 'Web', 'Medium', 'Idempotent HTTP methods',
    'Which HTTP methods are defined as idempotent, so that repeating a request has the same effect as sending it once?',
    ['*GET', 'POST', '*PUT', '*DELETE'],
    'Sending the same POST twice may create two records. The others leave the server in the same state.'),
  mcq('web-cors', 'Web', 'Medium', 'What CORS does',
    'What does a CORS response header such as `Access-Control-Allow-Origin` control?',
    ['Which users may sign in', 'Whether the connection is encrypted', '*Which other websites may read the response in a browser', 'How long the response is cached'],
    'Browsers stop scripts from reading responses of another origin unless that server allows it.'),
  mcq('web-react-key', 'Web', 'Medium', 'Keys in a React list',
    'Why does React need a stable `key` for each item in a list?',
    ['*To match items between renders, so that each one keeps its own state', 'To sort the list', 'To give each element an HTML id', 'To encrypt the data of the item'],
    'With an unstable key, such as an index in a list that changes order, state can end up on the wrong item.'),

  // Security
  mcq('sec-sql-injection', 'Security', 'Easy', 'Preventing SQL injection',
    'What is the most reliable way to prevent SQL injection?',
    ['Hiding database error messages', 'Limiting the length of the input', 'Using HTTPS', '*Using parameterized queries'],
    'Parameters are sent apart from the SQL text, so input can never become part of the command.'),
  mcq('sec-password-storage', 'Security', 'Medium', 'Storing passwords',
    'How should a website store the passwords of its users?',
    ['Encrypted with AES, with the key in the code', 'As an MD5 hash', '*As a salted hash made by a slow algorithm such as Argon2 or bcrypt', 'Encoded as Base64'],
    'A slow, salted hash makes guessing expensive. MD5 is too fast, Base64 is not protection, and encryption can be reversed with the key.'),
  mcq('sec-xss', 'Security', 'Medium', 'Reducing the risk of XSS',
    'Which measures reduce the risk or the damage of cross-site scripting (XSS)?',
    ['*Escaping user input when it is shown in a page', '*Setting a Content-Security-Policy header', '*Marking session cookies as HttpOnly', 'Storing the session token in localStorage'],
    'Any script on the page can read localStorage, so a token there is easier to steal.'),

  // Git
  mcq('git-revert', 'Git', 'Medium', 'Undoing a pushed commit',
    'Which command undoes a commit that others have already pulled, without rewriting history?',
    ['git reset --hard HEAD~1', '*git revert <commit>', 'git commit --amend', 'git rebase -i HEAD~2'],
    'git revert adds a new commit that reverses the change. The other commands rewrite history.'),
  mcq('git-fetch-pull', 'Git', 'Easy', 'git fetch compared with git pull',
    'What does `git pull` do that `git fetch` does not?',
    ['It downloads commits from the remote', 'It uploads local commits', '*It also brings the downloaded commits into the current branch', 'It deletes local changes'],
    'git pull is git fetch followed by a merge or a rebase.'),
];

const CODING: (BankQuestion & NewCodingQuestion)[] = [
  {
    id: 'code-fizzbuzz',
    type: 'CODING',
    topic: 'Coding',
    title: 'FizzBuzz List',
    difficulty: 'Easy',
    marks: 20,
    description: `Given an integer \`n\`, return an array of strings for the numbers from 1 to \`n\`:
- "FizzBuzz" when the number is divisible by both 3 and 5
- "Fizz" when it is divisible by 3 only
- "Buzz" when it is divisible by 5 only
- the number itself, as a string, in every other case

Example:
\`\`\`
Input: n = 5
Output: ["1", "2", "Fizz", "4", "Buzz"]
\`\`\``,
    inputFormat: 'Integer n',
    outputFormat: 'Array of strings',
    constraints: '1 <= n <= 1000',
    starterCode: starter('n', 'n: number', 'string[]'),
    testCases: [
      sample('5', '["1", "2", "Fizz", "4", "Buzz"]'),
      sample('3', '["1", "2", "Fizz"]'),
      hidden('1', '["1"]'),
      hidden('15', '["1", "2", "Fizz", "4", "Buzz", "Fizz", "7", "8", "Fizz", "Buzz", "11", "Fizz", "13", "14", "FizzBuzz"]'),
    ],
  },
  {
    id: 'code-second-largest',
    type: 'CODING',
    topic: 'Coding',
    title: 'Second Largest Number',
    difficulty: 'Easy',
    marks: 20,
    description: `Given an array of integers \`nums\`, return the second largest different value. Equal numbers count once. Return \`-1\` when there is no such value.

Example:
\`\`\`
Input: nums = [4, 9, 9, 7]
Output: 7
\`\`\``,
    inputFormat: 'JSON array of integers nums',
    outputFormat: 'Integer',
    constraints: '1 <= nums.length <= 10^4\n0 <= nums[i] <= 10^9',
    starterCode: starter('nums', 'nums: number[]', 'number'),
    testCases: [
      sample('[4, 9, 9, 7]', '7'),
      sample('[5, 5]', '-1'),
      hidden('[1]', '-1'),
      hidden('[10, 2, 33, 4, 33, 21]', '21'),
      hidden('[0, 3]', '0'),
    ],
  },
  {
    id: 'code-two-sum',
    type: 'CODING',
    topic: 'Coding',
    title: 'Two Sum Target Index',
    difficulty: 'Easy',
    marks: 25,
    description: `Given an array of integers \`nums\` and an integer \`target\`, return the indices \`[i, j]\` of the two numbers that add up to \`target\`, with \`i < j\`.

Each input has exactly one solution. The same element cannot be used twice.

Example:
\`\`\`
Input: nums = [2, 7, 11, 15], target = 9
Output: [0, 1]
\`\`\``,
    inputFormat: 'Line 1: JSON array of integers nums\nLine 2: Integer target',
    outputFormat: 'JSON array [i, j]',
    constraints: '2 <= nums.length <= 10^4\n-10^9 <= nums[i] <= 10^9',
    starterCode: starter('nums, target', 'nums: number[], target: number', 'number[]'),
    testCases: [
      sample('[2, 7, 11, 15]\n9', '[0, 1]'),
      sample('[3, 2, 4]\n6', '[1, 2]'),
      hidden('[11, 15, 3, 8]\n18', '[1, 2]'),
      hidden('[-3, 8, 5, 3]\n0', '[0, 3]'),
    ],
  },
  {
    id: 'code-parentheses',
    type: 'CODING',
    topic: 'Coding',
    title: 'Valid Parentheses Validator',
    difficulty: 'Easy',
    marks: 25,
    description: `Given a string \`s\` that contains only the characters \`()[]{}\`, return whether it is valid.

It is valid when every bracket is closed by a bracket of the same type and in the correct order.

Example:
\`\`\`
Input: s = "()[]{}"
Output: true
\`\`\``,
    inputFormat: 'String s',
    outputFormat: 'true or false',
    constraints: '1 <= s.length <= 10^4',
    starterCode: starter('s', 's: string', 'boolean'),
    testCases: [
      sample('"()[]{}"', 'true'),
      sample('"(]"', 'false'),
      hidden('"({[()]})"', 'true'),
      hidden('"((("', 'false'),
      hidden('"([)]"', 'false'),
    ],
  },
  {
    id: 'code-longest-substring',
    type: 'CODING',
    topic: 'Coding',
    title: 'Longest Substring Without Repeating Characters',
    difficulty: 'Medium',
    marks: 35,
    description: `Given a string \`s\`, return the length of the longest substring that has no repeated character.

Example:
\`\`\`
Input: s = "abcabcbb"
Output: 3
Explanation: "abc" is the longest one.
\`\`\``,
    inputFormat: 'String s',
    outputFormat: 'Integer',
    constraints: '1 <= s.length <= 10^4',
    starterCode: starter('s', 's: string', 'number'),
    testCases: [
      sample('"abcabcbb"', '3'),
      sample('"bbbbb"', '1'),
      hidden('"pwwkew"', '3'),
      hidden('"abba"', '2'),
      hidden('"abcdefg"', '7'),
    ],
  },
  {
    id: 'code-merge-intervals',
    type: 'CODING',
    topic: 'Coding',
    title: 'Merge Overlapping Intervals',
    difficulty: 'Medium',
    marks: 35,
    description: `Given an array of intervals \`[start, end]\`, merge all intervals that overlap or touch. Return the result sorted by start.

Example:
\`\`\`
Input: intervals = [[1, 3], [2, 6], [8, 10]]
Output: [[1, 6], [8, 10]]
\`\`\``,
    inputFormat: 'JSON array of [start, end] pairs',
    outputFormat: 'JSON array of [start, end] pairs',
    constraints: '1 <= intervals.length <= 10^4\n0 <= start <= end <= 10^6',
    starterCode: starter('intervals', 'intervals: number[][]', 'number[][]'),
    testCases: [
      sample('[[1, 3], [2, 6], [8, 10]]', '[[1, 6], [8, 10]]'),
      sample('[[1, 4], [4, 5]]', '[[1, 5]]'),
      hidden('[[5, 6], [1, 2]]', '[[1, 2], [5, 6]]'),
      hidden('[[1, 10], [2, 3], [4, 5]]', '[[1, 10]]'),
      hidden('[[7, 7]]', '[[7, 7]]'),
    ],
  },
  {
    id: 'code-top-words',
    type: 'CODING',
    topic: 'Coding',
    title: 'Most Frequent Words',
    difficulty: 'Medium',
    marks: 35,
    description: `Given an array of lowercase words \`words\` and an integer \`k\`, return the \`k\` most frequent words, most frequent first. Words with the same count are in alphabetical order.

Example:
\`\`\`
Input: words = ["to", "be", "or", "not", "to", "be"], k = 2
Output: ["be", "to"]
\`\`\``,
    inputFormat: 'Line 1: JSON array of strings words\nLine 2: Integer k',
    outputFormat: 'JSON array of strings',
    constraints: '1 <= words.length <= 10^4\n1 <= k <= number of different words',
    starterCode: starter('words, k', 'words: string[], k: number', 'string[]'),
    testCases: [
      sample('["to", "be", "or", "not", "to", "be"]\n2', '["be", "to"]'),
      sample('["a", "b", "b"]\n1', '["b"]'),
      hidden('["z", "y", "x"]\n3', '["x", "y", "z"]'),
      hidden('["go", "js", "go", "py", "js", "go"]\n2', '["go", "js"]'),
    ],
  },
  {
    id: 'code-lru-cache',
    type: 'CODING',
    topic: 'Coding',
    title: 'LRU Cache Design',
    difficulty: 'Hard',
    marks: 40,
    description: `Simulate a Least Recently Used (LRU) cache that holds at most \`capacity\` keys. \`ops\` is a list of operations:
- \`["PUT", key, value]\` stores a value. When the cache is full, the key that was used least recently is removed first.
- \`["GET", key]\` reads a value, or -1 when the key is not in the cache.

Both operations count as using the key. Return the results of all GET operations. Aim for O(1) time for each operation.

Example:
\`\`\`
Input: capacity = 2, ops = [["PUT", 1, 1], ["PUT", 2, 2], ["GET", 1], ["PUT", 3, 3], ["GET", 2]]
Output: [1, -1]
\`\`\``,
    inputFormat: 'Line 1: Integer capacity\nLine 2: JSON array of operations ops',
    outputFormat: 'JSON array of integers',
    constraints: '1 <= capacity <= 1000\n1 <= ops.length <= 1000',
    starterCode: starter('capacity, ops', 'capacity: number, ops: [string, number, number?][]', 'number[]'),
    testCases: [
      sample('2\n[["PUT", 1, 1], ["PUT", 2, 2], ["GET", 1], ["PUT", 3, 3], ["GET", 2]]', '[1, -1]'),
      sample('1\n[["PUT", 10, 100], ["GET", 10], ["PUT", 20, 200], ["GET", 10], ["GET", 20]]', '[100, -1, 200]'),
      hidden('2\n[["PUT", 1, 1], ["PUT", 2, 2], ["PUT", 1, 5], ["PUT", 3, 3], ["GET", 1], ["GET", 2]]', '[5, -1]'),
      hidden('3\n[["GET", 4], ["PUT", 4, 4], ["GET", 4]]', '[-1, 4]'),
    ],
  },
];

export const QUESTION_BANK: QuestionBank = {
  questions: [...MULTIPLE_CHOICE, ...CODING],
  templates: [
    {
      id: 'full-stack',
      title: 'Full-stack developer test',
      description: 'Multiple choice on JavaScript, SQL, web, security and Git, then two coding problems.',
      durationMinutes: 60,
      questionIds: [
        'js-closure-var', 'js-event-loop', 'js-array-mutation', 'ts-unknown', 'sql-left-join', 'sql-having',
        'web-status-401', 'web-idempotent', 'sec-sql-injection', 'git-revert', 'code-two-sum', 'code-longest-substring',
      ],
    },
    {
      id: 'python',
      title: 'Python developer test',
      description: 'Multiple choice on Python, SQL and data structures, then two coding problems.',
      durationMinutes: 60,
      questionIds: [
        'py-mutable-default', 'py-slice', 'py-immutable', 'py-is-vs-eq', 'py-generator', 'sql-null', 'sql-index',
        'dsa-binary-search', 'dsa-hash-lookup', 'dsa-worst-case-sort', 'code-second-largest', 'code-merge-intervals',
      ],
    },
    {
      id: 'fresher',
      title: 'Entry-level screening test',
      description: 'Easy multiple choice on the basics, then two easy coding problems.',
      durationMinutes: 40,
      questionIds: [
        'js-strict-equality', 'js-const-object', 'py-slice', 'sql-left-join', 'dsa-binary-search', 'dsa-stack',
        'dsa-hash-lookup', 'web-status-401', 'sec-sql-injection', 'git-fetch-pull', 'code-fizzbuzz', 'code-parentheses',
      ],
    },
  ],
};

const byId = new Map(QUESTION_BANK.questions.map((question) => [question.id, question]));

/** The ready-made questions with these ids, in this order. Unknown and repeated ids are left out. */
export const fromBank = (ids: string[], findOwn: (id: string) => BankQuestion | undefined = () => undefined): BankQuestion[] =>
  [...new Set(ids)].flatMap((id) => byId.get(id) ?? findOwn(id) ?? []);
