import { describe, expect, it } from 'vitest';
import { evaluateCreatorEligibilityForPaidFeatures } from './creator-eligibility.js';

const verifiedCreator = {
  userStatus: 'ACTIVE',
  creatorStatus: 'ACTIVE',
  identityVerificationStatus: 'VERIFIED',
  payoutKycStatus: 'VERIFIED',
} as const;

describe('evaluateCreatorEligibilityForPaidFeatures', () => {
  it('allows only an active user and creator with verified identity and payout KYC', () => {
    expect(evaluateCreatorEligibilityForPaidFeatures(verifiedCreator)).toEqual({
      eligible: true,
      reason: null,
    });
  });

  it.each([
    [{ ...verifiedCreator, userStatus: 'SUSPENDED' }, 'USER_NOT_ACTIVE'],
    [{ ...verifiedCreator, creatorStatus: 'PENDING_VERIFICATION' }, 'CREATOR_NOT_ACTIVE'],
    [
      { ...verifiedCreator, identityVerificationStatus: 'PENDING' },
      'IDENTITY_VERIFICATION_REQUIRED',
    ],
    [{ ...verifiedCreator, payoutKycStatus: 'NOT_STARTED' }, 'PAYOUT_KYC_REQUIRED'],
  ] as const)('rejects ineligible state %#', (input, reason) => {
    expect(evaluateCreatorEligibilityForPaidFeatures(input)).toEqual({
      eligible: false,
      reason,
    });
  });
});
