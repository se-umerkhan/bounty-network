import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { isAddress } from 'viem';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import {
  ENV_CONFIG,
  getEtherscanTxUrl,
  hasValidContractAddress,
  NATIVE_ETH_ADDRESS,
  SEPOLIA_SUPPORTED_TOKENS,
} from '../config/network';
import { MAX_BOUNTY_DURATION_HOURS } from '../services/bountyDomain';
import {
  Erc20TokenInfo,
  escrowContractService,
} from '../services/contracts/escrowContractService';
import { formatAddress } from '../services/wallet/metamaskService';
import { BOUNTY_CATEGORIES, Bounty, BountyCategory } from '../types/bounty';
import { formatDateTime, formatTokenAmount } from '../utils/formatters';

const CUSTOM_TOKEN_OPTION = 'custom';

const createBountySchema = z.object({
  title: z
    .string()
    .trim()
    .min(6, 'Title must be at least 6 characters.')
    .max(140, 'Title cannot exceed 140 characters.'),
  category: z.nativeEnum(BountyCategory),
  shortDescription: z
    .string()
    .trim()
    .min(15, 'Short description must be at least 15 characters.')
    .max(240, 'Keep short description under 240 characters.'),
  description: z
    .string()
    .trim()
    .min(30, 'Provide a full task description of at least 30 characters.')
    .max(4000, 'Description cannot exceed 4000 characters.'),
  deliverablesText: z
    .string()
    .trim()
    .refine(
      (val) => val.split('\n').map((s) => s.trim()).filter(Boolean).length >= 1,
      'List at least one required deliverable (one per line).'
    ),
  acceptanceCriteriaText: z
    .string()
    .trim()
    .refine(
      (val) => val.split('\n').map((s) => s.trim()).filter(Boolean).length >= 1,
      'List at least one acceptance criterion (one per line).'
    ),
  rewardAmount: z
    .number({ message: 'Enter a valid reward amount.' })
    .gt(0, 'Reward must be greater than 0.')
    .max(1_000_000, 'Reward cannot exceed 1,000,000 tokens.'),
  durationHours: z
    .number({ message: 'Select 6, 12, 24, or 48 hours.' })
    .int()
    .min(1)
    .max(MAX_BOUNTY_DURATION_HOURS),
});

type CreateBountyFormValues = z.infer<typeof createBountySchema>;
const DURATION_OPTIONS = [6, 12, 24, 48] as const;
const CREATE_DRAFT_STORAGE_KEY = 'bn_create_bounty_draft_v2';

const DEFAULT_FORM_VALUES: CreateBountyFormValues = {
  title: '',
  category: BountyCategory.SmartContracts,
  shortDescription: '',
  description: '',
  deliverablesText: '',
  acceptanceCriteriaText: '',
  rewardAmount: 0.05,
  durationHours: 24,
};

interface SavedDraftState {
  form: CreateBountyFormValues;
  selectedToken: string;
  customTokenAddress: string;
}

