import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Compass, ExternalLink, Wallet } from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEtherscanTxUrl } from '../config/network';
import { formatAddress } from '../services/wallet/metamaskService';
import { formatDateTime, formatTokenAmount } from '../utils/formatters';
import { SubmissionStatusLabel } from '../components/StatusText';

export const MySubmissionsPage: React.FC = () => {
  const { bounties, mySubmissions, wallet, connectWallet } = useBountyNetwork();

  const rows = useMemo(() => {
    return mySubmissions.map((sub) => ({
      submission: sub,
      bounty: bounties.find((b) => b.id === sub.bountyId),
    }));
  }, [bounties, mySubmissions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#29292E]">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
            My Submissions
          </h2>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Deliverables submitted on-chain by your connected MetaMask address.
          </p>
        </div>

        <Link
          to="/explore"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#F5F5F5] bg-[#141416] hover:bg-[#1B1B1F] border border-[#29292E] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Compass className="w-4 h-4 text-[#FF7A1A]" />
          Explore Bounties
        </Link>
      </div>

      {!wallet.isConnected ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md py-16 px-6 text-center">
          <Wallet className="w-8 h-8 text-[#FF7A1A] mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-[#F5F5F5] mb-1">
            Connect MetaMask
          </h3>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-5">
            Connect your wallet to track entries you have submitted on Sepolia.
          </p>
          <button
            type="button"
            onClick={() => void connectWallet()}
            className="px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
          >
            Connect MetaMask
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md py-16 px-6 text-center">
          <h3 className="font-display text-base font-semibold text-[#F5F5F5] mb-1">
            No submissions yet
          </h3>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-5">
            Find an active Web3 bounty and submit your deliverable on-chain to compete for rewards.
          </p>
          <Link
            to="/explore"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
          >
            Explore Active Bounties
          </Link>
        </div>
      ) : (
        <div className="bg-[#141416] border border-[#29292E] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#29292E] text-[11px] font-medium text-[#A1A1AA] bg-[#0B0B0D]">
                  <th className="py-3 px-4">Challenge &amp; Entry</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Reward</th>
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Links</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29292E] text-sm">
                {rows.map(({ submission, bounty }) => (
                  <tr key={submission.id} className="hover:bg-[#1B1B1F]/60 transition-colors">
                    <td className="py-3.5 px-4 max-w-xs">
                      <Link
                        to={`/bounties/${submission.bountyId}`}
                        className="font-medium text-[#F5F5F5] hover:text-[#FF7A1A] transition-colors line-clamp-1"
                      >
                        {bounty?.title ?? `Bounty #${submission.onchainBountyId}`}
                      </Link>
                      <div className="text-xs text-[#A1A1AA] truncate mt-0.5">
                        {submission.title}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#A1A1AA] whitespace-nowrap">
                      {bounty?.category ?? '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#FF7A1A] whitespace-nowrap">
                      {bounty ? formatTokenAmount(bounty.rewardAmount, bounty.tokenSymbol) : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#A1A1AA] whitespace-nowrap">
                      {bounty ? formatAddress(bounty.creatorAddress) : '—'}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#A1A1AA] whitespace-nowrap">
                      {formatDateTime(submission.submittedAt)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <SubmissionStatusLabel status={submission.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3 text-xs">
                        <a
                          href={getEtherscanTxUrl(submission.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[#A1A1AA] hover:text-[#F5F5F5]"
                        >
                          Tx
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <Link
                          to={`/bounties/${submission.bountyId}`}
                          className="inline-flex items-center gap-1 font-medium text-[#FF7A1A] hover:underline"
                        >
                          Bounty
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
