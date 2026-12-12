import { PRIVACY_POLICY } from './privacyPolicy';
import { SUBSCRIPTION_REFUND_POLICY } from './subscriptionRefundPolicy';
import { TERMS_OF_SERVICE } from './termsOfService';

// Order matters: this is how they are listed under About.
export const LEGAL_DOCUMENTS = [TERMS_OF_SERVICE, PRIVACY_POLICY, SUBSCRIPTION_REFUND_POLICY];

export * from './legalCommon';
