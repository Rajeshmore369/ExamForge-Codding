// Correct answers to the demo questions. Used for the demo submissions and the tests, and never sent to candidates.
export const SEED_SOLUTIONS = {
  q_1: {
    javascript: `function solution(nums, target) {
  const map = new Map();
  for (let j = 0; j < nums.length; j++) {
    const val = nums[j];
    if (map.has(val - target)) return [map.get(val - target), j];
    if (map.has(val + target)) return [map.get(val + target), j];
    if (!map.has(val)) map.set(val, j);
  }
  return [-1, -1];
}`,
    typescript: `function solution(nums: number[], target: number): [number, number] {
  const map = new Map<number, number>();
  for (let j = 0; j < nums.length; j++) {
    const val = nums[j];
    if (map.has(val - target)) return [map.get(val - target)!, j];
    if (map.has(val + target)) return [map.get(val + target)!, j];
    if (!map.has(val)) map.set(val, j);
  }
  return [-1, -1];
}`,
    python: `def solution(nums, target):
    seen = {}
    for j, val in enumerate(nums):
        if (val - target) in seen:
            return [seen[val - target], j]
        if (val + target) in seen:
            return [seen[val + target], j]
        if val not in seen:
            seen[val] = j
    return [-1, -1]`,
  },
  q_2: {
    javascript: `function solution(s, k) {
  function check(left, right, removesLeft) {
    while (left < right) {
      if (s[left] === s[right]) {
        left++;
        right--;
      } else {
        if (removesLeft === 0) return false;
        return check(left + 1, right, removesLeft - 1) || check(left, right - 1, removesLeft - 1);
      }
    }
    return true;
  }
  return check(0, s.length - 1, k);
}`,
    typescript: `function solution(s: string, k: number): boolean {
  function check(left: number, right: number, removesLeft: number): boolean {
    while (left < right) {
      if (s[left] === s[right]) {
        left++;
        right--;
      } else {
        if (removesLeft === 0) return false;
        return check(left + 1, right, removesLeft - 1) || check(left, right - 1, removesLeft - 1);
      }
    }
    return true;
  }
  return check(0, s.length - 1, k);
}`,
    python: `def solution(s: str, k: int) -> bool:
    def check(left, right, rem):
        while left < right:
            if s[left] == s[right]:
                left += 1
                right -= 1
            else:
                if rem == 0:
                    return False
                return check(left + 1, right, rem - 1) or check(left, right - 1, rem - 1)
        return True
    return check(0, len(s) - 1, k)`,
  },
  q_3: {
    javascript: `function solution(capacity, ops) {
  const cache = new Map();
  const results = [];

  for (const op of ops) {
    const type = op[0];
    if (type === 'GET') {
      const key = op[1];
      if (!cache.has(key)) {
        results.push(-1);
      } else {
        const val = cache.get(key);
        cache.delete(key);
        cache.set(key, val);
        results.push(val);
      }
    } else if (type === 'PUT') {
      const key = op[1];
      const val = op[2];
      if (cache.has(key)) {
        cache.delete(key);
      } else if (cache.size >= capacity) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
      }
      cache.set(key, val);
    }
  }
  return results;
}`,
    typescript: `function solution(capacity: number, ops: Array<[string, number, number?]>): number[] {
  const cache = new Map<number, number>();
  const results: number[] = [];

  for (const op of ops) {
    const type = op[0];
    if (type === 'GET') {
      const key = op[1];
      if (!cache.has(key)) {
        results.push(-1);
      } else {
        const val = cache.get(key)!;
        cache.delete(key);
        cache.set(key, val);
        results.push(val);
      }
    } else if (type === 'PUT') {
      const key = op[1];
      const val = op[2]!;
      if (cache.has(key)) {
        cache.delete(key);
      } else if (cache.size >= capacity) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, val);
    }
  }
  return results;
}`,
    python: `def solution(capacity, ops):
    from collections import OrderedDict
    cache = OrderedDict()
    results = []
    for op in ops:
        t = op[0]
        if t == "GET":
            k = op[1]
            if k in cache:
                cache.move_to_end(k)
                results.append(cache[k])
            else:
                results.append(-1)
        elif t == "PUT":
            k, v = op[1], op[2]
            if k in cache:
                cache.move_to_end(k)
            cache[k] = v
            if len(cache) > capacity:
                cache.popitem(last=False)
    return results`,
  },
};
