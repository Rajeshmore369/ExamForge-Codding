import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';

export type CompiledLanguage = 'java' | 'c' | 'cpp';

const harness = (file: string) => readFileSync(join(__dirname, '../harness', file));
const CPP_HARNESS = harness('harness.hpp');
const JAVA_HARNESS = harness('ExamForgeHarness.java');

export const NO_SOLUTION = 'No function named "solution" was found';
const WRONG_TYPES =
  'The parameters or the return type of solution() are not supported. Use the ones of the starter code, and do not make it static.';

// Range checks in the C++ library turn a silent wrong answer into a clear error.
const GXX = 'g++ -std=c++20 -O2 -w -fmax-errors=5 -fdiagnostics-color=never -D_GLIBCXX_ASSERTIONS';
const INCLUDE = '-include /exam/harness.hpp';

/**
 * Reading the C++ library takes longer than compiling a typical answer. The runner does it once and keeps the result in
 * an image, together with the harness. The tag changes with everything that the result depends on.
 */
export const GCC_SETUP = {
  script: `mkdir /exam && cd /exam && cat > harness.hpp && ${GXX} -x c++-header harness.hpp`,
  input: CPP_HARNESS,
  tag: (baseImage: string) =>
    `examforge-gcc:${createHash('sha256').update(baseImage).update(GXX).update(CPP_HARNESS).digest('hex').slice(0, 16)}`,
};

interface Compiler {
  /** Shell script that compiles stdin and prints the program. */
  script: string;
  /** Sent before the candidate's code, when it is not in the image already. */
  harness?: Buffer;
  /** Added after the candidate's code. */
  suffix: string;
  /** Shell command that starts the program. It is saved in the file "program". */
  start: (memoryLimitMb: number) => string;
}

export const COMPILERS: Record<CompiledLanguage, Compiler> = {
  cpp: {
    script: `cat > solution.cpp
${GXX} ${INCLUDE} solution.cpp -s -o program >&2 && cat program`,
    suffix: '\n#line 1 "exam"\nsigned main() { return examforge::run(&solution); }\n',
    start: () => 'chmod +x program && exec ./program',
  },
  // The C compiler writes down the declaration of solution(), and a small C++ program calls it.
  c: {
    script: `cat > solution.c
gcc -std=gnu17 -O2 -w -fmax-errors=5 -fdiagnostics-color=never -aux-info declarations -c solution.c || exit 1
declaration=$(sed -n 's|^/\\* solution\\.c:[0-9]*:[A-Z]*F \\*/ \\(.*[ *]solution (.*);\\).*$|\\1|p' declarations | head -n 1)
[ -n "$declaration" ] || { echo '${NO_SOLUTION}' >&2; exit 1; }
printf '#define _Bool bool\\nextern "C" { %s }\\nint main() { return examforge::run(&solution); }\\n' "$declaration" > main.cpp
${GXX} ${INCLUDE} -c main.cpp 2>/dev/null || { echo '${WRONG_TYPES}' >&2; exit 1; }
g++ main.o solution.o -s -o program >&2 && cat program`,
    suffix: '\n',
    start: () => 'chmod +x program && exec ./program',
  },
  java: {
    script: `head -c ${JAVA_HARNESS.length} > ExamForgeHarness.java; cat > Solution.java
javac -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 -J-Xmx320m -encoding UTF-8 -proc:none -nowarn -Xmaxerrs 5 -d classes Solution.java ExamForgeHarness.java >&2 && tar -c -C classes . `,
    harness: JAVA_HARNESS,
    suffix: '\n',
    start: (memoryLimitMb) =>
      `mkdir classes && tar -x -C classes -f program && exec java -XX:+UseSerialGC -XX:-UsePerfData -Xshare:auto -Xss16m -Xmx${memoryLimitMb}m -cp classes ExamForgeHarness`,
  },
};
