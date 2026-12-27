import { LEGAL_PLACEHOLDERS as p } from './legalCommon';
import type { LegalDocument } from './legalCommon';

export const PRIVACY_POLICY: LegalDocument = Object.freeze({
  id: 'privacy-policy',
  label: 'Privacy Policy',
  title: 'Privacy Policy',
  lastUpdated: p.lastUpdated,
  intro: ['This Privacy Policy explains how Ksetaria handles your information.'],
  sections: [
    {
      heading: '1. Information We Collect',
      body: [
        'We may collect information such as your email address, nickname, account details, subscription status, and content you create in Ksetaria.',
        'This may include:',
        [
          'tasks',
          'daily logs',
          'reminders',
          'notes',
          'custom holidays',
          'planning information',
          'messages sent to your Familiar',
        ],
        'We may also collect basic technical information such as device, browser, login, error, and security data.',
      ],
    },
    {
      heading: '2. How We Use Your Information',
      body: [
        'We use your information to provide Ksetaria features, manage your account, store and sync your content, send reminders, operate the Familiar Assistant, manage subscriptions, provide support, and improve security and reliability.',
      ],
    },
    {
      heading: '3. Familiar and AI',
      body: [
        'Your Familiar uses OpenAI, a third-party AI provider, to understand your messages, write its replies, and create its voice.',
        'When you chat with your Familiar or it speaks aloud, we send OpenAI only what is needed. This may include:',
        [
          'your messages and the recent conversation',
          'your nickname, or your name if you have no nickname',
          'the tasks, reminders, routines, notes, and holidays the request or spoken line is about',
          'the words your Familiar says aloud',
        ],
        'The Ksetaria app asks for your permission before anything is sent to OpenAI. You can withdraw it at any time in the app, under Settings, System.',
        'OpenAI handles this information under its own terms and privacy policy.',
        'The Familiar is intended to help only with supported Ksetaria features and information about the active Familiar.',
      ],
    },
    {
      heading: '4. Third-Party Services',
      body: [
        'Ksetaria may use trusted third-party services for hosting, authentication, payments, email, notifications, analytics, and AI processing. OpenAI provides our AI processing.',
        'We do not sell your personal data to advertisers.',
      ],
    },
    {
      heading: '5. Data Storage and Retention',
      body: [
        'We keep information only for as long as reasonably necessary to provide Ksetaria, maintain security, meet legal requirements, and resolve issues.',
      ],
    },
    {
      heading: '6. Security',
      body: [
        'We use reasonable technical and organisational measures to protect your information. However, no online service can guarantee complete security.',
      ],
    },
    {
      heading: '7. Your Rights',
      body: [
        'Depending on applicable law, you may request access to, correction of, or deletion of your personal information.',
        'You can delete your account in the Ksetaria app, under Settings, Account. This permanently deletes your saved information and cancels any paid subscription. Our payment provider keeps records of past payments.',
      ],
    },
    {
      heading: '8. Changes to This Policy',
      body: ['We may update this Privacy Policy when our services or legal requirements change.'],
    },
    {
      heading: '9. Contact',
      body: [`For privacy or general support questions, contact ${p.supportEmail}.`],
    },
  ],
});
