'use client';

import { BriefcaseBusiness, FileText, GraduationCap, IdCard, Landmark, LockKeyhole, MapPin, UserRound, WalletCards } from 'lucide-react';
import AccountProfile, { Panel } from './AccountProfile';
import { employeeDate, experienceRows, experienceSummary, familyNameLabel, maskedAadhaar, maskIdentifier } from '@/lib/employee-profile.mjs';
import styles from './AccountProfile.module.css';

const sections = [
  ['overview', 'Overview', UserRound],
  ['career', 'Career', GraduationCap],
  ['pay', 'Pay & banking', WalletCards],
];
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });
const missing = 'Not provided';

function Overview({ employee }) {
  return <>
    <Panel title="Employment details" icon={BriefcaseBusiness} tone="blue" fields={[
      ['Department', employee.department], ['Employment type', employee.employmentType],
      ['Joining date', employeeDate(employee.joiningDate)], ['Previous experience', experienceSummary(employee.experience)],
    ]} />
    <Panel title="Personal details" icon={UserRound} tone="violet" fields={[
      ['Date of birth', employeeDate(employee.dob)], ['Gender', employee.gender], ['Marital status', employee.maritalStatus],
      [familyNameLabel(employee.familyRelationship), employee.parentOrHusbandName], ['Aadhaar Card No.', maskedAadhaar(employee.aadhaarLast4)],
      ['Nationality', employee.nationality], ['Religion', employee.religion], ['Category', employee.category],
    ]} />
    <Panel title="Addresses & emergency contact" icon={MapPin} tone="teal" fields={[
      ['Current address', employee.address], ['Permanent address', employee.permanentAddress],
      ['Emergency contact', employee.emergencyName], ['Emergency phone', employee.emergencyPhone],
    ]} />
  </>;
}

function Career({ employee, slips }) {
  const status = employee.offerLetterEmail?.status;
  return <>
    <Panel title="Previous employment" icon={BriefcaseBusiness} tone="blue" fields={experienceRows(employee.experience)}>
      {slips && <div className={styles.slips}>{slips}</div>}
    </Panel>
    <Panel title="Qualifications" icon={GraduationCap} tone="violet">
      {employee.qualifications?.length ? <ul className={styles.qualifications}>
        {employee.qualifications.map((item, index) => <li key={index}>
          <strong>{item.qualification || 'Qualification ' + (index + 1)}</strong>
          <p>{[item.institution, item.passingYear].filter(Boolean).join(' · ')}</p>
          {item.documentName && <small><FileText size={14} />{item.documentName}</small>}
        </li>)}
      </ul> : <p>No qualifications recorded.</p>}
    </Panel>
    <Panel title="Offer letter" icon={FileText} tone="teal" fields={[
      ['Issue date', employeeDate(employee.offerLetter?.issueDate)],
      ['Email status', status ? status[0].toUpperCase() + status.slice(1).replaceAll('-', ' ') : missing],
    ]} />
  </>;
}

function Components({ items }) {
  if (!items?.length) return 'None';
  return <ul>{items.map(({ label, amount }, index) =>
    <li key={index}>{label} · {currency.format(amount)}</li>)}</ul>;
}

function PayAndBanking({ employee }) {
  return <>
    <Panel title="Salary & pay components" icon={WalletCards} tone="teal" fields={[
      ['Monthly basic salary', currency.format(employee.basicSalary ?? employee.salary ?? 0)],
      ['Monthly allowances', <Components key="allowances" items={employee.allowances} />],
      ['PF rate', (employee.pfRate ?? 0) + '%'], ['ESI rate', (employee.esiRate ?? 0) + '%'],
      ['Fixed monthly deductions', <Components key="deductions" items={employee.deductions} />],
    ]} />
    <Panel title="Bank details" icon={Landmark} tone="blue" fields={[
      ['Account holder', employee.bankAccountHolder], ['Bank name', employee.bankName],
      ['Account number', maskIdentifier(employee.bankAccountNumber)], ['IFSC code', employee.ifscCode],
    ]} />
    <Panel title="Statutory identifiers" icon={IdCard} tone="violet" fields={[
      ['PAN', maskIdentifier(employee.panNumber, 3)], ['PF account number', maskIdentifier(employee.pfAccountNumber)], ['UAN', maskIdentifier(employee.uan)],
    ]}>
      <p className={styles.privacy}><LockKeyhole size={14} />Account numbers and statutory identifiers are masked.</p>
    </Panel>
  </>;
}

export default function EmployeeProfilePage({ employee, slips, onOffer, ...props }) {
  return <AccountProfile {...props} kind="Employee" account={employee} identifier={employee?.employeeId}
    subtitle={employee?.designation || 'No designation'} sections={sections}
    action={onOffer && employee?.status === 'Active' &&
      <button type="button" onClick={() => onOffer(employee)}><FileText size={16} />Offer letter</button>}>
    {(section) => section === 'overview' ? <Overview employee={employee} />
      : section === 'career' ? <Career employee={employee} slips={slips} /> : <PayAndBanking employee={employee} />}
  </AccountProfile>;
}
