import { strToU8, zip } from 'fflate';

/** Text is always written as text, so an answer that starts with = never runs as a formula. */
export type Cell = string | number | Date | undefined;

export interface Sheet {
  /** At most 31 characters, without any of : \ / ? * [ ] */
  name: string;
  columns: { header: string; width?: number }[];
  rows: Cell[][];
}

/** Excel refuses a file with a longer text in one cell. */
const MAX_TEXT = 32_767;
const CUT = '\n[Cut here: too long for Excel]';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEADER_STYLE = 1;
const DATE_STYLE = 2;

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escape(value: string): string {
  const text = value.replace(/\r\n?/g, '\n');
  return (text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - CUT.length) + CUT : text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\ufffd') // Not allowed in XML
    .replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_') // Excel would read _x0041_ as the letter A
    .replace(/[&<>"]/g, (c) => ENTITIES[c]);
}

/** 0 is A, 26 is AA. */
function columnName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter;
}

/** Excel stores a time as days since 1900 and knows no time zones, so it gets the clock time of the reader. */
function serialDates(timeZone: string) {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  return (date: Date) => {
    const part = Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) / 86_400_000 + 25_569;
  };
}

function sheetXml({ columns, rows }: Sheet, serial: (date: Date) => number): string {
  const cell = (value: Cell, column: number, row: number, style = 0) => {
    if (value === undefined || value === '') return '';
    const at = `<c r="${columnName(column)}${row}"`;
    if (value instanceof Date) return `${at} s="${DATE_STYLE}"><v>${serial(value)}</v></c>`;
    if (typeof value === 'number') return `${at}><v>${value}</v></c>`;
    return `${at} s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
  };
  const line = (cells: Cell[], row: number, style?: number) =>
    `<row r="${row}">${cells.map((value, i) => cell(value, i, row, style)).join('')}</row>`;

  return [
    `${XML}<worksheet xmlns="${MAIN}">`,
    '<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="15"/>',
    `<cols>${columns.map(({ width = 14 }, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`,
    '<sheetData>',
    line(columns.map((c) => c.header), 1, HEADER_STYLE),
    ...rows.map((row, i) => line(row, i + 2)),
    '</sheetData>',
    `<autoFilter ref="A1:${columnName(columns.length - 1)}${rows.length + 1}"/>`,
    '</worksheet>',
  ].join('');
}

const STYLES = `${XML}<styleSheet xmlns="${MAIN}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE4E9F2"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Makes an Excel file. Times are shown in the given time zone. */
export function makeWorkbook(sheets: Sheet[], timeZone: string): Promise<Uint8Array> {
  const serial = serialDates(timeZone);
  const each = (make: (sheet: Sheet, number: number) => string) => sheets.map((sheet, i) => make(sheet, i + 1)).join('');
  const files: Record<string, string> = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${each((_, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}"><sheets>${each(({ name }, n) => `<sheet name="${escape(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${each((_, n) => `<Relationship Id="rId${n}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${sheets.length + 1}" Type="${RELATIONSHIPS}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
  };
  sheets.forEach((sheet, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet, serial)));

  // Compressing happens outside the main thread, so running exams do not wait for it.
  return new Promise((resolve, reject) =>
    zip(Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml)])), (err, data) =>
      err ? reject(err) : resolve(data),
    ),
  );
}
