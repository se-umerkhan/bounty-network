import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Plus, RotateCcw, Users, Wallet } from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEffectiveBountyStatus, isBountyRefundEligible } from '../services/bountyDomain';
import { addressesEqual } from '../services/wallet/metamaskService';
import { Bounty, BountyStatus } from '../types/bounty';
import { formatDateTime, formatTokenAmount } from '../utils/formatters';
import { ConfirmModal } from '../components/ConfirmModal';
import { CountdownTimer } from '../components/CountdownTimer';
import { BountyStatusBadge } from '../components/StatusText';

type TabFilter =
  | 'All'
  | BountyStatus.Active
  | BountyStatus.UnderReview
  | BountyStatus.Completed
  | BountyStatus.Expired;

const TABS: { key: TabFilter; label: string }[] = [
  { key: 'All', label: 'All' },
  { key: BountyStatus.Active, label: 'Active' },
  { key: BountyStatus.UnderReview, label: 'Under Review' },
  { key: BountyStatus.Completed, label: 'Completed' },
  { key: BountyStatus.Expired, label: 'Expired' },
];

export const MyBountiesPage: React.FC = () => {
  const { bounties, wallet, connectWallet, refundExpiredBounty } = useBountyNetwork();
  const [activeTab, setActiveTab] = useState<TabFilter>('All');
  const [refundCandidate, setRefundCandidate] = useState<Bounty | null>(null);
  const [isRefunding, setIsRefunding] = useState(false);

  const myBounties = useMemo(() => {
    if (!wallet.address) return [];
    return bounties
      .filter((b) => addressesEqual(b.creatorAddress, wallet.address))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [bounties, wallet.address]);

  const filteredBounties = useMemo(() => {
    if (activeTab === 'All') return myBounties;
    return myBounties.filter((b) => {
      const st = getEffectiveBountyStatus(b);
      if (activeTab === BountyStatus.Expired) {
        return st === BountyStatus.Expired || st === BountyStatus.Refunded;
      }
      return st === activeTab;
    });
  }, [myBounties, activeTab]);

  const tabCounts = useMemo(() => {
    const counts: Record<TabFilter, number> = {
      All: myBounties.length,
      [BountyStatus.Active]: 0,
      [BountyStatus.UnderReview]: 0,
      [BountyStatus.Completed]: 0,
      [BountyStatus.Expired]: 0,
    };
    myBounties.forEach((b) => {
      const st = getEffectiveBountyStatus(b);
      if (st === BountyStatus.Refunded) {
        counts[BountyStatus.Expired] += 1;
      } else if (st in counts) {
        counts[st as TabFilter] += 1;
      }
    });
    return counts;
  }, [myBounties]);

  const handleConfirmRefund = async () => {
    if (!refundCandidate) return;
    setIsRefunding(true);
    try {
      await refundExpiredBounty(refundCandidate);
      setRefundCandidate(null);
    } finally {
      setIsRefunding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#29292E]">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
            My Bounties
          </h2>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Challenges created by your MetaMask wallet, submission review queues, and expired escrow refunds.
          </p>
        </div>

        <Link
          to="/create"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create Bounty
        </Link>
      </div>

      {!wallet.isConnected ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md py-16 px-6 text-center">
          <Wallet className="w-8 h-8 text-[#FF7A1A] mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-[#F5F5F5] mb-1">
            Connect MetaMask
          </h3>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-5">
            Connect your wallet to inspect bounties you created, select winners, or claim expired refunds.
          </p>
          <button
            type="button"
            onClick={() => void connectWallet()}
            className="px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
          >
            Connect MetaMask
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  activeTab === tab.key
                    ? 'bg-[#FF7A1A]/15 border-[#FF7A1A] text-[#FF7A1A]'
                    : 'bg-[#141416] border-[#29292E] text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                {tab.label} ({tabCounts[tab.key]})
              </button>
            ))}
          </div>

          {filteredBounties.length === 0 ? (
            <div className="bg-[#141416] border border-[#29292E] rounded-md py-14 px-6 text-center">
              <h3 className="font-display text-base font-semibold text-[#F5F5F5] mb-1">
                No bounties found
              </h3>
              <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-4">
                {activeTab === 'All'
                  ? 'This wallet has not funded any challenges on Sepolia yet.'
                  : `No bounties currently match the ${activeTab} state.`}
              </p>
              <Link
                to="/create"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Publish a Bounty
              </Link>
            </div>
          ) : (
            <div className="bg-[#141416] border border-[#29292E] rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead>
                    <tr className="border-b border-[#29292E] text-[11px] font-medium text-[#A1A1AA] bg-[#0B0B0D]">
                      <th className="py-3 px-4">Challenge</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Reward</th>
                      <th className="py-3 px-4">Deadline</th>
                      <th className="py-3 px-4 text-right">Entries</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#29292E] text-sm">
                    {filteredBounties.map((bounty) => {
                      const effectiveStatus = getEffectiveBountyStatus(bounty);
                      const refundable = isBountyRefundEligible(bounty);

                      return (
                        <tr key={bounty.id} className="hover:bg-[#1B1B1F]/60 transition-colors">
                          <td className="py-3.5 px-4 max-w-xs">
                            <Link
                              to={`/bounties/${bounty.id}`}
                              className="font-medium text-[#F5F5F5] hover:text-[#FF7A1A] transition-colors line-clamp-1"
                            >
                              {bounty.title}
                            </Link>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#A1A1AA] whitespace-nowrap">
                            {bounty.category}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#FF7A1A] whitespace-nowrap">
                            {formatTokenAmount(bounty.rewardAmount, bounty.tokenSymbol)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="text-xs">
                              <CountdownTimer deadline={bounty.deadline} compact showIcon={false} />
                              <div className="text-[11px] font-mono text-[#A1A1AA]">
                                {formatDateTime(bounty.deadline)}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#F5F5F5] whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 justify-end">
                              <Users className="w-3.5 h-3.5 text-[#A1A1AA]" />
                              {bounty.submissionCount}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <BountyStatusBadge status={effectiveStatus} />
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              {refundable && (
                                <button
                                  type="button"
                                  onClick={() => setRefundCandidate(bounty)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-[#F59E0B] hover:underline"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Refund
                                </button>
                              )}
                              <Link
                                to={`/bounties/${bounty.id}`}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#FF7A1A] hover:underline"
                              >
                                {bounty.submissionCount > 0 &&
                                effectiveStatus !== BountyStatus.Completed
                                  ? 'Review'
                                  : 'Inspect'}
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmModal
        isOpen={Boolean(refundCandidate)}
        isBusy={isRefunding}
        title="Refund Expired Bounty"
        message="Confirm refundExpiredBounty() in MetaMask to reclaim the escrowed funds back to your creator wallet."
        confirmLabel="Confirm Refund"
        onConfirm={() => void handleConfirmRefund()}
        onCancel={() => setRefundCandidate(null)}
      />
    </div>
  );
};
