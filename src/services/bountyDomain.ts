import { Bounty, BountyStatus, Submission } from '../types/bounty';
import { addressesEqual } from './wallet/metamaskService';

export const MAX_BOUNTY_DURATION_HOURS = 48;

export function getEffectiveBountyStatus(bounty: Bounty, nowMs = Date.now()): BountyStatus {
  if (bounty.status === BountyStatus.Completed) {
    return BountyStatus.Completed;
  }
  if (bounty.status === BountyStatus.Refunded) {
    return BountyStatus.Refunded;
  }
  const deadlineMs = new Date(bounty.deadline).getTime();
  if (deadlineMs <= nowMs) {
    if (bounty.submissionCount > 0 && !bounty.winnerAddress) {
      return BountyStatus.UnderReview;
    }
    return BountyStatus.Expired;
  }
  return BountyStatus.Active;
}

export function isBountyRefundEligible(bounty: Bounty, nowMs = Date.now()): boolean {
  if (bounty.status === BountyStatus.Completed || bounty.status === BountyStatus.Refunded) {
    return false;
  }
  const deadlineMs = new Date(bounty.deadline).getTime();
  const reviewDeadlineMs = new Date(bounty.reviewDeadline).getTime();

  if (bounty.submissionCount === 0) {
    return nowMs > deadlineMs;
  }
  return nowMs > reviewDeadlineMs;
}

export interface SubmissionEligibility {
  canSubmit: boolean;
  reason: string | null;
}

export function checkSubmissionEligibility(params: {
  bounty: Bounty;
  walletAddress: string | null;
  isSepolia: boolean;
  hasSignedSession: boolean;
  existingSubmissions: Submission[];
}): SubmissionEligibility {
  const { bounty, walletAddress, isSepolia, hasSignedSession, existingSubmissions } = params;

  if (!walletAddress) {
    return {
      canSubmit: false,
      reason: 'Connect MetaMask on Sepolia Testnet to compete on this challenge.',
    };
  }
  if (!isSepolia) {
    return {
      canSubmit: false,
      reason: 'Switch your MetaMask network to Ethereum Sepolia before submitting.',
    };
  }
  if (!hasSignedSession) {
    return {
      canSubmit: false,
      reason: 'Verify wallet ownership via MetaMask signature before submitting.',
    };
  }
  if (addressesEqual(bounty.creatorAddress, walletAddress)) {
    return {
      canSubmit: false,
      reason:
        'Challenge creators cannot submit work to their own bounty. Switch to another MetaMask account to submit as a contributor.',
    };
  }

  const effectiveStatus = getEffectiveBountyStatus(bounty);
  if (effectiveStatus === BountyStatus.Completed) {
    return {
      canSubmit: false,
      reason: 'This challenge has a selected winner and is closed.',
    };
  }
  if (effectiveStatus === BountyStatus.Refunded) {
    return {
      canSubmit: false,
      reason: 'This challenge has been refunded and closed.',
    };
  }
  if (
    effectiveStatus === BountyStatus.Expired ||
    effectiveStatus === BountyStatus.UnderReview ||
    new Date(bounty.deadline).getTime() <= Date.now()
  ) {
    return {
      canSubmit: false,
      reason: 'The submission deadline has passed.',
    };
  }

  const alreadySubmitted = existingSubmissions.some(
    (s) =>
      s.bountyId === bounty.id &&
      addressesEqual(s.contributorAddress, walletAddress)
  );
  if (alreadySubmitted) {
    return {
      canSubmit: false,
      reason: 'This wallet has already recorded an on-chain submission for this bounty.',
    };
  }

  return { canSubmit: true, reason: null };
}
