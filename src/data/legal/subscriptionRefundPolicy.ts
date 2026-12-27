import { LEGAL_PLACEHOLDERS as p } from './legalCommon';
import type { LegalDocument } from './legalCommon';

export const SUBSCRIPTION_REFUND_POLICY: LegalDocument = Object.freeze({
  id: 'subscription-refund-policy',
  label: 'Subscription & Refund Policy',
  title: 'Subscription & Refund Policy',
  lastUpdated: p.lastUpdated,
  intro: ['This policy applies to Ksetaria Pro subscriptions.'],
  sections: [
    {
      heading: '1. Ksetaria Pro',
      body: [
        'Pro gives you access to additional features, higher limits, or premium benefits. Current plan details are shown on the Subscription page.',
      ],
    },
    {
      heading: '2. Billing',
      body: [
        'The subscription price and billing period will be shown before you purchase.',
        'Unless otherwise stated, Pro subscriptions renew automatically until cancelled.',
      ],
    },
    {
      heading: '3. Cancellation',
      body: [
        'You may cancel at any time.',
        'Cancellation stops future renewals, but your Pro benefits will normally remain active until the end of the billing period you already paid for.',
      ],
    },
    {
      heading: '4. Returning to Free',
      body: [
        'After your Pro subscription ends, your account will return to the Free plan.',
        'If your account exceeds Free-plan limits, some actions may be restricted until your usage falls within the Free limits or you resubscribe.',
      ],
    },
    {
      heading: '5. Refunds',
      body: [
        'Subscription payments are generally non-refundable once a billing period has started, unless required by law.',
        'We may review refund requests for duplicate charges, incorrect charges, technical billing errors, or charges made after a valid cancellation.',
      ],
    },
    {
      heading: '6. Failed Payments',
      body: [
        'If a payment fails, we or our payment provider may retry the payment. Your Pro subscription may end if payment cannot be completed.',
      ],
    },
    {
      heading: '7. Price Changes',
      body: [
        'Subscription prices may change. Where required, we will notify existing subscribers before a new price applies to a future renewal.',
      ],
    },
    {
      heading: '8. Account Deletion',
      body: [
        'Deleting your Ksetaria account cancels your subscription straight away, and you will not be charged again.',
        'Any time left in the period you have paid for ends with the account. To use it up first, cancel your subscription and delete your account after the period ends.',
      ],
    },
    {
      heading: '9. Contact',
      body: [
        `For billing, cancellation, refund, or subscription questions, contact ${p.supportEmail}.`,
      ],
    },
  ],
});
