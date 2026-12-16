'use client';

import { useEffect } from 'react';

const calendarTypes = new Set(['date', 'datetime-local', 'month', 'week']);

function isCalendarInput(field) {
  return field instanceof HTMLInputElement && calendarTypes.has(field.type) && !field.readOnly;
}

function openNativePicker(field) {
  if (field.matches(':disabled') || typeof field.showPicker !== 'function') return;

  try {
    field.showPicker();
  } catch {
    // Leave the native controls available when the browser blocks opening.
  }
}

export default function DateFieldPicker() {
  useEffect(() => {
    let tabbing = false;

    const openCalendar = (event) => {
      if (!event.defaultPrevented && isCalendarInput(event.target)) openNativePicker(event.target);
    };

    const trackTab = (event) => {
      tabbing = event.key === 'Tab' && !event.defaultPrevented &&
        !event.altKey && !event.ctrlKey && !event.metaKey;
    };

    const openOnTab = (event) => {
      if (!tabbing) return;
      tabbing = false;
      const field = event.target;
      if (!(field instanceof Element) || !field.closest('[data-open-picker-on-tab]')) return;
      if (isCalendarInput(field) || (field instanceof HTMLSelectElement && !field.multiple && field.size <= 1)) {
        openNativePicker(field);
      }
    };

    const clearTab = () => { tabbing = false; };
    document.addEventListener('click', openCalendar);
    document.addEventListener('keydown', trackTab);
    document.addEventListener('focusin', openOnTab);
    document.addEventListener('keyup', clearTab);
    document.addEventListener('pointerdown', clearTab);
    return () => {
      document.removeEventListener('click', openCalendar);
      document.removeEventListener('keydown', trackTab);
      document.removeEventListener('focusin', openOnTab);
      document.removeEventListener('keyup', clearTab);
      document.removeEventListener('pointerdown', clearTab);
    };
  }, []);

  return null;
}
