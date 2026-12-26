import { hasFile, readFileBytes } from './private-file.service.js';
import { EmployeeDetails } from '../models/employee-details.model.js';
import { User } from '../models/user.model.js';
import { unconfirmedEmployeeEmail } from '../config/employee-email.mjs';
import { offerLetterFilename } from './offer-letter.service.js';

export const offerLetterTimeoutCutoff = () => new Date(Date.now() - 5 * 60_000);
export const unconfirmedDelivery = 'The email result is unknown. Check with the recipient before resending.';

async function claimOfferLetter(userId, attempt) {
  // A delayed worker and an admin retry can both reach this point. Only one can send this version.
  const profile = await EmployeeDetails.findOneAndUpdate({
    userId, 'offerLetterEmail.attempt': attempt, 'offerLetterEmail.status': 'pending',
  }, {
    $set: { 'offerLetterEmail.status': 'sending', 'offerLetterEmail.startedAt': new Date() },
  }, { returnDocument: 'after' }).select('offerLetter offerLetterEmail +offerLetterPdf +offerLetterPdfFile');
  if (!profile) return null;
  const user = await User.findOne({ _id: userId, isActive: true, deletedAt: null }).select('employeeId email employeeEmailTypoConfirmed').lean();
  return { user, profile };
}

function finishOfferLetter(userId, status, attempt) {
  return EmployeeDetails.updateOne({
    userId, 'offerLetterEmail.attempt': attempt, 'offerLetterEmail.status': 'sending',
  }, {
    $set: Object.fromEntries(Object.entries(status).map(([key, value]) => [`offerLetterEmail.${key}`, value])),
  });
}

function failureReason(error) {
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return unconfirmedDelivery;
  if (error.message === 'Email worker requires Brevo configuration.') return 'Configure Brevo on the email worker and resend the PDF.';
  const rejection = /^Brevo rejected the email \(HTTP \d{3}\)\.$/.test(error.message);
  return rejection ? `${error.message} Check the sender settings and recipient address before retrying.`
    : 'Offer letter email delivery failed. Use Resend PDF to try again.';
}

export async function deliverOfferLetter({ userId, attempt }, sendEmail, {
  finalAttempt = true, findEmployee = claimOfferLetter, updateOfferLetterStatus = finishOfferLetter,
} = {}) {
  if (!attempt) return { delivered: false };
  const record = await findEmployee(userId, attempt);
  if (!record || record.profile?.offerLetterEmail?.attempt !== attempt || record.profile.offerLetterEmail.status === 'sent') {
    return { delivered: false };
  }
  const { user, profile } = record;
  const finish = (status) => updateOfferLetterStatus(userId, status, attempt);
  if (unconfirmedEmployeeEmail(user)) {
    await finish({ status: 'failed', lastError: 'Check the work email in Edit employee before resending.' });
    return { delivered: false };
  }
  if (!user?.email || !profile.offerLetter || !hasFile(profile, 'offerLetterPdf')) {
    await finish({
      status: 'failed', lastError: !user?.email ? 'The employee account is unavailable for delivery.'
        : 'The saved offer letter is incomplete. Use Generate and send to create a new PDF.',
    });
    return { delivered: false };
  }
  const { fullName } = profile.offerLetter;
  try {
    await sendEmail({
      to: user.email,
      subject: `Official Offer Letter – ${fullName}`,
      text: `Dear ${fullName},\n\nPlease find your offer of employment from BELTUS INDIA PRIVATE LIMITED attached. You can also view and download the letter from your Employee Portal.\n\nPlease review and sign the letter to confirm your acceptance. We look forward to welcoming you.\n\nBest regards,\nHuman Resources\nBELTUS INDIA PRIVATE LIMITED`,
      attachments: [{ filename: offerLetterFilename(user.employeeId), content: await readFileBytes(profile, 'offerLetterPdf'), contentType: 'application/pdf' }],
    });
  } catch (error) {
    const reason = failureReason(error);
    const retry = !finalAttempt && reason !== unconfirmedDelivery;
    await finish({ status: retry ? 'pending' : 'failed', lastError: retry ? '' : reason });
    throw new Error('Offer letter email delivery failed.');
  }
  await finish({ status: 'sent', sentAt: new Date(), lastError: '' });
  return { delivered: true };
}
