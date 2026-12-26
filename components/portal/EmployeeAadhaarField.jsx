'use client';

import { useState } from 'react';
import { aadhaarError, aadhaarPattern } from '@/backend/src/config/employee-aadhaar.mjs';
import { apiRequest } from '@/lib/api/client';
import { maskedAadhaar } from '@/lib/employee-profile.mjs';
import styles from './AccountDirectory.module.css';

export default function EmployeeAadhaarField({ employee, canReveal }) {
  const last4 = employee?.aadhaarLast4;
  const [draft, setDraft] = useState('');
  const [revealed, setRevealed] = useState('');
  const [removing, setRemoving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function toggleNumber() {
    if (revealed) return setRevealed('');
    setLoading(true);
    setError('');
    try {
      const { aadhaarNumber } = await apiRequest(`/employees/${employee.id}/aadhaar`, { cache: 'no-store' });
      setRevealed(aadhaarNumber);
    } catch (err) {
      setError(err.message || 'Could not load the saved Aadhaar number.');
    } finally {
      setLoading(false);
    }
  }

  return <div className={styles.aadhaar}>
    <label htmlFor="employee-aadhaar">Aadhaar Card No.</label>
    <input id="employee-aadhaar" name={revealed ? undefined : 'aadhaarNumber'}
      type="text" inputMode="numeric" autoComplete="off" spellCheck={false} readOnly={loading || removing}
      value={revealed || draft} placeholder={removing ? 'Removed when saved' : last4 ? maskedAadhaar(last4) : '12-digit Aadhaar number'}
      aria-describedby="employee-aadhaar-help" onChange={(event) => {
        const value = event.target.value;
        event.target.setCustomValidity(aadhaarPattern.test(value.trim()) ? '' : aadhaarError);
        setRevealed('');
        setDraft(value);
        setError('');
      }} />
    {removing && <input type="hidden" name="removeAadhaar" value="yes" />}
    <div className={styles.aadhaarHelp}>
      <small id="employee-aadhaar-help">{removing ? 'Save to confirm removal' : last4 && !draft
        ? 'Enter 12 digits to replace' : '12 digits · Unsaved numbers clear on refresh'}</small>
      {last4 && !draft && <>
        {canReveal && !removing && <button type="button" disabled={loading} aria-controls="employee-aadhaar"
          aria-label={revealed ? 'Hide Aadhaar number' : 'Show Aadhaar number'} onClick={toggleNumber}>
          {loading ? 'Loading…' : revealed ? 'Hide' : 'Show'}
        </button>}
        <button type="button" disabled={loading} aria-label={removing ? 'Undo Aadhaar removal' : 'Remove Aadhaar number'} onClick={() => {
          setRevealed('');
          setError('');
          setRemoving(!removing);
        }}>{removing ? 'Undo' : 'Remove'}</button>
      </>}
    </div>
    {error && <small role="alert">{error}</small>}
  </div>;
}
