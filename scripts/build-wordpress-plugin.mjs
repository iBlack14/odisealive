// Empaqueta integrations/wordpress/odisea-live en public/downloads/odisea-live-wordpress.zip
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const base = path.join(root, 'integrations/wordpress');
const target = path.join(root, 'public/downloads/odisea-live-wordpress.zip');

const files = fs
  .readdirSync(path.join(base, 'odisea-live'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.join(entry.parentPath, entry.name))
  .sort();

const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // Fecha fija: mismo contenido, mismo archivo
const body = [];
const directory = [];
let offset = 0;

for (const file of files) {
  const name = Buffer.from(path.relative(base, file).split(path.sep).join('/'));
  const raw = fs.readFileSync(file);
  const packed = zlib.deflateRawSync(raw, { level: 9 });

  const common = Buffer.alloc(26);
  common.writeUInt16LE(20, 0);
  common.writeUInt16LE(0x0800, 2); // Nombres en UTF-8
  common.writeUInt16LE(8, 4);
  common.writeUInt16LE(DOS_DATE, 8);
  common.writeUInt32LE(zlib.crc32(raw), 10);
  common.writeUInt32LE(packed.length, 14);
  common.writeUInt32LE(raw.length, 18);
  common.writeUInt16LE(name.length, 22);

  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, packed]);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE((0o100644 << 16) >>> 0, 6);
  tail.writeUInt32LE(offset, 10);
  directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x03', 'latin1'), common, tail, name]));
  body.push(local);
  offset += local.length;
}

const central = Buffer.concat(directory);
const end = Buffer.alloc(22);
end.write('PK\x05\x06', 'latin1');
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(central.length, 12);
end.writeUInt32LE(offset, 16);

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, Buffer.concat([...body, central, end]));
console.log(`${path.relative(root, target)}: ${files.length} archivos`);
