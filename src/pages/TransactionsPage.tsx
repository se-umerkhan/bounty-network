import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, ExternalLink, RotateCcw, Search, Send } from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEtherscanTxUrl } from '../config/network';
import { addressesEqual, formatAddress } from '../services/wallet/metamaskService';
import { TransactionStatus, TransactionType } from '../types/bounty';
import { formatDateTime, formatTokenAmount } from '../utils/formatters';
import { TransactionStatusLabel } from '../components/StatusText';

export const TransactionsPage: React.FC = () => {
  const { transactions, wallet, globalSearch, setGlobalSearch } = useBountyNetwork();
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<TransactionStatus | 'All'>('All');
  const [onlyConnectedWallet, setOnlyConnectedWallet] = useState(false);

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'All' && tx.type !== typeFilter) return false;
      if (statusFilter !== 'All' && tx.status !== statusFilter) return false;
      if (onlyConnectedWallet && wallet.address) {
        if (
          !addressesEqual(tx.senderAddress, wallet.address) &&
          !addressesEqual(tx.recipientAddress, wallet.address)
        ) {
          return false;
        }
      }
      if (q) {
        const matchTitle = tx.bountyTitle.toLowerCase().includes(q);
        const matchHash = tx.txHash.toLowerCase().includes(q);
        const matchSender = tx.senderAddress.toLowerCase().includes(q);
        const matchRecipient = tx.recipientAddress.toLowerCase().includes(q);
        if (!matchTitle && !matchHash && !matchSender && !matchRecipient) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, statusFilter, onlyConnectedWallet, wallet.address, globalSearch]);

  const getTypeBadge = (type: TransactionType) => {
    switch (type) {
      case TransactionType.BountyFunding:
        return (
          <span className="inline-flex items-center gap-1.5">
            <ArrowUpRight className="w-3.5 h-3.5 text-[#FF7A1A]" />
            Bounty Funding
          </span>
        );
      case TransactionType.Submission:
        return (
          <span className="inline-flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5 text-[#A1A1AA]" />
            Submission
          </span>
        );
      case TransactionType.RewardPayout:
        return (
          <span className="inline-flex items-center gap-1.5">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
            Reward Payout
          </span>
        );
      case TransactionType.Refund:
        return (
          <span className="inline-flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-[#F59E0B]" />
            Refund
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-[#29292E]">
        <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
          On-Chain Transactions
        </h2>
        <p className="text-sm text-[#A1A1AA] mt-1">
          Confirmed and pending Ethereum Sepolia transactions associated with the Bounty Network escrow contract.
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-[#141416] border border-[#29292E] rounded-md p-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Filter by bounty title, tx hash, sender, or recipient..."
            aria-label="Filter transactions"
            className="w-full h-9 pl-9 pr-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {wallet.address && (
            <button
              type="button"
              onClick={() => setOnlyConnectedWallet((prev) => !prev)}
              className={`h-9 px-3 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                onlyConnectedWallet
                  ? 'bg-[#FF7A1A]/15 border-[#FF7A1A] text-[#FF7A1A]'
                  : 'bg-[#0B0B0D] border-[#29292E] text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              My Wallet Only
            </button>
          )}

          <select
            aria-label="Filter by transaction type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'All')}
            className="h-9 px-3 text-xs bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
          >
            <option value="All">Type: All</option>
            <option value={TransactionType.BountyFunding}>Bounty Funding</option>
            <option value={TransactionType.Submission}>Submission</option>
            <option value={TransactionType.RewardPayout}>Reward Payout</option>
            <option value={TransactionType.Refund}>Refund</option>
          </select>

          <select
            aria-label="Filter by confirmation status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TransactionStatus | 'All')}
            className="h-9 px-3 text-xs bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
          >
            <option value="All">Status: All</option>
            <option value={TransactionStatus.Confirmed}>Confirmed</option>
            <option value={TransactionStatus.Pending}>Pending</option>
            <option value={TransactionStatus.Failed}>Failed</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md py-16 px-6 text-center">
          <h3 className="font-display text-base font-semibold text-[#F5F5F5] mb-1">
            No blockchain transactions recorded
          </h3>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
            {transactions.length === 0
              ? 'Transactions appear here after MetaMask broadcasts a real bounty funding, submission, payout, or refund transaction on Sepolia.'
              : 'Adjust your filters or search query to view recorded Sepolia transactions.'}
          </p>
        </div>
      ) : (
        <div className="bg-[#141416] border border-[#29292E] rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-[#29292E] text-[11px] font-medium text-[#A1A1AA] bg-[#0B0B0D]">
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Bounty</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Sender</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Tx Hash</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#29292E] text-xs">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#1B1B1F]/60 transition-colors">
                    <td className="py-3.5 px-4 text-[#F5F5F5] whitespace-nowrap">
                      {getTypeBadge(tx.type)}
                    </td>
                    <td className="py-3.5 px-4 max-w-[220px]">
                      {tx.bountyId ? (
                        <Link
                          to={`/bounties/${tx.bountyId}`}
                          className="font-medium text-[#F5F5F5] hover:text-[#FF7A1A] line-clamp-1"
                        >
                          {tx.bountyTitle}
                        </Link>
                      ) : (
                        <span className="text-[#F5F5F5] line-clamp-1">{tx.bountyTitle}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#FF7A1A] whitespace-nowrap">
                      {tx.amount > 0
                        ? formatTokenAmount(tx.amount, tx.tokenSymbol || 'ETH')
                        : '0.00 ETH'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">
                      {formatAddress(tx.senderAddress)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">
                      {formatAddress(tx.recipientAddress)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <a
                        href={getEtherscanTxUrl(tx.txHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[#FF7A1A] hover:underline"
                      >
                        {formatAddress(tx.txHash, 8, 6)}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <TransactionStatusLabel status={tx.status} />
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
