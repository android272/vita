import { streamReferenceCsvRecords } from './reference-csv-stream.js';

const path = process.argv[2];
if (path === undefined || path.trim() === '') {
  throw new Error('Memory probe needs a CSV path.');
}

const before = process.memoryUsage().heapUsed;
let peak = before;
let rows = 0;
for await (const record of streamReferenceCsvRecords(path, {
  fileName: 'fixture.csv',
})) {
  rows += 1;
  void record;
  const used = process.memoryUsage().heapUsed;
  if (used > peak) {
    peak = used;
  }
}
if (rows < 2) {
  throw new Error('fixture produced no rows');
}
process.stdout.write(String(Math.max(0, peak - before)));
