import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  Bounty,
  BountyCategory,
  BountyStatus,
  PlatformConfigStatus,
  Submission,
  TransactionRecord,
  TransactionType,
  WalletState,
} from '../types/bounty';
import { ENV_CONFIG, hasValidContractAddress } from '../config/network';
import { useMetaMaskWallet } from '../hooks/useMetaMaskWallet';
import {
  escrowContractService,
  OnChainSummary,
} from '../services/contracts/escrowContractService';
import { formatWalletError } from '../services/wallet/metamaskService';
import { apiService } from '../services/apiService';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'error';
}

interface BountyNetworkContextValue {
  bounties: Bounty[];
  mySubmissions: Submission[];
  transactions: TransactionRecord[];
  onChainSummary: OnChainSummary | null;
  configStatus: PlatformConfigStatus | null;
  dataLoadError: string | null;
  isLoading: boolean;
  wallet: WalletState;
  toasts: ToastMessage[];
  globalSearch: string;
  setGlobalSearch: (value: string) => void;
  connectWallet: () => Promise<void>;
  switchWalletAccount: () => Promise<void>;
  switchToSepolia: () => Promise<void>;
  authenticateWallet: () => Promise<string | null>;
  disconnectWallet: () => void;
  refreshAll: () => Promise<void>;
  createAndFundBounty: (input: {
    title: string;
    category: BountyCategory;
    shortDescription: string;
    description: string;
    deliverables: string[];
    acceptanceCriteria: string[];
    rewardAmount: string;
    tokenAddress?: string;
    tokenSymbol?: string;
    tokenDecimals?: number;
    durationHours: number;
    onStep?: (step: 'approving' | 'funding') => void;
    onTxHash?: (txHash: string) => void;
  }) => Promise<{ bounty: Bounty; txHash: string }>;
  submitWork: (input: {
    bounty: Bounty;
    title: string;
    explanation: string;
    evidenceUrl: string;
    githubUrl?: string;
    additionalLinks?: string[];
  }) => Promise<{ submission: Submission; txHash: string }>;
  selectWinner: (params: {
    bounty: Bounty;
    submission: Submission;
  }) => Promise<{ txHash: string }>;
  refundExpiredBounty: (bounty: Bounty) => Promise<{ txHash: string }>;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const BountyNetworkContext = createContext<BountyNetworkContextValue | undefined>(undefined);

export const BountyNetworkProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [bounties, setBounties] = useState<Bounty[]>([]);
  const [mySubmissions, setMySubmissions] = useState<Submission[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [onChainSummary, setOnChainSummary] = useState<OnChainSummary | null>(null);
  const [configStatus, setConfigStatus] = useState<PlatformConfigStatus | null>(null);
  const [dataLoadError, setDataLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [globalSearch, setGlobalSearch] = useState<string>('');

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast]
  );

  const {
    wallet,
    connectWallet,
    switchWalletAccount,
    switchToSepolia,
    authenticateWallet,
    disconnectWallet,
    refreshBalance,
  } = useMetaMaskWallet(pushToast);

