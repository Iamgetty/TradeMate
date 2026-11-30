import { readFileSync, writeFileSync } from 'node:fs';

const [basePath, replacementPath, outputPath] = process.argv.slice(2);
if (!basePath || !replacementPath || !outputPath) {
  throw new Error('Usage: merge-dpkg-status.mjs BASE_STATUS REPLACEMENT_STATUS OUTPUT_STATUS');
}

const base = readFileSync(basePath, 'utf8');
const replacement = readFileSync(replacementPath, 'utf8').trim();
if (!/^Package: libssl3$/m.test(replacement) || !/^Status: install ok installed$/m.test(replacement)) {
  throw new Error('Replacement is not an installed libssl3 package record');
}

const sections = base.split(/\n{2,}/).filter(Boolean);
const matches = sections.reduce((indexes, section, index) => {
  if (/^Package: libssl3$/m.test(section)) indexes.push(index);
  return indexes;
}, []);
if (matches.length !== 1) {
  throw new Error(`Expected exactly one base libssl3 record, found ${matches.length}`);
}

sections[matches[0]] = replacement;
const output = sections.join('\n\n') + '\n';
if (!/^Package: libssl3$/m.test(output) || !/^Version: /m.test(replacement)) {
  throw new Error('Merged dpkg status failed validation');
}
writeFileSync(outputPath, output, { mode: 0o644 });
