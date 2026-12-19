import assert from 'node:assert/strict';
import test from 'node:test';
import { offerLetterValues, updateOfferLetterField } from '../lib/employee-offer.mjs';

const employee = {
  name: 'Example Employee', joiningDate: '2027-01-04', address: '', permanentAddress: 'Kolkata',
  department: 'Support', designation: 'Engineer', basicSalary: 45000.25,
};

test('the resend form preserves all nine saved offer fields, including overrides and zero amounts', () => {
  const offerLetter = {
    fullName: 'Custom Name', address: 'Delhi', joiningDate: '2027-01-05', issueDate: '2026-12-18',
    designation: 'Lead', department: 'Engineering', monthlySalary: 0, annualCtc: 575000.25, probationMonths: 6,
  };
  const values = offerLetterValues({ ...employee, offerLetter });
  assert.deepEqual(values, { ...offerLetter, monthlySalary: '0', annualCtc: '575000.25', probationMonths: '6' });
  assert.equal(updateOfferLetterField(values, 'address', 'New address').annualCtc, '575000.25');
  assert.equal(offerLetterValues({ ...employee, offerLetter: { annualCtc: 0 } }).annualCtc, '0');
});

test('missing offer fields fall back to profile values and CTC follows monthly changes', () => {
  const values = offerLetterValues(employee);
  assert.deepEqual(values, {
    fullName: employee.name, address: employee.permanentAddress, joiningDate: employee.joiningDate,
    designation: employee.designation, department: employee.department, issueDate: '', probationMonths: '',
    monthlySalary: '45000.25', annualCtc: '540003',
  });
  const edited = updateOfferLetterField(values, 'monthlySalary', '25000.01');
  assert.equal(edited.annualCtc, '300000.12');
  assert.equal(updateOfferLetterField(edited, 'monthlySalary', '').annualCtc, '');
});

test('employee edits update only the linked fields of the next offer', () => {
  const offerLetter = {
    fullName: 'Old name', address: 'Original address', designation: 'Previous role',
    department: 'Support', joiningDate: '2027-01-04', issueDate: '2026-12-18',
    probationMonths: 6, monthlySalary: 40000, annualCtc: 515000,
  };
  const record = { ...employee, offerLetter };
  const updates = {
    fullName: 'New name', address: 'New address', joiningDate: '2027-03-01',
    designation: 'Sales Lead', department: 'Sales', monthlySalary: 35000.11,
  };
  assert.deepEqual(offerLetterValues({ ...record, offerLetterUpdates: updates }), {
    ...updates, monthlySalary: '35000.11', annualCtc: '420001.32', issueDate: '2026-12-18', probationMonths: '6',
  });
  const partial = offerLetterValues({ ...record, offerLetterUpdates: { department: '', address: '' } });
  assert.equal(partial.department, '');
  assert.equal(partial.address, '');
  assert.equal(partial.annualCtc, '515000');
  assert.equal(partial.fullName, 'Old name');
  const zero = offerLetterValues({ ...record, offerLetterUpdates: { monthlySalary: 0 } });
  assert.equal(zero.monthlySalary, '0');
  assert.equal(zero.annualCtc, '0');
});
