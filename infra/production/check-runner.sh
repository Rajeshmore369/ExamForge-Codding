#!/usr/bin/env bash
# Checks the runner from the main server. Run it in the examforge folder after every change of runner:
#   infra/production/check-runner.sh [PRIVATE_IP]
# With an address, it first saves the address as the new RUNNER_URL and restarts the API.
set -euo pipefail
cd "$(dirname "$0")/app"

if [[ -n ${1:-} ]]; then
  [[ $1 =~ ^10\.[0-9.]+$|^192\.168\.[0-9.]+$|^172\.[0-9.]+$ ]] || { echo "That is not a private address: $1" >&2; exit 1; }
  sed -i "s#^RUNNER_URL=.*#RUNNER_URL=http://$1:4200#" .env
  docker compose up -d --wait api
fi

docker compose exec -T api node --input-type=module -e '
const run = (language, source, expected) =>
  fetch(`${process.env.RUNNER_URL}/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RUNNER_TOKEN}` },
    body: JSON.stringify({ language, source, tests: [{ args: [2, 3], timeLimitMs: 2000, memoryLimitMb: 256 }] }),
    signal: AbortSignal.timeout(60000),
  }).then(async (res) => {
    if (res.status === 401) throw new Error("the RUNNER_TOKEN is not the same on both servers");
    if (!res.ok) throw new Error(`the runner answered ${res.status}`);
    const { outcomes: [o] } = await res.json();
    if (o.status !== "OK" || !expected(o.result)) throw new Error(`${language} gave ${JSON.stringify(o)}`);
    console.log(`${language}: OK`);
  });
try {
  await run("python", "def solution(a, b):\n    return a + b", (r) => r === 5);
  await run("javascript", "function solution(a, b) { return a + b }", (r) => r === 5);
  await run("java", "class Solution { int solution(int a, int b) { return a + b; } }", (r) => r === 5);
  await run("c", "int solution(int a, int b) { return a + b; }", (r) => r === 5);
  await run("cpp", "int solution(int a, int b) { return a + b; }", (r) => r === 5);
  await run("javascript", "function solution() { return require(\"os\").release() }", (r) => r.includes("gvisor"));
  console.log("The runner works and gVisor is on.");
} catch (err) {
  console.error("The runner does NOT work:", err.cause?.code ?? err.message);
  process.exit(1);
}'
