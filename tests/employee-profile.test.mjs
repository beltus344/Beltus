import assert from 'node:assert/strict';
import test from 'node:test';
import { employeeDate, experienceRows, experienceSummary, maskedAadhaar, maskIdentifier } from '../lib/employee-profile.mjs';

test('Aadhaar profiles only display a four-digit suffix, including leading zeroes', () => {
  assert.equal(maskedAadhaar('0012'), 'XXXX XXXX 0012');
  assert.equal(maskedAadhaar('999988880012'), 'Not provided');
  assert.equal(maskedAadhaar(undefined), 'Not provided');
});

test('profile dates display the same calendar day in every time zone', () => {
  assert.equal(employeeDate('2026-12-23'), '23 Dec 2026');
  assert.equal(employeeDate('2026-12-23T23:45:00Z'), '23 Dec 2026');
  assert.equal(employeeDate(''), 'Not provided');
});

test('overview and career distinguish a missing history from no previous experience', () => {
  assert.equal(experienceSummary(undefined), 'Not recorded');
  assert.deepEqual(experienceRows({ years: 0, employer: 'Old employer' }), [['Experience', 'No previous experience']]);
  assert.equal(experienceSummary({ years: 1 }), '1 year');
  assert.deepEqual(experienceRows({ years: 2, employer: 'Example', designation: 'Designer', startDate: '2024-12-01' }), [
    ['Experience', '2 years'], ['Previous employer', 'Example'], ['Previous job title', 'Designer'],
    ['Previous job start date', '1 Dec 2024'], ['Previous job end date', 'Not provided'],
  ]);
});

test('the profile masks account numbers and PAN even for short values', () => {
  assert.equal(maskIdentifier('0000111122223333'), '•••• 3333');
  assert.equal(maskIdentifier('AAAAA1234B', 3), '•••• 34B');
  assert.equal(maskIdentifier(' 1234 '), '••••');
  assert.equal(maskIdentifier(null), 'Not provided');
});
