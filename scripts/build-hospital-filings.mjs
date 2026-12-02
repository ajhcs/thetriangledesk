import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const groupFields = ['type', 'name', 'scope', 'identifier', 'county_fips', 'period', 'license_holder'];
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export async function buildHospitalFilings(archive, directory, write, edition) {
  const folder = join(archive, 'hospitals');
  const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
  if (manifest.edition !== edition) throw new Error('Hospital filings edition mismatch');
  for (const source of manifest.sources.filter(item => item.status === 'available')) {
    if (!/^[a-z0-9-]+$/.test(source.id)) throw new Error('Invalid filings dataset');
    const bytes = await readFile(join(folder, source.id + '.json.gz'));
    if (createHash('sha256').update(bytes).digest('hex') !== source.sha256) throw new Error('Hospital archive checksum mismatch: ' + source.id);
    const rows = JSON.parse(gunzipSync(bytes));
    if (rows.length !== source.rows) throw new Error('Hospital filing count mismatch: ' + source.id);
    // Put facility totals first in a renewal edition. Keep each filter group contiguous.
    const grouped = new Map();
    for (const row of rows) {
      const key = JSON.stringify(groupFields.map(field => row[field] ?? null));
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(row);
    }
    const groups = [], chunks = [];
    let offset = 0, buffer = [], size = 2;
    await mkdir(join(directory, source.id), { recursive: true });
    const flush = async () => {
      if (!buffer.length) return;
      await write(source.id + '/' + chunks.length, buffer);
      chunks.push(offset - buffer.length);
      buffer = [];
      size = 2;
    };
    const keys = [...grouped.keys()].sort((a,b) => Number(b.startsWith('["Facility totals"')) - Number(a.startsWith('["Facility totals"')) || compare(a,b));
    for (const key of keys) {
      const members = grouped.get(key);
      groups.push({ ...Object.fromEntries(groupFields.map(field => [field, members[0][field] ?? null])), first: offset, count: members.length });
      for (const row of members) {
        const length = Buffer.byteLength(JSON.stringify(row)) + 1;
        if (size + length > 650_000 || buffer.length >= 250) await flush();
        size += length;
        buffer.push(row);
        offset++;
      }
    }
    await flush();
    if (source.field_definitions) {
      const labels = await readFile(join(folder, source.field_definitions));
      if (createHash('sha256').update(labels).digest('hex') !== source.definitions_sha256) throw new Error('Hospital field definition checksum mismatch');
      await write(source.id + '/fields', JSON.parse(labels));
    }
    await write(source.id + '/index', { groups, chunks });
  }
  return manifest.sources;
}
