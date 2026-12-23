export interface ListedCandidate {
  name: string;
  email: string;
  phone?: string;
}

export interface CandidateList {
  candidates: ListedCandidate[];
  /** Lines that cannot be used, with their number in the text. */
  problems: { line: number; text: string; reason: string }[];
  repeated: number;
}

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;.]{2,}$/;

/** Splits one line at the separator. Text in double quotes can hold the separator, as in files saved by Excel. */
function cells(line: string, separator: string): string[] {
  const out = [''];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') out[out.length - 1] += line[++i];
    else if (char === '"') quoted = !quoted;
    else if (char === separator && !quoted) out.push('');
    else out[out.length - 1] += char;
  }
  return out.map((cell) => cell.trim());
}

/**
 * Reads people from pasted spreadsheet cells or a CSV file. The email is found by its form, and a heading line can say
 * which columns hold the name and phone. Otherwise they are the first and second of the other columns.
 */
export function readCandidateList(text: string): CandidateList {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const first = lines.find((line) => line.trim()) ?? '';
  const separator = ['\t', ';', ','].find((s) => first.includes(s)) ?? ',';
  const list: CandidateList = { candidates: [], problems: [], repeated: 0 };
  const seen = new Set<string>();
  let columns: { name: number; email: number; phone: number } | undefined;
  let started = false;

  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const row = cells(line, separator);
    if (!started) {
      started = true;
      const find = (pattern: RegExp) => row.findIndex((cell) => pattern.test(cell));
      const email = find(/^e-?mail/i);
      if (email >= 0 && !row.some((cell) => EMAIL.test(cell))) {
        const name = find(/^(full |student |candidate )?name/i);
        columns = { email, name, phone: find(/phone|mobile|contact/i) };
        return;
      }
    }
    const emailAt = columns ? columns.email : row.findIndex((cell) => EMAIL.test(cell));
    const email = (row[emailAt] ?? '').toLowerCase();
    const others = row.filter((_, at) => at !== emailAt);
    const name = columns && columns.name >= 0 ? row[columns.name] : others[0];
    const phone = columns ? row[columns.phone] : others[1];

    const reason = !EMAIL.test(email) ? 'No valid email address' : !name ? 'No name' : undefined;
    if (reason) list.problems.push({ line: i + 1, text: line.trim().slice(0, 80), reason });
    else if (seen.has(email)) list.repeated++;
    else {
      seen.add(email);
      list.candidates.push({ name: name!.slice(0, 200), email, phone: phone?.slice(0, 50) || undefined });
    }
  });
  return list;
}
