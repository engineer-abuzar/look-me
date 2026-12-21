export type CreatorEligibilityInput = {
  userStatus: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  creatorStatus: 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';
  identityVerificationStatus: 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  payoutKycStatus: 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
};

export type CreatorEligibilityReason =
  | 'USER_NOT_ACTIVE'
  | 'CREATOR_NOT_ACTIVE'
  | 'IDENTITY_VERIFICATION_REQUIRED'
  | 'PAYOUT_KYC_REQUIRED';

export type CreatorEligibilityDecision =
  { eligible: true; reason: null } | { eligible: false; reason: CreatorEligibilityReason };

export function evaluateCreatorEligibilityForPaidFeatures(
  input: CreatorEligibilityInput,
): CreatorEligibilityDecision {
  if (input.userStatus !== 'ACTIVE') return { eligible: false, reason: 'USER_NOT_ACTIVE' };
  if (input.creatorStatus !== 'ACTIVE') return { eligible: false, reason: 'CREATOR_NOT_ACTIVE' };
  if (input.identityVerificationStatus !== 'VERIFIED') {
    return { eligible: false, reason: 'IDENTITY_VERIFICATION_REQUIRED' };
  }
  if (input.payoutKycStatus !== 'VERIFIED') {
    return { eligible: false, reason: 'PAYOUT_KYC_REQUIRED' };
  }
  return { eligible: true, reason: null };
}
