export const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function validateEmail(email = '') {
  const value = String(email).trim();
  if (!value) return 'Email address is required.';
  if (!EMAIL_RE.test(value)) return 'Enter a valid email address, e.g. name@company.com.';
  return null;
}

export function validatePhone(phone = '') {
  const value = String(phone).trim();
  if (!value) return 'Phone number is required.';
  const digits = value.replace(/[^\d]/g, '');
  if (digits.length < 8) return 'Enter a valid phone number with at least 8 digits.';
  if (digits.length > 15) return 'That phone number looks too long.';
  return null;
}

export function validateContactForm(form = {}) {
  const errors = {};

  if (!form.firstName?.trim()) errors.firstName = 'Please tell us your first name.';
  else if (form.firstName.trim().length > 60) errors.firstName = 'Please keep this under 60 characters.';

  if (form.lastName && form.lastName.trim().length > 60)
    errors.lastName = 'Please keep this under 60 characters.';

  const emailError = validateEmail(form.email);
  if (emailError) errors.email = emailError;

  const phoneError = validatePhone(form.phone);
  if (phoneError) errors.phone = phoneError;

  if (!form.service?.trim()) errors.service = 'Choose the service you are interested in.';

  if (!form.message?.trim()) errors.message = 'Please describe your project briefly.';
  else if (form.message.trim().length < 20)
    errors.message = 'A little more detail helps — at least 20 characters.';
  else if (form.message.trim().length > 2000)
    errors.message = 'Please keep your message under 2000 characters.';

  if (!form.consent) errors.consent = 'Please accept the privacy policy to continue.';

  return errors;
}

export function validateNewsletter(email = '') {
  return validateEmail(email);
}