  const refreshAll = useCallback(async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    let errorMessage = 'The backend is temporarily unavailable.';
    try {
      const status = await apiService.getConfigStatus();
      setConfigStatus(status);
      errorMessage = 'The database is temporarily unavailable.';
      if (!status.databaseReady) {
        setDataLoadError(errorMessage);
        return;
      }

      errorMessage = 'Bounty and transaction data could not be loaded.';
      const contractAddress = status.contractAddress || ENV_CONFIG.contractAddress || null;
      const [bountyResp, txList, chainSummary, subsList] = await Promise.all([
        apiService.fetchBounties(),
        apiService.fetchTransactions(),
        escrowContractService.readContractSummary(contractAddress),
        wallet.address ? apiService.fetchMySubmissions(wallet.address) : Promise.resolve([]),
      ]);

      const bountySymbolMap = new Map<string, string>();
      const onchainSymbolMap = new Map<number, string>();
      for (const b of bountyResp.bounties) {
        bountySymbolMap.set(b.id, b.tokenSymbol || 'ETH');
        if (b.onchainBountyId !== null) {
          onchainSymbolMap.set(b.onchainBountyId, b.tokenSymbol || 'ETH');
        }
      }

      const enrichedTxs = txList.map((tx) => ({
        ...tx,
        tokenSymbol:
          tx.tokenSymbol ||
          (tx.bountyId ? bountySymbolMap.get(tx.bountyId) : undefined) ||
          (tx.onchainBountyId !== null ? onchainSymbolMap.get(tx.onchainBountyId) : undefined) ||
          'ETH',
      }));

      setBounties(bountyResp.bounties);
      setTransactions(enrichedTxs);
      setOnChainSummary(chainSummary);
      setMySubmissions(subsList);
      setDataLoadError(null);
    } catch {
      setDataLoadError(errorMessage);
    } finally {
      if (showLoading) setIsLoading(false);
    }
  }, [wallet.address]);

  useEffect(() => {
    void refreshAll();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshAll(false);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [refreshAll]);

  const getActiveContractAddress = useCallback((): `0x${string}` => {
    const addr = configStatus?.contractAddress || ENV_CONFIG.contractAddress;
    if (!hasValidContractAddress(addr)) {
      throw new Error(
        'Escrow smart contract address is not configured. Deploy the escrow contract and set VITE_BOUNTY_CONTRACT_ADDRESS.'
      );
    }
    return addr;
  }, [configStatus]);

  const ensureVerifiedSession = useCallback(async (): Promise<string> => {
    if (!wallet.isConnected || !wallet.address) {
      throw new Error('Connect MetaMask first.');
    }
    if (!wallet.isSepolia) {
      throw new Error('Switch MetaMask to Ethereum Sepolia before submitting transactions.');
    }
    if (wallet.authToken) {
      const status = await apiService.getConfigStatus();
      if (!status.databaseReady) throw new Error('The database is unavailable. Try again before submitting a transaction.');
      return wallet.authToken;
    }

    const token = await authenticateWallet();
    if (!token) {
      throw new Error('Wallet ownership signature is required.');
    }
    return token;
  }, [wallet, authenticateWallet]);

  const createAndFundBounty = useCallback(
    async (input: {
      title: string;
      category: BountyCategory;
      shortDescription: string;
      description: string;
      deliverables: string[];
      acceptanceCriteria: string[];
      rewardAmount: string;
      tokenAddress?: string;
      tokenSymbol?: string;
      tokenDecimals?: number;
      durationHours: number;
      onStep?: (step: 'approving' | 'funding') => void;
      onTxHash?: (txHash: string) => void;
    }) => {
      const contractAddress = getActiveContractAddress();
      const tokenSymbol = (input.tokenSymbol || 'ETH').trim();
      const tokenDecimals = input.tokenDecimals ?? 18;
      const tokenAddress =
        input.tokenAddress || '0x0000000000000000000000000000000000000000';
      const rewardNumeric = Number(input.rewardAmount);
      if (!Number.isFinite(rewardNumeric) || rewardNumeric <= 0) {
        throw new Error(`Bounty reward must be greater than 0 ${tokenSymbol}.`);
      }

      const token = await ensureVerifiedSession();
      const account = wallet.address!;

      const metadataRef = `bn-${crypto.randomUUID()}`;
      const contentHash = escrowContractService.computeContentHash({
        title: input.title,
        category: input.category,
        description: input.description,
        deliverables: input.deliverables,
        acceptanceCriteria: input.acceptanceCriteria,
      });

      let onChainResult: Awaited<ReturnType<typeof escrowContractService.createAndFundBounty>>;
      try {
        onChainResult = await escrowContractService.createAndFundBounty({
          contractAddress,
          account,
          durationHours: input.durationHours,
          tokenAddress,
          tokenDecimals,
          tokenSymbol,
          rewardAmount: input.rewardAmount,
          metadataRef,
          contentHash,
          onStep: input.onStep,
          onApprovalHash: (approveHash) => {
            pushToast({
              title: `Approving ${tokenSymbol} spend`,
              description: `Awaiting ERC-20 approval confirmation (${approveHash.slice(0, 10)}...)`,
              variant: 'info',
            });
          },
          onHash: (hash) => {
            input.onTxHash?.(hash);
            pushToast({
              title: 'Transaction broadcast to Sepolia',
              description: `Awaiting confirmation for ${hash.slice(0, 10)}...`,
              variant: 'info',
            });
            void apiService
              .trackPendingTransaction(token, {
                bountyTitle: input.title,
                txType: TransactionType.BountyFunding,
                amountEth: rewardNumeric,
                recipientAddress: contractAddress,
                txHash: hash,
              })
              .catch(() => undefined);
          },
        });
      } catch (err) {
        throw new Error(formatWalletError(err));
      }

      let createdBounty: Bounty;
      try {
        createdBounty = await apiService.createBountyMetadata(token, {
          title: input.title,
          shortDescription: input.shortDescription,
          description: input.description,
          category: input.category,
          deliverables: input.deliverables,
          acceptanceCriteria: input.acceptanceCriteria,
          durationHours: input.durationHours,
          creationTxHash: onChainResult.txHash,
          contentHash,
        });
      } catch {
        // Transaction is already confirmed on Sepolia; never lose confirmed tx state
        createdBounty = {
          id: metadataRef,
          onchainBountyId: onChainResult.onchainBountyId,
          title: input.title,
          shortDescription: input.shortDescription,
          description: input.description,
          category: input.category,
          creatorAddress: account.toLowerCase(),
          rewardWei: onChainResult.rewardWei,
          rewardAmount: rewardNumeric,
          tokenAddress: onChainResult.tokenAddress,
          tokenSymbol,
          tokenDecimals,
          durationHours: input.durationHours,
          createdAt: new Date().toISOString(),
          deadline: onChainResult.deadlineIso,
          reviewDeadline: onChainResult.reviewDeadlineIso,
          status: BountyStatus.Active,
          deliverables: input.deliverables,
          acceptanceCriteria: input.acceptanceCriteria,
          contentHash,
          creationTxHash: onChainResult.txHash,
          submissionCount: 0,
          winnerAddress: null,
          winnerSubmissionId: null,
        };
      }

      await Promise.all([refreshAll(), refreshBalance()]);

      pushToast({
        title: 'Bounty funded & confirmed on Sepolia',
        description: `"${createdBounty.title}" (${rewardNumeric} ${tokenSymbol}) is now active.`,
        variant: 'success',
      });

      return { bounty: createdBounty, txHash: onChainResult.txHash };
    },
    [
      getActiveContractAddress,
      ensureVerifiedSession,
      wallet.address,
      pushToast,
      refreshAll,
      refreshBalance,
    ]
  );

  const submitWork = useCallback(
    async (input: {
      bounty: Bounty;
      title: string;
      explanation: string;
      evidenceUrl: string;
      githubUrl?: string;
      additionalLinks?: string[];
    }) => {
      if (input.bounty.onchainBountyId === null) {
        throw new Error('This bounty is missing an on-chain bounty ID.');
      }
      const contractAddress = getActiveContractAddress();
      const token = await ensureVerifiedSession();
      const account = wallet.address!;

      const submissionRef = `sub-${crypto.randomUUID()}`;
      const contentHash = escrowContractService.computeContentHash({
        bountyId: input.bounty.id,
        title: input.title,
        explanation: input.explanation,
        evidenceUrl: input.evidenceUrl,
        githubUrl: input.githubUrl || '',
        additionalLinks: input.additionalLinks || [],
      });

      const { txHash } = await escrowContractService.submitWork({
        contractAddress,
        account,
        onchainBountyId: input.bounty.onchainBountyId,
        submissionRef,
        contentHash,
        onHash: (hash) => {
          pushToast({
            title: 'Submission broadcast to Sepolia',
            description: `Awaiting confirmation for ${hash.slice(0, 10)}...`,
            variant: 'info',
          });
          void apiService.trackPendingTransaction(token, {
            bountyId: input.bounty.id,
            onchainBountyId: input.bounty.onchainBountyId ?? undefined,
            bountyTitle: input.bounty.title,
            txType: TransactionType.Submission,
            amountEth: 0,
            recipientAddress: contractAddress,
            txHash: hash,
          });
        },
      });

      const submission = await apiService.createSubmissionMetadata(token, {
        bountyId: input.bounty.id,
        title: input.title,
        explanation: input.explanation,
        evidenceUrl: input.evidenceUrl,
        githubUrl: input.githubUrl,
        additionalLinks: input.additionalLinks,
        contentHash,
        txHash,
      });

      await Promise.all([refreshAll(), refreshBalance()]);

      pushToast({
        title: 'Submission confirmed on-chain',
        description: `Recorded for "${input.bounty.title}".`,
        variant: 'success',
      });

      return { submission, txHash };
    },
    [getActiveContractAddress, ensureVerifiedSession, wallet.address, pushToast, refreshAll, refreshBalance]
  );

  const selectWinner = useCallback(
    async (params: { bounty: Bounty; submission: Submission }) => {
      if (
        params.bounty.onchainBountyId === null ||
        params.submission.onchainSubmissionId === null
      ) {
        throw new Error('On-chain bounty or submission ID is unavailable.');
      }

      const contractAddress = getActiveContractAddress();
      const token = await ensureVerifiedSession();
      const account = wallet.address!;

      const { txHash } = await escrowContractService.selectWinner({
        contractAddress,
        account,
        onchainBountyId: params.bounty.onchainBountyId,
        onchainSubmissionId: params.submission.onchainSubmissionId,
        onHash: (hash) => {
          pushToast({
            title: 'Payout transaction broadcast',
            description: `Awaiting Sepolia confirmation for ${hash.slice(0, 10)}...`,
            variant: 'info',
          });
          void apiService.trackPendingTransaction(token, {
            bountyId: params.bounty.id,
            onchainBountyId: params.bounty.onchainBountyId ?? undefined,
            bountyTitle: params.bounty.title,
            txType: TransactionType.RewardPayout,
            amountEth: params.bounty.rewardAmount,
            recipientAddress: params.submission.contributorAddress,
            txHash: hash,
          });
        },
      });

      await apiService.finalizeWinner(token, params.bounty.id, {
        submissionId: params.submission.id,
        txHash,
      });

      await Promise.all([refreshAll(), refreshBalance()]);

      pushToast({
        title: 'Reward released on Sepolia',
        description: `${params.bounty.rewardAmount} ${params.bounty.tokenSymbol || 'ETH'} transferred to winning contributor.`,
        variant: 'success',
      });

      return { txHash };
    },
    [getActiveContractAddress, ensureVerifiedSession, wallet.address, pushToast, refreshAll, refreshBalance]
  );

  const refundExpiredBounty = useCallback(
    async (bounty: Bounty) => {
      if (bounty.onchainBountyId === null) {
        throw new Error('On-chain bounty ID is unavailable.');
      }

      const contractAddress = getActiveContractAddress();
      const token = await ensureVerifiedSession();
      const account = wallet.address!;

      const { txHash } = await escrowContractService.refundExpiredBounty({
        contractAddress,
        account,
        onchainBountyId: bounty.onchainBountyId,
        onHash: (hash) => {
          pushToast({
            title: 'Refund transaction broadcast',
            description: `Awaiting Sepolia confirmation for ${hash.slice(0, 10)}...`,
            variant: 'info',
          });
          void apiService.trackPendingTransaction(token, {
            bountyId: bounty.id,
            onchainBountyId: bounty.onchainBountyId ?? undefined,
            bountyTitle: bounty.title,
            txType: TransactionType.Refund,
            amountEth: bounty.rewardAmount,
            recipientAddress: account,
            txHash: hash,
          });
        },
      });

      await apiService.finalizeRefund(token, bounty.id, { txHash });
      await Promise.all([refreshAll(), refreshBalance()]);

      pushToast({
        title: 'Escrow refunded on Sepolia',
        description: `${bounty.rewardAmount} ${bounty.tokenSymbol || 'ETH'} returned to creator wallet.`,
        variant: 'success',
      });

      return { txHash };
    },
    [getActiveContractAddress, ensureVerifiedSession, wallet.address, pushToast, refreshAll, refreshBalance]
  );

  return (
    <BountyNetworkContext.Provider
      value={{
        bounties,
        mySubmissions,
        transactions,
        onChainSummary,
        configStatus,
        dataLoadError,
        isLoading,
        wallet,
        toasts,
        globalSearch,
        setGlobalSearch,
        connectWallet,
        switchWalletAccount,
        switchToSepolia,
        authenticateWallet,
        disconnectWallet,
        refreshAll,
        createAndFundBounty,
        submitWork,
        selectWinner,
        refundExpiredBounty,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </BountyNetworkContext.Provider>
  );
};

export function useBountyNetwork(): BountyNetworkContextValue {
  const ctx = useContext(BountyNetworkContext);
  if (!ctx) {
    throw new Error('useBountyNetwork must be used inside BountyNetworkProvider');
  }
  return ctx;
}