function loadSavedDraft(): SavedDraftState {
  const fallback: SavedDraftState = {
    form: DEFAULT_FORM_VALUES,
    selectedToken: NATIVE_ETH_ADDRESS,
    customTokenAddress: '',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw =
      window.localStorage.getItem(CREATE_DRAFT_STORAGE_KEY) ||
      window.localStorage.getItem('bn_create_bounty_draft_v1');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CreateBountyFormValues> & {
      selectedToken?: string;
      customTokenAddress?: string;
    };
    return {
      form: {
        title: typeof parsed.title === 'string' ? parsed.title : DEFAULT_FORM_VALUES.title,
        category: BOUNTY_CATEGORIES.includes(parsed.category as BountyCategory)
          ? (parsed.category as BountyCategory)
          : DEFAULT_FORM_VALUES.category,
        shortDescription:
          typeof parsed.shortDescription === 'string'
            ? parsed.shortDescription
            : DEFAULT_FORM_VALUES.shortDescription,
        description:
          typeof parsed.description === 'string'
            ? parsed.description
            : DEFAULT_FORM_VALUES.description,
        deliverablesText:
          typeof parsed.deliverablesText === 'string'
            ? parsed.deliverablesText
            : DEFAULT_FORM_VALUES.deliverablesText,
        acceptanceCriteriaText:
          typeof parsed.acceptanceCriteriaText === 'string'
            ? parsed.acceptanceCriteriaText
            : DEFAULT_FORM_VALUES.acceptanceCriteriaText,
        rewardAmount:
          typeof parsed.rewardAmount === 'number' && Number.isFinite(parsed.rewardAmount)
            ? parsed.rewardAmount
            : DEFAULT_FORM_VALUES.rewardAmount,
        durationHours:
          typeof parsed.durationHours === 'number' &&
          DURATION_OPTIONS.includes(parsed.durationHours as (typeof DURATION_OPTIONS)[number])
            ? parsed.durationHours
            : DEFAULT_FORM_VALUES.durationHours,
      },
      selectedToken:
        typeof parsed.selectedToken === 'string' ? parsed.selectedToken : NATIVE_ETH_ADDRESS,
      customTokenAddress:
        typeof parsed.customTokenAddress === 'string' ? parsed.customTokenAddress : '',
    };
  } catch {
    return fallback;
  }
}

