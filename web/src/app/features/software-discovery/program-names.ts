import { CatalogueName, canMatch } from './catalogue-names';
import { SOFTWARE_MAP, SoftwareMapEntry } from './software-map';

// one line of the user's list: a program's name and its version, if the list has one
export interface ListedProgram {
  name: string;
  version: string;
}

// PowerShell's > writes UTF-16, which would come out as nonsense read as UTF-8
export function decodeText(bytes: ArrayBuffer): string {
  const start = new Uint8Array(bytes.slice(0, 2));
  const utf16 = start[0] === 0xff && start[1] === 0xfe;
  return new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(bytes);
}

// letters and digits only, in lower case, like simple() in the API's cpe.py
export function simplify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// drops what install lists add to a name: (x64), a version, a dash left at either end
export function cleanName(name: string): string {
  return name
    .replace(/\(.*?\)/g, ' ')
    .replace(/\bv?\d+(\.\d+)+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–:,]+|[\s\-–:,]+$/g, '');
}

const VERSION_WORD = /^v?\d[\w.+-]*$/i;

// one program a line: Name<TAB>version, Name, version, Name version, or just Name
export function parsePlainList(text: string): ListedProgram[] {
  const listed: ListedProgram[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    let name = line;
    let version = '';
    const separator = line.includes('\t') ? '\t' : line.includes(',') ? ',' : '';
    if (separator) {
      [name, version = ''] = line.split(separator);
    } else {
      const words = line.split(/\s+/);
      if (words.length > 1 && VERSION_WORD.test(words.at(-1)!)) {
        version = words.pop()!;
        name = words.join(' ');
      }
    }
    name = cleanName(name);
    if (name) {
      listed.push({ name, version: version.trim() });
    }
  }
  return listed;
}

// throws on text that isn't JSON
export function parsePackageJson(text: string): ListedProgram[] {
  const json = JSON.parse(text);
  const all = { ...json.dependencies, ...json.devDependencies } as Record<string, unknown>;
  // a range such as ^22.3.0 gives its first version
  return Object.entries(all).map(([name, range]) => ({
    name,
    version: String(range).match(/\d+(\.\d+)*/)?.[0] ?? '',
  }));
}

export function parseRequirements(text: string): ListedProgram[] {
  const listed: ListedProgram[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    // options such as -r other.txt
    if (!line || line.startsWith('-')) {
      continue;
    }
    const found = line.match(/^([A-Za-z0-9._-]+)(?:\[.*?\])?\s*(?:[=~<>!]=?\s*([\w.]+))?/);
    if (found) {
      listed.push({ name: found[1], version: found[2] ?? '' });
    }
  }
  return listed;
}

export function parseFile(fileName: string, text: string): ListedProgram[] {
  const name = fileName.toLowerCase();
  if (name.endsWith('package.json')) {
    return parsePackageJson(text);
  }
  if (/requirements.*\.txt$/.test(name)) {
    return parseRequirements(text);
  }
  return parsePlainList(text);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// whole words only, so the keyword word doesn't find WordPress
export function mapEntryForProgram(name: string): SoftwareMapEntry | undefined {
  const text = cleanName(name).toLowerCase();
  const has = (keyword: string) =>
    new RegExp(`(^|[^a-z0-9])${escapeRegExp(keyword)}($|[^a-z0-9])`).test(text);
  return SOFTWARE_MAP.find((entry) => entry.keywords.some(has) && !entry.notKeywords?.some(has));
}

// too general to match a name on their own
const GENERAL_WORDS = new Set([
  'core',
  'client',
  'server',
  'viewer',
  'framework',
  'kernel',
  'runtime',
  'multipleproducts',
  'microsoft',
  'apache',
  'office',
]);

// CISA names that may be the program: the user decides, so these start unticked
export function possibleMatches(name: string, names: CatalogueName[]): CatalogueName[] {
  const mine = simplify(cleanName(name));
  return names.filter((catalogueName) => {
    const theirs = simplify(catalogueName.product);
    if (!canMatch(catalogueName)) {
      return false;
    }
    if (theirs === mine) {
      return true;
    }
    if (GENERAL_WORDS.has(theirs)) {
      return false;
    }
    // a product name under 10 letters is often an ordinary word, such as Windows or
    // Desktop, so it only counts next to its vendor; under 4 letters, not even then
    const inName =
      mine.includes(theirs) &&
      theirs.length >= 4 &&
      (theirs.length >= 10 || mine.includes(simplify(catalogueName.vendor)));
    const inProduct = mine.length >= 8 && theirs.includes(mine);
    return inName || inProduct;
  });
}
