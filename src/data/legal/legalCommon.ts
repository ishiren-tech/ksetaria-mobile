// Copied from ksetaria-web/src/data/legal: values the three legal documents
// share, so a date or an address changes in one place.
export const LEGAL_PLACEHOLDERS = Object.freeze({
  lastUpdated: '7 September 2026',
  supportEmail: 'support@ishirenapps.com',
});

export const LEGAL_UPDATED_LABEL = 'Last updated';
export const LEGAL_BACK_LABEL = 'Back';

/** A string is a paragraph; an array of strings is a bullet list. */
export type LegalBlock = string | readonly string[];

export type LegalDocument = {
  id: string;
  label: string;
  title: string;
  lastUpdated: string;
  intro: readonly LegalBlock[];
  sections: readonly { heading: string; body: readonly LegalBlock[] }[];
};
