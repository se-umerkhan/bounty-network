import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Users } from 'lucide-react';
import { Bounty } from '../types/bounty';
import { getEffectiveBountyStatus } from '../services/bountyDomain';
import { formatAddress } from '../services/wallet/metamaskService';
import { formatTokenAmount, formatShortDate } from '../utils/formatters';
import { CountdownTimer } from './CountdownTimer';
import { BountyStatusBadge } from './StatusText';

interface BountyCardProps {
  bounty: Bounty;
}

export const BountyCard: React.FC<BountyCardProps> = ({ bounty }) => {
  const effectiveStatus = getEffectiveBountyStatus(bounty);

  return (
    <Link
      to={`/bounties/${bounty.id}`}
      className="group flex flex-col justify-between bg-[#141416] border border-[#29292E] hover:border-[#FF7A1A]/70 rounded-md p-5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A]"
    >
      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-xs font-medium text-[#A1A1AA] truncate">
            {bounty.category}
            {bounty.onchainBountyId !== null && (
              <span className="font-mono text-[#71717A] ml-2">#{bounty.onchainBountyId}</span>
            )}
          </span>
          <BountyStatusBadge status={effectiveStatus} />
        </div>

        <h3 className="font-display text-base font-semibold text-[#F5F5F5] group-hover:text-[#FF7A1A] transition-colors leading-snug mb-2 line-clamp-2">
          {bounty.title}
        </h3>
        <p className="text-sm text-[#A1A1AA] leading-relaxed line-clamp-2 mb-5">
          {bounty.shortDescription}
        </p>
      </div>

      <div className="pt-4 border-t border-[#29292E] space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <span className="block text-[11px] text-[#A1A1AA]">Escrowed Reward</span>
            <span className="font-mono tabular-nums text-lg font-semibold text-[#FF7A1A]">
              {formatTokenAmount(bounty.rewardAmount, bounty.tokenSymbol)}
            </span>
          </div>
          <div className="text-right">
            <span className="block text-[11px] text-[#A1A1AA]">Submission Window</span>
            <CountdownTimer deadline={bounty.deadline} compact />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] pt-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 tabular-nums text-[#F5F5F5]/90 shrink-0">
              <Users className="w-3.5 h-3.5 text-[#A1A1AA]" />
              {bounty.submissionCount}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate font-mono" title={bounty.creatorAddress}>
              {formatAddress(bounty.creatorAddress)}
            </span>
          </div>

          <span className="inline-flex items-center gap-1 text-xs text-[#A1A1AA] shrink-0 group-hover:text-[#F5F5F5] transition-colors">
            <span>{formatShortDate(bounty.createdAt)}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
};
