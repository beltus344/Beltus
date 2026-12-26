'use client';

import { useRefreshState } from './PortalRefresh';
import { useId, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { latestEmployeeBirthDate } from '@/backend/src/config/employee-birth-date.mjs';

const monthNames = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, month)));
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toInputDate(isoDate) {
  return isoDate.split('-').reverse().join('/');
}

function toIsoDate(text) {
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!parts) return '';
  const [, day, month, year] = parts;
  const value = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

export default function EmployeeBirthDateField({ savedDate = '' }) {
  const id = useId();
  const inputRef = useRef(null);
  const max = latestEmployeeBirthDate();
  const [maxYear, maxMonth] = max.split('-').map(Number);
  const savedText = toInputDate(savedDate);
  const initialDate = toIsoDate(savedText) && savedDate <= max ? savedDate : '';
  const [text, setText] = useRefreshState('birthDate', toInputDate(initialDate));
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(maxYear);
  const [month, setMonth] = useState(maxMonth);
  const value = toIsoDate(text);

  function openCalendar() {
    if (open) return;
    const [selectedYear, selectedMonth] = (value && value <= max ? value : max).split('-').map(Number);
    setYear(selectedYear);
    setMonth(selectedMonth);
    setOpen(true);
  }

  function changeDate(nextText) {
    const nextDate = toIsoDate(nextText);
    const message = nextText.trim() && !nextDate ? 'Enter a valid date in DD/MM/YYYY format.'
      : nextDate > max ? 'The employee must be at least 18 years old.' : '';
    inputRef.current.setCustomValidity(message);
    setText(nextText);
    setOpen(false);
  }

  const firstDay = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const earliestYear = Math.min(maxYear - 120, year);

  return (
    <div className="relative grid content-start gap-2"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          inputRef.current.focus();
        }
      }}
    >
      <label htmlFor={id} className="!text-[11px] !text-[#36435a]">Date of birth</label>
      <div className="relative">
        <input ref={inputRef} id={id} value={text} onChange={(event) => changeDate(event.target.value)}
          onClick={openCalendar} type="text" autoComplete="off" placeholder="DD/MM/YYYY"
          aria-describedby={`${id}-hint`} aria-controls={open ? `${id}-calendar` : undefined}
          className="crm-employee-birth-date w-full !min-h-[42px] !rounded-[10px] !border-[#dce4ef] !pl-3 !pr-11 !text-[#1f2a3d]" />
        <button type="button" aria-label="Date of birth calendar" aria-expanded={open}
          onClick={() => { if (open) setOpen(false); else openCalendar(); }}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-[10px] text-[#36435a] hover:bg-orange-50">
          <CalendarDays size={16} aria-hidden="true" />
        </button>
        {open && <div id={`${id}-calendar`} role="group" aria-label="Choose date of birth"
          className="absolute inset-x-0 top-full z-20 mt-1 max-w-[320px] rounded-xl border border-[#dce4ef] bg-white p-2 shadow-lg">
          <div className="mb-2 grid grid-cols-2 gap-2">
            <select aria-label="Birth month" value={month} onChange={(event) => setMonth(Number(event.target.value))}>
              {monthNames.map((name, index) => <option key={name} value={index + 1}
                disabled={year === maxYear && index + 1 > maxMonth}>{name}</option>)}
            </select>
            <select aria-label="Birth year" value={year} onChange={(event) => {
              const nextYear = Number(event.target.value);
              setYear(nextYear);
              if (nextYear === maxYear) setMonth((current) => Math.min(current, maxMonth));
            }}>
              {Array.from({ length: maxYear - earliestYear + 1 }, (_, index) => maxYear - index)
                .map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {weekdays.map((name) => <span key={name} className="py-1 text-[#747780]">{name}</span>)}
            {Array.from({ length: firstDay }, (_, index) => <span key={index} />)}
            {Array.from({ length: days }, (_, index) => {
              const day = index + 1;
              const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              return <button key={iso} type="button" disabled={iso > max} aria-pressed={iso === value}
                aria-label={`${day} ${monthNames[month - 1]} ${year}`}
                onClick={() => { changeDate(toInputDate(iso)); inputRef.current.focus(); }}
                className="min-h-8 rounded-md text-[#1f2a3d] enabled:hover:bg-orange-50 aria-pressed:bg-orange-100 disabled:opacity-30">
                {day}
              </button>;
            })}
          </div>
        </div>}
      </div>
      <input type="hidden" name="dob" data-initial-date={initialDate} value={value} />
      <small id={`${id}-hint`} className="text-[#36435a]">Employees must be at least 18 years old.
        {savedDate && !initialDate && ' The saved date needs correction.'}
      </small>
    </div>
  );
}