export const CreateBountyPage: React.FC = () => {
  const {
    wallet,
    configStatus,
    connectWallet,
    switchToSepolia,
    createAndFundBounty,
  } = useBountyNetwork();

  const initialDraft = useMemo(() => loadSavedDraft(), []);

  const [step, setStep] = useState<'form' | 'review' | 'confirmed'>('form');
  const [selectedToken, setSelectedToken] = useState<string>(initialDraft.selectedToken);
  const [customTokenAddress, setCustomTokenAddress] = useState<string>(
    initialDraft.customTokenAddress
  );
  const [tokenInfo, setTokenInfo] = useState<Erc20TokenInfo | null>(null);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [reviewValues, setReviewValues] = useState<CreateBountyFormValues | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [txStage, setTxStage] = useState<'idle' | 'approving' | 'funding'>('idle');
  const [pendingTxHash, setPendingTxHash] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedResult, setPublishedResult] = useState<{
    bounty: Bounty;
    txHash: string;
  } | null>(null);

  const activeContractAddress = configStatus?.contractAddress || ENV_CONFIG.contractAddress;
  const isContractConfigured = hasValidContractAddress(activeContractAddress);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<CreateBountyFormValues>({
    resolver: zodResolver(createBountySchema),
    defaultValues: initialDraft.form,
  });

  const watchedAll = watch();
  const watchedDuration = watchedAll.durationHours;
  const watchedReward = watchedAll.rewardAmount;

  const selectedPreset = useMemo(
    () => SEPOLIA_SUPPORTED_TOKENS.find((t) => t.address === selectedToken) ?? null,
    [selectedToken]
  );

  // Resolve active token metadata + live Sepolia balance whenever coin or wallet changes
  useEffect(() => {
    let cancelled = false;
    const targetAddress =
      selectedToken === CUSTOM_TOKEN_OPTION ? customTokenAddress.trim() : selectedToken;

    if (selectedToken === CUSTOM_TOKEN_OPTION && !targetAddress) {
      setTokenInfo(null);
      setTokenError(null);
      setTokenLoading(false);
      return;
    }

    if (selectedToken === CUSTOM_TOKEN_OPTION && !isAddress(targetAddress)) {
      setTokenInfo(null);
      setTokenError('Enter a valid 42-character Sepolia ERC-20 address (0x...).');
      setTokenLoading(false);
      return;
    }

    setTokenLoading(true);
    setTokenError(null);

    escrowContractService
      .readTokenInfo(targetAddress, wallet.address)
      .then((info) => {
        if (cancelled) return;
        setTokenInfo(info);
        setTokenError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setTokenInfo(null);
        setTokenError(
          err instanceof Error ? err.message : 'Unable to read ERC-20 token metadata on Sepolia.'
        );
      })
      .finally(() => {
        if (!cancelled) setTokenLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedToken, customTokenAddress, wallet.address]);

  const activeToken = useMemo(() => {
    if (tokenInfo) return tokenInfo;
    if (selectedPreset) {
      return {
        address: selectedPreset.address,
        symbol: selectedPreset.symbol,
        decimals: selectedPreset.decimals,
        isNative: selectedPreset.isNative,
        balanceFormatted: selectedPreset.isNative ? wallet.balanceEth : null,
      };
    }
    return {
      address: NATIVE_ETH_ADDRESS,
      symbol: 'ETH',
      decimals: 18,
      isNative: true,
      balanceFormatted: wallet.balanceEth,
    };
  }, [tokenInfo, selectedPreset, wallet.balanceEth]);

  // Persist personal draft only in localStorage (never shared marketplace state)
  useEffect(() => {
    if (step === 'confirmed') return;
    try {
      window.localStorage.setItem(
        CREATE_DRAFT_STORAGE_KEY,
        JSON.stringify({
          ...watchedAll,
          selectedToken,
          customTokenAddress,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [watchedAll, selectedToken, customTokenAddress, step]);

  const handleClearDraft = () => {
    try {
      window.localStorage.removeItem(CREATE_DRAFT_STORAGE_KEY);
      window.localStorage.removeItem('bn_create_bounty_draft_v1');
    } catch {
      // Ignore
    }
    setSelectedToken(NATIVE_ETH_ADDRESS);
    setCustomTokenAddress('');
    reset(DEFAULT_FORM_VALUES);
  };

  const computedDeadlineIso = new Date(
    Date.now() + Number(watchedDuration || 24) * 3600 * 1000
  ).toISOString();

  const handleProceedToReview = (values: CreateBountyFormValues) => {
    if (selectedToken === CUSTOM_TOKEN_OPTION && (!tokenInfo || tokenError)) {
      setTokenError(tokenError || 'Verify a valid Sepolia ERC-20 token address first.');
      return;
    }
    setPublishError(null);
    setPendingTxHash(null);
    setTxStage('idle');
    setReviewValues(values);
    setStep('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmOnChain = async () => {
    if (!reviewValues) return;

    if (!wallet.isConnected || !wallet.address) {
      setPublishError('Connect your MetaMask wallet before funding this bounty.');
      return;
    }

    if (!wallet.isSepolia) {
      setPublishError('Switch MetaMask to Ethereum Sepolia (Chain ID 11155111) before funding.');
      return;
    }

    if (!isContractConfigured) {
      setPublishError(
        'On-chain escrow service is currently unavailable. Please refresh and try again.'
      );
      return;
    }

    if (!Number.isFinite(reviewValues.rewardAmount) || reviewValues.rewardAmount <= 0) {
      setPublishError(`Bounty reward must be greater than 0 ${activeToken.symbol}.`);
      return;
    }

    setPublishError(null);
    setPendingTxHash(null);
    setTxStage(activeToken.isNative ? 'funding' : 'approving');
    setIsPublishing(true);

    try {
      const result = await createAndFundBounty({
        title: reviewValues.title,
        category: reviewValues.category,
        shortDescription: reviewValues.shortDescription,
        description: reviewValues.description,
        deliverables: reviewValues.deliverablesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        acceptanceCriteria: reviewValues.acceptanceCriteriaText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        rewardAmount: String(reviewValues.rewardAmount),
        tokenAddress: activeToken.address,
        tokenSymbol: activeToken.symbol,
        tokenDecimals: activeToken.decimals,
        durationHours: reviewValues.durationHours,
        onStep: (nextStep) => {
          setTxStage(nextStep);
        },
        onTxHash: (hash) => {
          setPendingTxHash(hash);
        },
      });

      try {
        window.localStorage.removeItem(CREATE_DRAFT_STORAGE_KEY);
        window.localStorage.removeItem('bn_create_bounty_draft_v1');
      } catch {
        // Ignore
      }
      setPendingTxHash(null);
      setTxStage('idle');
      setPublishedResult(result);
      setStep('confirmed');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : 'Transaction failed or was rejected in MetaMask.'
      );
    } finally {
      setIsPublishing(false);
    }
  };

  if (step === 'confirmed' && publishedResult) {
    return (
      <div className="max-w-2xl mx-auto bg-[#141416] border border-[#29292E] rounded-md p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <span className="text-xs font-mono text-emerald-400 block mb-1">
              SEPOLIA TRANSACTION CONFIRMED
            </span>
            <h2 className="font-display text-2xl font-bold text-[#F5F5F5]">
              Bounty Funded &amp; Published
            </h2>
            <p className="text-sm text-[#A1A1AA] mt-1">
              Your reward is locked in the Sepolia multi-token escrow contract and metadata has been indexed.
            </p>
          </div>
        </div>

        <div className="bg-[#0B0B0D] border border-[#29292E] rounded p-4 space-y-2.5 text-xs">
          <div className="flex justify-between gap-4">
            <span className="text-[#A1A1AA]">On-Chain Bounty ID</span>
            <span className="font-mono text-[#F5F5F5]">
              #{publishedResult.bounty.onchainBountyId ?? '—'}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[#A1A1AA]">Escrowed Reward</span>
            <span className="font-mono tabular-nums text-[#FF7A1A] font-semibold">
              {formatTokenAmount(
                publishedResult.bounty.rewardAmount,
                publishedResult.bounty.tokenSymbol
              )}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[#A1A1AA]">Transaction Hash</span>
            <a
              href={getEtherscanTxUrl(publishedResult.txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[#FF7A1A] hover:underline break-all text-right"
            >
              {publishedResult.txHash}
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[#A1A1AA]">Block Explorer</span>
            <a
              href={getEtherscanTxUrl(publishedResult.txHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[#F5F5F5] hover:text-[#FF7A1A]"
            >
              View on Sepolia Etherscan
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={`/bounties/${publishedResult.bounty.id}`}
            className="px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
          >
            View Bounty Page
          </Link>
          <Link
            to="/my-bounties"
            className="px-4 py-2.5 text-sm font-medium text-[#F5F5F5] bg-[#1B1B1F] border border-[#29292E] rounded transition-colors"
          >
            Go to My Bounties
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="pb-5 border-b border-[#29292E]">
        <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
          Create a New Bounty
        </h2>
        <p className="text-sm text-[#A1A1AA] mt-1">
          Specify deliverables, choose ETH or any ERC-20 coin, set a 6–48 hour deadline, and deposit into escrow.
        </p>
      </div>

      {!wallet.isConnected ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <Wallet className="w-4 h-4 text-[#FF7A1A] shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-[#F5F5F5]">MetaMask connection required</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Connect your Sepolia wallet to sign and fund the escrow transaction.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void connectWallet()}
            className="px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap"
          >
            Connect MetaMask
          </button>
        </div>
      ) : !wallet.isSepolia ? (
        <div className="bg-[#141416] border border-[#F59E0B]/40 rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#F59E0B]">
            MetaMask is currently connected to Chain {wallet.chainId}. Switch to Ethereum Sepolia before funding.
          </div>
          <button
            type="button"
            onClick={() => void switchToSepolia()}
            className="px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#F59E0B] hover:bg-[#FBBF24] rounded transition-colors whitespace-nowrap"
          >
            Switch to Sepolia
          </button>
        </div>
      ) : null}

      {step === 'review' && reviewValues ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md p-6 space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#29292E]">
            <div>
              <span className="text-xs font-mono text-[#FF7A1A] block mb-1">
                TRANSACTION SUMMARY · ETHEREUM SEPOLIA
              </span>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
                Review Escrow Deposit Before Signing
              </h3>
            </div>
            <button
              type="button"
              disabled={isPublishing}
              onClick={() => setStep('form')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F5]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Edit details
            </button>
          </div>

          {!isContractConfigured && (
            <div className="p-4 bg-[#0B0B0D] border border-[#F59E0B]/40 rounded space-y-1 text-xs">
              <div className="flex items-center gap-2 text-[#F59E0B] font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Escrow Service Unavailable</span>
              </div>
              <p className="text-[#A1A1AA] leading-relaxed">
                On-chain escrow funding is temporarily unavailable. Please try again shortly.
              </p>
            </div>
          )}

          {isPublishing && (
            <div className="p-4 bg-[#0B0B0D] border border-[#FF7A1A]/40 rounded space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-[#FF7A1A] font-semibold">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>
                  {pendingTxHash
                    ? 'Transaction Pending Confirmation on Ethereum Sepolia'
                    : txStage === 'approving' && !activeToken.isNative
                      ? `Step 1/2: Approve ${activeToken.symbol} Allowance in MetaMask...`
                      : 'Waiting for Escrow Funding Confirmation in MetaMask...'}
                </span>
              </div>
              {pendingTxHash ? (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[#A1A1AA]">
                    Your transaction has been broadcast. The bounty will be marked as funded only
                    after on-chain confirmation completes.
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <span className="font-mono text-[#F5F5F5] break-all">{pendingTxHash}</span>
                    <a
                      href={getEtherscanTxUrl(pendingTxHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#FF7A1A] hover:underline shrink-0"
                    >
                      View on Sepolia Etherscan
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ) : (
                <p className="text-[#A1A1AA]">
                  {txStage === 'approving' && !activeToken.isNative
                    ? `Approve the escrow contract to transfer ${reviewValues.rewardAmount} ${activeToken.symbol}, then confirm the escrow deposit prompt.`
                    : `Confirm the prompt inside your MetaMask extension to deposit ${formatTokenAmount(reviewValues.rewardAmount, activeToken.symbol)} into escrow.`}
                </p>
              )}
            </div>
          )}

          {publishError && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded flex items-start gap-2.5 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{publishError}</span>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <div className="text-xs text-[#FF7A1A] font-medium mb-1">
                {reviewValues.category}
              </div>
              <h4 className="font-display text-xl font-bold text-[#F5F5F5]">
                {reviewValues.title}
              </h4>
              <p className="text-sm text-[#A1A1AA] mt-1">{reviewValues.shortDescription}</p>
            </div>

            <div className="p-4 bg-[#0B0B0D] border border-[#29292E] rounded text-sm text-[#A1A1AA] whitespace-pre-line leading-relaxed">
              {reviewValues.description}
            </div>

            <div className="bg-[#0B0B0D] border border-[#29292E] rounded p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-[#A1A1AA] block mb-1">Creator Address</span>
                <span className="font-mono text-[#F5F5F5]">
                  {wallet.address ? formatAddress(wallet.address) : 'Disconnected'}
                </span>
              </div>
              <div>
                <span className="text-[#A1A1AA] block mb-1">Escrow Deposit</span>
                <span className="font-mono tabular-nums text-[#FF7A1A] font-semibold">
                  {formatTokenAmount(reviewValues.rewardAmount, activeToken.symbol)}
                </span>
                {!activeToken.isNative && (
                  <span className="block font-mono text-[11px] text-[#71717A] mt-0.5">
                    Token {formatAddress(activeToken.address)}
                  </span>
                )}
              </div>
              <div>
                <span className="text-[#A1A1AA] block mb-1">Duration</span>
                <span className="font-mono tabular-nums text-[#F5F5F5]">
                  {reviewValues.durationHours} hours (+72h review window)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#29292E]">
            <p className="text-xs text-[#A1A1AA]">
              {activeToken.isNative
                ? 'MetaMask will prompt for a signature (if unverified) and then the escrow funding transaction.'
                : `ERC-20 deposits require two MetaMask confirmations: ${activeToken.symbol} approval, then escrow deposit.`}
            </p>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={isPublishing}
                onClick={() => setStep('form')}
                className="px-4 py-2.5 text-sm font-medium text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#1B1B1F] border border-[#29292E] rounded transition-colors"
              >
                Back
              </button>
              <button
                type="button"
                disabled={isPublishing || !wallet.isConnected || !wallet.isSepolia}
                onClick={() => void handleConfirmOnChain()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors disabled:opacity-50"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {pendingTxHash
                      ? 'Awaiting Confirmation...'
                      : txStage === 'approving' && !activeToken.isNative
                        ? `Approving ${activeToken.symbol}...`
                        : 'Confirm in MetaMask...'}
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    Confirm &amp; Fund in MetaMask
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(handleProceedToReview)} className="space-y-6">
          <div className="bg-[#141416] border border-[#29292E] rounded-md p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
              1. Challenge Specification
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor="bounty-title"
                  className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                >
                  Bounty Title
                </label>
                <input
                  id="bounty-title"
                  type="text"
                  {...register('title')}
                  placeholder="e.g. EIP-2981 Royalty Hook for Sepolia Vault"
                  className="w-full h-10 px-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                />
                {errors.title && (
                  <p className="text-xs text-rose-400 mt-1">{errors.title.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="bounty-category"
                  className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                >
                  Web3 Category
                </label>
                <select
                  id="bounty-category"
                  {...register('category')}
                  className="w-full h-10 px-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
                >
                  {BOUNTY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="bounty-short-desc"
                className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
              >
                Short Summary
              </label>
              <input
                id="bounty-short-desc"
                type="text"
                {...register('shortDescription')}
                placeholder="Concise one-line overview shown in Explore Bounties"
                className="w-full h-10 px-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
              />
              {errors.shortDescription && (
                <p className="text-xs text-rose-400 mt-1">{errors.shortDescription.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="bounty-full-desc"
                className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
              >
                Full Technical Description
              </label>
              <textarea
                id="bounty-full-desc"
                rows={4}
                {...register('description')}
                placeholder="Provide technical scope, target interfaces, and constraints..."
                className="w-full p-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
              />
              {errors.description && (
                <p className="text-xs text-rose-400 mt-1">{errors.description.message}</p>
              )}
            </div>
          </div>

          <div className="bg-[#141416] border border-[#29292E] rounded-md p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
              2. Deliverables &amp; Acceptance Criteria
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="bounty-deliverables"
                  className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                >
                  Required Deliverables (one per line)
                </label>
                <textarea
                  id="bounty-deliverables"
                  rows={4}
                  {...register('deliverablesText')}
                  placeholder={'Solidity contract file\nAutomated Hardhat test suite\nDeployment README'}
                  className="w-full p-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                />
                {errors.deliverablesText && (
                  <p className="text-xs text-rose-400 mt-1">
                    {errors.deliverablesText.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="bounty-criteria"
                  className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                >
                  Acceptance Criteria (one per line)
                </label>
                <textarea
                  id="bounty-criteria"
                  rows={4}
                  {...register('acceptanceCriteriaText')}
                  placeholder={'Compiles cleanly on 0.8.24\nZero compiler warnings\nPasses all edge-case tests'}
                  className="w-full p-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                />
                {errors.acceptanceCriteriaText && (
                  <p className="text-xs text-rose-400 mt-1">
                    {errors.acceptanceCriteriaText.message}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="bg-[#141416] border border-[#29292E] rounded-md p-6 space-y-5">
            <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
              3. Reward Coin, Escrow &amp; Deadline (Max 48 Hours)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="bounty-token"
                    className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                  >
                    Reward Coin / Token
                  </label>
                  <div className="relative">
                    <Coins className="w-4 h-4 text-[#FF7A1A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="bounty-token"
                      value={selectedToken}
                      onChange={(e) => {
                        setSelectedToken(e.target.value);
                        setTokenError(null);
                      }}
                      className="w-full h-10 pl-9 pr-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
                    >
                      {SEPOLIA_SUPPORTED_TOKENS.map((token) => (
                        <option key={token.address} value={token.address}>
                          {token.symbol} — {token.name}
                        </option>
                      ))}
                      <option value={CUSTOM_TOKEN_OPTION}>
                        Custom ERC-20 Token Address...
                      </option>
                    </select>
                  </div>
                </div>

                {selectedToken === CUSTOM_TOKEN_OPTION && (
                  <div>
                    <label
                      htmlFor="custom-token-address"
                      className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                    >
                      ERC-20 Token Contract Address
                    </label>
                    <input
                      id="custom-token-address"
                      type="text"
                      value={customTokenAddress}
                      onChange={(e) => setCustomTokenAddress(e.target.value)}
                      placeholder="0x..."
                      className="w-full h-10 px-3 text-xs font-mono bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                    />
                    {tokenLoading ? (
                      <p className="text-xs text-[#A1A1AA] mt-1.5 inline-flex items-center gap-1.5">
                        <Loader2 className="w-3 h-3 animate-spin text-[#FF7A1A]" />
                        Verifying ERC-20 contract on Sepolia...
                      </p>
                    ) : tokenError ? (
                      <p className="text-xs text-rose-400 mt-1.5">{tokenError}</p>
                    ) : tokenInfo ? (
                      <p className="text-xs text-emerald-400 mt-1.5 font-mono">
                        Verified: {tokenInfo.symbol} ({tokenInfo.decimals} decimals)
                      </p>
                    ) : null}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="bounty-reward"
                    className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                  >
                    Reward Amount ({activeToken.symbol})
                  </label>
                  <div className="relative">
                    <input
                      id="bounty-reward"
                      type="number"
                      step="any"
                      min="0.000001"
                      {...register('rewardAmount', { valueAsNumber: true })}
                      className="w-full h-10 pl-3 pr-24 text-sm font-mono tabular-nums bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#FF7A1A]">
                      {activeToken.symbol}
                    </span>
                  </div>
                  {errors.rewardAmount && (
                    <p className="text-xs text-rose-400 mt-1">{errors.rewardAmount.message}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA] mt-2">
                    <span>
                      Escrow deposit:{' '}
                      <span className="font-mono tabular-nums text-[#F5F5F5]">
                        {Number(watchedReward) > 0
                          ? formatTokenAmount(Number(watchedReward), activeToken.symbol)
                          : 'Enter positive amount'}
                      </span>
                    </span>
                    {wallet.isConnected && activeToken.balanceFormatted !== null && (
                      <span className="font-mono text-[#A1A1AA]">
                        Balance: {activeToken.balanceFormatted} {activeToken.symbol}
                      </span>
                    )}
                  </div>
                  {!activeToken.isNative && (
                    <p className="text-[11px] text-[#A1A1AA] mt-1.5">
                      ERC-20 bounties prompt MetaMask for token approval before depositing into escrow.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#F5F5F5] mb-1.5">
                  Submission Window (6, 12, 24, or 48 hours)
                </span>
                <div className="grid grid-cols-4 gap-2 mb-2.5">
                  {DURATION_OPTIONS.map((hrs) => (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() => setValue('durationHours', hrs, { shouldValidate: true })}
                      className={`h-10 text-xs font-mono rounded border transition-colors ${
                        Number(watchedDuration) === hrs
                          ? 'bg-[#FF7A1A]/15 border-[#FF7A1A] text-[#FF7A1A] font-semibold'
                          : 'bg-[#0B0B0D] border-[#29292E] text-[#A1A1AA] hover:text-[#F5F5F5]'
                      }`}
                    >
                      {hrs}h
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                  <Clock className="w-3.5 h-3.5 text-[#FF7A1A] shrink-0" />
                  <span>Closes approximately {formatDateTime(computedDeadlineIso)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-[#A1A1AA]">
              <span>Draft auto-saved locally in your browser.</span>
              <button
                type="button"
                onClick={handleClearDraft}
                className="text-[#F59E0B] hover:underline font-medium"
              >
                Clear Draft
              </button>
            </div>
            <div className="flex items-center gap-3">
              <Link
                to="/explore"
                className="px-4 py-2.5 text-sm font-medium text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#141416] border border-[#29292E] rounded transition-colors"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={selectedToken === CUSTOM_TOKEN_OPTION && tokenLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors disabled:opacity-50"
              >
                Review Transaction Summary
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
