import mongoose from 'mongoose';

const newsletterSubscriberSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.'],
  },
  source: { type: String, default: 'website', maxlength: 80 },
  status: { type: String, enum: ['subscribed', 'unsubscribed'], default: 'subscribed' },
}, { timestamps: true, collection: 'newsletter_subscribers' });

export const NewsletterSubscriber = mongoose.models.NewsletterSubscriber
  || mongoose.model('NewsletterSubscriber', newsletterSubscriberSchema);
