import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Download,
  ExternalLink,
  Plus,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEtherscanTxUrl } from '../config/network';
import { getEffectiveBountyStatus } from '../services/bountyDomain';
import { addressesEqual, formatAddress } from '../services/wallet/metamaskService';
import { BountyStatus } from '../types/bounty';
import { formatEth, formatRelativeTime, formatTokenAmount } from '../utils/formatters';
import { BountyCard } from '../components/BountyCard';
import { TransactionStatusLabel } from '../components/StatusText';

export const OverviewPage: React.FC = () => {
  const {
    bounties,
    mySubmissions,
    transactions,
    onChainSummary,
    isLoading,
    wallet,
    connectWallet,
    switchToSepolia,
    authenticateWallet,
  } = useBountyNetwork();

  const metrics = useMemo(() => {
    const activeBounties = bounties.filter(
      (b) => getEffectiveBountyStatus(b) === BountyStatus.Active
    );
    const completedBounties = bounties.filter(
      (b) => getEffectiveBountyStatus(b) === BountyStatus.Completed
    );

    const activeEthBounties = activeBounties.filter(
      (b) => (b.tokenSymbol || 'ETH').toUpperCase() === 'ETH'
    );

    // Prefer direct on-chain contract ETH balance when contract is configured & readable
    const totalEscrowed =
      onChainSummary !== null
        ? onChainSummary.totalEscrowedEth
        : activeEthBounties.reduce((sum, b) => sum + b.rewardAmount, 0);

    const myCreatedCount = wallet.address
      ? bounties.filter((b) => addressesEqual(b.creatorAddress, wallet.address)).length
      : 0;

    return {
      activeCount: activeBounties.length,
      totalEscrowed,
      completedCount: completedBounties.length,
      myCreatedCount,
      mySubmissionsCount: mySubmissions.length,
    };
  }, [bounties, mySubmissions, onChainSummary, wallet.address]);

  const featuredBounties = useMemo(() => {
    return bounties
      .filter((b) => getEffectiveBountyStatus(b) === BountyStatus.Active)
      .slice(0, 3);
  }, [bounties]);

  const recentTransactions = useMemo(() => transactions.slice(0, 5), [transactions]);

  const walletBounties = useMemo(() => {
    if (!wallet.address) return [];
    return bounties
      .filter((b) => addressesEqual(b.creatorAddress, wallet.address))
      .slice(0, 4);
  }, [bounties, wallet.address]);

  return (
    <div className="space-y-8">
      {/* Editorial Hero Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#29292E]">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-mono text-[#FF7A1A]">
            ETHEREUM BOUNTY NETWORK
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F5] tracking-tight text-balance">
            {wallet.isConnected && wallet.address && wallet.authToken
              ? `Workspace · ${formatAddress(wallet.address)}`
              : 'Need a Web3 Task Done? Put a Bounty on It.'}
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Accelerate your Web3 development on Ethereum. Post a funded bounty in minutes, or complete open builds to earn instant ETH payouts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!wallet.isMetaMaskInstalled ? (
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Install MetaMask
            </a>
          ) : !wallet.isConnected ? (
            <button
              type="button"
              onClick={() => void connectWallet()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap"
            >
              <Wallet className="w-4 h-4" />
              Connect MetaMask
            </button>
          ) : !wallet.isSepolia ? (
            <button
              type="button"
              onClick={() => void switchToSepolia()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#F59E0B] hover:bg-[#FBBF24] rounded transition-colors whitespace-nowrap"
            >
              Switch to Sepolia
            </button>
          ) : !wallet.authToken ? (
            <button
              type="button"
              onClick={() => void authenticateWallet()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-[#FF7A1A]" />
              Verify Wallet Ownership
            </button>
          ) : null}

          <Link
            to="/create"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create Bounty
          </Link>
        </div>
      </section>

      {/* Unified Protocol Ledger Strip (Distinct from repetitive metric card clones) */}
      <section aria-label="Protocol summary">
        <div className="bg-[#141416] border border-[#29292E] rounded-md grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-[#29292E]">
          <div className="p-4 sm:p-5">
            <div className="text-xs text-[#A1A1AA] mb-1.5">Active Funded Bounties</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#F5F5F5]">
              {isLoading ? '—' : metrics.activeCount}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs text-[#A1A1AA] mb-1.5">Total Escrowed (Contract)</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#FF7A1A]">
              {isLoading ? '—' : formatEth(metrics.totalEscrowed)}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs text-[#A1A1AA] mb-1.5">Completed Bounties</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#F5F5F5]">
              {isLoading ? '—' : metrics.completedCount}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs text-[#A1A1AA] mb-1.5">My Created Bounties</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#F5F5F5]">
              {wallet.isConnected ? metrics.myCreatedCount : '—'}
            </div>
          </div>

          <div className="p-4 sm:p-5 col-span-2 lg:col-span-1">
            <div className="text-xs text-[#A1A1AA] mb-1.5">My Submissions</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-[#F5F5F5]">
              {wallet.isConnected ? metrics.mySubmissionsCount : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Featured Funded Bounties */}
      <section>
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
              Featured Funded Bounties
            </h3>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Live challenges funded in the Sepolia escrow contract
            </p>
          </div>
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF7A1A] hover:underline whitespace-nowrap"
          >
            Explore all
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {featuredBounties.length === 0 ? (
          <div className="bg-[#141416] border border-[#29292E] rounded-md py-12 px-6 text-center">
            <h4 className="font-display text-base font-semibold text-[#F5F5F5] mb-1">
              No funded bounties on-chain yet
            </h4>
            <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-5">
              Once the contract is deployed and configured, newly funded Sepolia challenges will appear here automatically.
            </p>
            <Link
              to="/create"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Publish First Bounty
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {featuredBounties.map((bounty) => (
              <BountyCard key={bounty.id} bounty={bounty} />
            ))}
          </div>
        )}
      </section>

      {/* Two-Column Distinction: Marketplace Activity vs Connected Wallet Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Marketplace On-Chain Activity */}
        <div className="lg:col-span-7 bg-[#141416] border border-[#29292E] rounded-md p-5">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#29292E] mb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                Recent On-Chain Activity
              </h3>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Verified Sepolia funding, submission, payout, and refund transactions
              </p>
            </div>
            <Link
              to="/transactions"
              className="text-xs font-medium text-[#FF7A1A] hover:underline whitespace-nowrap"
            >
              All transactions
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#A1A1AA]">
              No Sepolia transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <div className="divide-y divide-[#29292E] min-w-[480px]">
                {recentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[#F5F5F5] truncate">
                        {tx.bountyTitle}
                      </div>
                      <div className="flex items-center gap-2 text-[#A1A1AA] mt-0.5 font-mono whitespace-nowrap">
                        <span>{tx.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatAddress(tx.senderAddress)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(tx.createdAt)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 whitespace-nowrap">
                      <span className="font-mono tabular-nums text-[#F5F5F5] font-medium">
                        {tx.amount > 0
                          ? formatTokenAmount(tx.amount, tx.tokenSymbol || 'ETH')
                          : '0.00 ETH'}
                      </span>
                      <TransactionStatusLabel status={tx.status} />
                      <a
                        href={getEtherscanTxUrl(tx.txHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#A1A1AA] hover:text-[#FF7A1A]"
                        aria-label="View transaction on Sepolia Etherscan"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Connected Wallet Workspace + Category Index */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#141416] border border-[#29292E] rounded-md p-5">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#29292E] mb-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                  Your Wallet Activity
                </h3>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {wallet.address
                    ? `Active address ${formatAddress(wallet.address)}`
                    : 'Connect MetaMask to view your created bounties'}
                </p>
              </div>
              {wallet.address && (
                <Link
                  to="/my-bounties"
                  className="text-xs font-medium text-[#FF7A1A] hover:underline whitespace-nowrap"
                >
                  Manage
                </Link>
              )}
            </div>

            {!wallet.isConnected ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-xs text-[#A1A1AA]">
                  Wallet disconnected. Connect MetaMask to inspect your challenges and submissions.
                </p>
                {wallet.isMetaMaskInstalled ? (
                  <button
                    type="button"
                    onClick={() => void connectWallet()}
                    className="px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
                  >
                    Connect Wallet
                  </button>
                ) : (
                  <a
                    href="https://metamask.io/download/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
                  >
                    Install MetaMask
                  </a>
                )}
              </div>
            ) : walletBounties.length === 0 && mySubmissions.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#A1A1AA]">
                No bounties created or submissions sent from this wallet yet.
              </div>
            ) : (
              <div className="divide-y divide-[#29292E]">
                {walletBounties.map((b) => (
                  <Link
                    key={b.id}
                    to={`/bounties/${b.id}`}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs hover:text-[#FF7A1A] transition-colors"
                  >
                    <span className="font-medium text-[#F5F5F5] truncate">{b.title}</span>
                    <span className="font-mono tabular-nums text-[#FF7A1A] shrink-0">
                      {formatTokenAmount(b.rewardAmount, b.tokenSymbol)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#141416] border border-[#29292E] rounded-md p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#FF7A1A] shrink-0" />
                <h3 className="font-display text-sm font-semibold text-[#F5F5F5]">
                  Setup Guide
                </h3>
              </div>
              <Link
                to="/setup"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#FF7A1A] hover:underline whitespace-nowrap"
              >
                View Full Guide
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <ul className="space-y-2 text-xs text-[#A1A1AA]">
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#FF7A1A] shrink-0">01.</span>
                <span>Install MetaMask and create or import your Ethereum wallet.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#FF7A1A] shrink-0">02.</span>
                <span>Fund your wallet with Sepolia ETH for bounty deposits &amp; gas.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#FF7A1A] shrink-0">03.</span>
                <span>Click Connect Wallet in the top bar and verify ownership.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#FF7A1A] shrink-0">04.</span>
                <span>Post a funded bounty or submit deliverables on open builds.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#FF7A1A] shrink-0">05.</span>
                <span>Review work and release escrowed ETH on-chain to the winner.</span>
              </li>
            </ul>

            <Link
              to="/setup"
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors"
            >
              Open Full Setup Guide
              <ArrowRight className="w-3.5 h-3.5 text-[#FF7A1A]" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
