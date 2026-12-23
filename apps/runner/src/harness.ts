// These programs run inside the container. They read one JSON job from stdin, call the candidate's
// solution(), and print the job's marker followed by the result as the last line of stdout.
// Expected answers are never sent here: the API compares results after the container is gone.

export const NODE_HARNESS = `
const fs = require('fs');
const job = JSON.parse(fs.readFileSync(0, 'utf8'));
const file = '/tmp/solution.' + (job.language === 'typescript' ? 'cts' : 'cjs');
fs.writeFileSync(file, job.source + "\\n;module.exports = typeof solution === 'function' ? solution : undefined;\\n");
(async () => {
  const solution = require(file);
  if (!solution) throw new Error('No function named "solution" was found');
  const started = performance.now();
  const result = await solution(...job.args);
  const ms = performance.now() - started;
  const report = { result: result === undefined ? null : result, ms, memoryKb: process.resourceUsage().maxRSS };
  fs.writeSync(1, '\\n' + job.marker + JSON.stringify(report) + '\\n');
  process.exit(0);
})().catch((err) => {
  fs.writeSync(2, String((err && err.message) || err));
  process.exit(1);
});
`;

export const PYTHON_HARNESS = `
import json, resource, sys, time
job = json.loads(sys.stdin.read())
scope = {'__name__': 'solution'}
try:
    exec(compile(job['source'], 'solution.py', 'exec'), scope)
    if not callable(scope.get('solution')):
        raise NameError('No function named "solution" was found')
    started = time.perf_counter()
    result = scope['solution'](*job['args'])
    ms = (time.perf_counter() - started) * 1000
    report = json.dumps({'result': result, 'ms': ms, 'memoryKb': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss})
except MemoryError:
    sys.exit(137)
except Exception as err:
    sys.stderr.write(type(err).__name__ + ': ' + str(err))
    sys.exit(1)
sys.stdout.write('\\n' + job['marker'] + report + '\\n')
`;
