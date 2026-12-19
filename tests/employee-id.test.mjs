import assert from 'node:assert/strict';
import test from 'node:test';
import { compareEmployeeIds } from '../backend/src/config/employee-id.mjs';

test('employee IDs sort by number across joining dates, with gaps and older formats', () => {
  const ids = ['EMP-OLD', 'BL-100823NOV26', 'BL-1000012JAN27', 'BL-100414DEC26', 'BL-100231JAN25', 'BL-100131DEC26'];
  assert.deepEqual(ids.sort(compareEmployeeIds), [
    'BL-100131DEC26', 'BL-100231JAN25', 'BL-100414DEC26', 'BL-100823NOV26', 'BL-1000012JAN27', 'EMP-OLD',
  ]);
});
