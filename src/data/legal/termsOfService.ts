import { LEGAL_PLACEHOLDERS as p } from './legalCommon';
import type { LegalDocument } from './legalCommon';

// A section's body is read in order: a string is a paragraph, an array is a
// bullet list. That keeps the documents readable here and lets one renderer
// handle all three.
export const TERMS_OF_SERVICE: LegalDocument = Object.freeze({
  id: 'terms-of-service',
  label: 'Terms of Service',
  title: 'Terms of Service',
  lastUpdated: p.lastUpdated,
  intro: ['By using Ksetaria, you agree to these Terms.'],
  sections: [
    {
      heading: '1. Using Ksetaria',
      body: [
        'Ksetaria helps you manage tasks, daily logs, reminders, notes, holidays, planning, and supported Familiar features.',
      ],
    },
    {
      heading: '2. Your Account',
      body: ['You are responsible for keeping your account and login information secure.'],
    },
    {
      heading: '3. Free & Pro Plans',
      body: [
        'Some features and limits differ between Free and Pro. Current plan benefits are shown on the Subscription page.',
      ],
    },
    {
      heading: '4. Subscriptions',
      body: [
        'Pro subscriptions may renew automatically unless cancelled. Pricing, billing period, and renewal details are shown before purchase.',
      ],
    },
    {
      heading: '5. Cancellation',
      body: [
        'You may cancel your Pro subscription at any time. Pro benefits will normally remain active until the end of your current paid billing period.',
      ],
    },
    {
      heading: '6. Familiar Assistant',
      body: [
        'The Familiar may use AI to help with supported Ksetaria features. AI responses may occasionally be inaccurate, so important information should be reviewed.',
      ],
    },
    {
      heading: '7. Reminders',
      body: [
        'We cannot guarantee that every reminder or notification will arrive at an exact time because delivery may depend on your device, network, or third-party services.',
      ],
    },
    {
      heading: '8. Your Content',
      body: [
        'You keep ownership of the tasks, notes, reminders, logs, and other content you create. We process this content only as needed to provide Ksetaria.',
      ],
    },
    {
      heading: '9. Acceptable Use',
      body: [
        'Do not misuse Ksetaria, attempt unauthorised access, interfere with the service, or use it for illegal activities.',
      ],
    },
    {
      heading: '10. Changes to Ksetaria',
      body: [
        'Features, limits, pricing, or availability may change as Ksetaria develops. Where appropriate, we will provide notice of significant changes.',
      ],
    },
    {
      heading: '11. Liability',
      body: [
        'To the extent allowed by law, Ksetaria is not responsible for indirect losses caused by service interruptions, missed notifications, or inaccurate AI responses.',
      ],
    },
    {
      heading: '12. Contact',
      body: [`Questions about these Terms can be sent to ${p.supportEmail}.`],
    },
  ],
});
