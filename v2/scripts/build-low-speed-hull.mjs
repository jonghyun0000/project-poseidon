import {readFile,writeFile} from 'node:fs/promises';
const bytes=await readFile(new URL('../public/data/low-speed-hull.json',import.meta.url));
await writeFile(new URL('../src/core/low-speed-hull-data.json',import.meta.url),bytes);
