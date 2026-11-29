import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Info,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEtherscanAddressUrl, getEtherscanTxUrl } from '../config/network';
import {
  checkSubmissionEligibility,
  getEffectiveBountyStatus,
  isBountyRefundEligible,
} from '../services/bountyDomain';
import { apiService } from '../services/supabase/apiService';
import { addressesEqual, formatAddress } from '../services/wallet/metamaskService';
import {
  Bounty,
  BountyStatus,
  Submission,
  SubmissionStatus,
  TransactionRecord,
} from '../types/bounty';
import { formatDateTime, formatShortDate, formatTokenAmount } from '../utils/formatters';
import { ConfirmModal } from '../components/ConfirmModal';
import { CountdownTimer } from '../components/CountdownTimer';
import { BountyStatusBadge, SubmissionStatusLabel } from '../components/StatusText';

const SAFE_URL_SCHEMA = z
  .string()
  .trim()
  .url('Enter a valid URL starting with https:// or http://')
  .refine(
    (val) => {
      try {
        const u = new URL(val);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL must use https:// or http://' }
  );

const submissionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(4, 'Submission title must be at least 4 characters.')
    .max(140, 'Submission title must be under 140 characters.'),
  explanation: z
    .string()
    .trim()
    .min(20, 'Provide an explanation of at least 20 characters.')
    .max(2000, 'Explanation must be under 2000 characters.'),
  evidenceUrl: SAFE_URL_SCHEMA,
  githubUrl: z
    .union([SAFE_URL_SCHEMA, z.literal('')])
    .optional(),
  additionalLinksRaw: z.string().optional(),
});

type SubmissionFormValues = z.infer<typeof submissionSchema>;

function isSafeExternalUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const BountyDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const {
    wallet,
    connectWallet,
    switchToSepolia,
    authenticateWallet,
    submitWork,
    selectWinner,
    refundExpiredBounty,
  } = useBountyNetwork();

  const [bounty, setBounty] = useState<Bounty | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [bountyTxs, setBountyTxs] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSubmitForm, setShowSubmitForm] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isTxPending, setIsTxPending] = useState(false);
  const [candidateWinner, setCandidateWinner] = useState<Submission | null>(null);
  const [confirmRefundOpen, setConfirmRefundOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const detail = await apiService.fetchBountyDetail(id);
      if (detail) {
        setBounty(detail.bounty);
        setSubmissions(detail.submissions);
        setBountyTxs(detail.transactions);
      } else {
        setBounty(null);
      }
    } catch {
      setBounty(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SubmissionFormValues>({
    resolver: zodResolver(submissionSchema),
    defaultValues: {
      title: '',
      explanation: '',
      evidenceUrl: '',
      githubUrl: '',
      additionalLinksRaw: '',
    },
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 bg-[#141416] border border-[#29292E] rounded animate-pulse" />
        <div className="h-96 bg-[#141416] border border-[#29292E] rounded-md animate-pulse" />
      </div>
    );
  }

  if (!bounty) {
    return (
      <div className="bg-[#141416] border border-[#29292E] rounded-md p-10 text-center max-w-xl mx-auto mt-8">
        <h2 className="font-display text-xl font-semibold text-[#F5F5F5] mb-2">
          Bounty not found
        </h2>
        <p className="text-sm text-[#A1A1AA] mb-5">
          This bounty does not exist in Supabase or has not been indexed yet.
        </p>
        <Link
          to="/explore"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Explore Bounties
        </Link>
      </div>
    );
  }

  const effectiveStatus = getEffectiveBountyStatus(bounty);
  const isCreator = Boolean(wallet.address && addressesEqual(bounty.creatorAddress, wallet.address));
  const eligibility = checkSubmissionEligibility({
    bounty,
    walletAddress: wallet.address,
    isSepolia: wallet.isSepolia,
    hasSignedSession: Boolean(wallet.authToken),
    existingSubmissions: submissions,
  });

  const canSelectWinner =
    isCreator &&
    effectiveStatus !== BountyStatus.Completed &&
    effectiveStatus !== BountyStatus.Refunded &&
    submissions.length > 0;

  const canRefund = isCreator && isBountyRefundEligible(bounty);

  const sortedSubmissions = [...submissions].sort((a, b) => {
    if (a.status === SubmissionStatus.Winner) return -1;
    if (b.status === SubmissionStatus.Winner) return 1;
    return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime();
  });

  const onSubmitForm = async (values: SubmissionFormValues) => {
    setSubmitError(null);
    setIsTxPending(true);
    try {
      const additionalLinks = (values.additionalLinksRaw ?? '')
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => isSafeExternalUrl(s));

      await submitWork({
        bounty,
        title: values.title,
        explanation: values.explanation,
        evidenceUrl: values.evidenceUrl,
        githubUrl: values.githubUrl || undefined,
        additionalLinks,
      });

      reset();
      setShowSubmitForm(false);
      await loadDetail();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'On-chain submission failed.');
    } finally {
      setIsTxPending(false);
    }
  };

  const handleConfirmWinner = async () => {
    if (!candidateWinner) return;
    setIsTxPending(true);
    try {
      await selectWinner({ bounty, submission: candidateWinner });
      setCandidateWinner(null);
      await loadDetail();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Winner payout transaction failed.');
      setCandidateWinner(null);
    } finally {
      setIsTxPending(false);
    }
  };

  const handleConfirmRefund = async () => {
    setIsTxPending(true);
    try {
      await refundExpiredBounty(bounty);
      setConfirmRefundOpen(false);
      await loadDetail();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Refund transaction failed.');
      setConfirmRefundOpen(false);
    } finally {
      setIsTxPending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/explore"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F5] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Explore Bounties
        </Link>
        <div className="flex items-center gap-3 text-xs font-mono text-[#A1A1AA]">
          <span>On-chain ID #{bounty.onchainBountyId ?? '—'}</span>
          <span aria-hidden="true">·</span>
          <a
            href={getEtherscanTxUrl(bounty.creationTxHash)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[#FF7A1A] hover:underline"
          >
            Funding Tx
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {effectiveStatus === BountyStatus.Completed && bounty.winnerAddress && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-md p-4 flex items-start gap-3">
          <Trophy className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-[#F5F5F5]">
              Bounty Settled On-Chain — Winner: {formatAddress(bounty.winnerAddress)}
            </p>
            <p className="text-xs text-[#A1A1AA] mt-1">
              The smart contract released {formatTokenAmount(bounty.rewardAmount, bounty.tokenSymbol)} to the winning contributor.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Specification Column */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-[#141416] border border-[#29292E] rounded-md p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <span className="text-[#FF7A1A] font-medium">{bounty.category}</span>
                <span aria-hidden="true">·</span>
                <span>Created {formatShortDate(bounty.createdAt)}</span>
              </div>
              <BountyStatusBadge status={effectiveStatus} />
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F5F5] leading-snug mb-3 text-balance">
              {bounty.title}
            </h2>
            <p className="text-sm text-[#A1A1AA] leading-relaxed mb-6">
              {bounty.shortDescription}
            </p>

            <div className="pt-5 border-t border-[#29292E] space-y-6">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#F5F5F5] mb-2">
                  Task Description
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-line">
                  {bounty.description}
                </p>
              </div>

              {bounty.deliverables.length > 0 && (
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F5F5F5] mb-2.5">
                    Required Deliverables
                  </h3>
                  <ul className="space-y-2">
                    {bounty.deliverables.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-[#A1A1AA]">
                        <CheckCircle2 className="w-4 h-4 text-[#FF7A1A] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {bounty.acceptanceCriteria.length > 0 && (
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F5F5F5] mb-2.5">
                    Acceptance Criteria
                  </h3>
                  <ul className="space-y-2">
                    {bounty.acceptanceCriteria.map((criterion, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-[#A1A1AA]">
                        <span className="font-mono text-xs text-[#FF7A1A] mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{criterion}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Competitive Participation */}
          <section className="bg-[#141416] border border-[#29292E] rounded-md p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#29292E]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                  Submit Deliverable On-Chain
                </h3>
                <p className="text-xs text-[#A1A1AA] mt-1">
                  Multiple contributors may compete before the deadline. Content hash and deliverable reference are recorded on Sepolia.
                </p>
              </div>

              {eligibility.canSubmit && !showSubmitForm && (
                <button
                  type="button"
                  onClick={() => setShowSubmitForm(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  Submit Work
                </button>
              )}
            </div>

            {!eligibility.canSubmit && (
              <div className="mt-4 p-4 bg-[#0B0B0D] border border-[#29292E] rounded flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-[#A1A1AA]">
                  <Info className="w-4 h-4 text-[#FF7A1A] shrink-0 mt-0.5" />
                  <span>{eligibility.reason}</span>
                </div>

                {!wallet.isConnected ? (
                  <button
                    type="button"
                    onClick={() => void connectWallet()}
                    className="px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    Connect MetaMask
                  </button>
                ) : !wallet.isSepolia ? (
                  <button
                    type="button"
                    onClick={() => void switchToSepolia()}
                    className="px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#F59E0B] hover:bg-[#FBBF24] rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    Switch to Sepolia
                  </button>
                ) : !wallet.authToken ? (
                  <button
                    type="button"
                    onClick={() => void authenticateWallet()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verify Wallet
                  </button>
                ) : null}
              </div>
            )}

            {eligibility.canSubmit && showSubmitForm && (
              <form onSubmit={handleSubmit(onSubmitForm)} className="mt-5 space-y-4">
                {submitError && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded flex items-center gap-2 text-xs text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="sub-title" className="block text-xs font-medium text-[#F5F5F5] mb-1.5">
                    Submission Title
                  </label>
                  <input
                    id="sub-title"
                    type="text"
                    {...register('title')}
                    placeholder="e.g. Gas-Optimized RoyaltyVault721 + Foundry Tests"
                    className="w-full h-10 px-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                  />
                  {errors.title && <p className="text-xs text-rose-400 mt-1">{errors.title.message}</p>}
                </div>

                <div>
                  <label htmlFor="sub-explanation" className="block text-xs font-medium text-[#F5F5F5] mb-1.5">
                    Technical Explanation
                  </label>
                  <textarea
                    id="sub-explanation"
                    rows={4}
                    {...register('explanation')}
                    placeholder="Explain your implementation and test verification..."
                    className="w-full p-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                  />
                  {errors.explanation && (
                    <p className="text-xs text-rose-400 mt-1">{errors.explanation.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="sub-evidence" className="block text-xs font-medium text-[#F5F5F5] mb-1.5">
                      Evidence URL (Required)
                    </label>
                    <input
                      id="sub-evidence"
                      type="url"
                      {...register('evidenceUrl')}
                      placeholder="https://demo-deployment.vercel.app"
                      className="w-full h-10 px-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                    />
                    {errors.evidenceUrl && (
                      <p className="text-xs text-rose-400 mt-1">{errors.evidenceUrl.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="sub-github" className="block text-xs font-medium text-[#F5F5F5] mb-1.5">
                      GitHub Repository URL (Optional)
                    </label>
                    <input
                      id="sub-github"
                      type="url"
                      {...register('githubUrl')}
                      placeholder="https://github.com/username/repo"
                      className="w-full h-10 px-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                    />
                    {errors.githubUrl && (
                      <p className="text-xs text-rose-400 mt-1">{errors.githubUrl.message}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="sub-extra" className="block text-xs font-medium text-[#F5F5F5] mb-1.5">
                    Additional Deliverable Links (Optional)
                  </label>
                  <textarea
                    id="sub-extra"
                    rows={2}
                    {...register('additionalLinksRaw')}
                    placeholder="https://sepolia.etherscan.io/address/0x..."
                    className="w-full p-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    disabled={isTxPending}
                    onClick={() => setShowSubmitForm(false)}
                    className="px-4 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#1B1B1F] border border-[#29292E] rounded transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isTxPending}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors disabled:opacity-60"
                  >
                    {isTxPending ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Confirming in MetaMask...
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        Sign &amp; Submit On-Chain
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Submissions Review & Winner Selection */}
          <section className="bg-[#141416] border border-[#29292E] rounded-md p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#29292E] mb-5">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F5F5F5]">
                  Submissions ({sortedSubmissions.length})
                </h3>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {isCreator
                    ? 'Inspect deliverables and select one winner to trigger the smart contract payout.'
                    : 'All on-chain entries submitted to this challenge.'}
                </p>
              </div>
              {isCreator && (
                <span className="font-mono text-xs text-[#FF7A1A]">CREATOR CONTROLS</span>
              )}
            </div>

            {sortedSubmissions.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-[#29292E] rounded text-xs text-[#A1A1AA]">
                No on-chain submissions recorded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sortedSubmissions.map((sub) => {
                  const isWinner = sub.status === SubmissionStatus.Winner;
                  return (
                    <div
                      key={sub.id}
                      className={`flex flex-col justify-between p-4 rounded border ${
                        isWinner
                          ? 'bg-emerald-500/5 border-emerald-500/40'
                          : 'bg-[#0B0B0D] border-[#29292E]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="font-mono text-xs text-[#A1A1AA]">
                            {formatAddress(sub.contributorAddress)}
                            {sub.onchainSubmissionId !== null && ` · #${sub.onchainSubmissionId}`}
                          </span>
                          <SubmissionStatusLabel status={sub.status} />
                        </div>

                        <h4 className="font-display text-sm font-semibold text-[#F5F5F5] mb-2">
                          {sub.title}
                        </h4>
                        <p className="text-xs text-[#A1A1AA] leading-relaxed mb-4">
                          {sub.explanation}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-[#29292E] space-y-3">
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {isSafeExternalUrl(sub.evidenceUrl) && (
                            <a
                              href={sub.evidenceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#FF7A1A] hover:underline"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Evidence
                            </a>
                          )}
                          {isSafeExternalUrl(sub.githubUrl) && (
                            <a
                              href={sub.githubUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#F5F5F5] hover:text-[#FF7A1A]"
                            >
                              <GitBranch className="w-3.5 h-3.5" />
                              GitHub
                            </a>
                          )}
                          <a
                            href={getEtherscanTxUrl(sub.txHash)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[#A1A1AA] hover:text-[#F5F5F5]"
                          >
                            Tx
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-[#A1A1AA]">
                            {formatDateTime(sub.submittedAt)}
                          </span>

                          {canSelectWinner && sub.onchainSubmissionId !== null && (
                            <button
                              type="button"
                              onClick={() => setCandidateWinner(sub)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap"
                            >
                              <Trophy className="w-3.5 h-3.5" />
                              Select Winner
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Escrow Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-[#141416] border border-[#29292E] rounded-md p-5 space-y-5">
            <div>
              <span className="text-xs text-[#A1A1AA] block mb-1">
                Escrowed Bounty Reward
              </span>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#FF7A1A]">
                {formatTokenAmount(bounty.rewardAmount, bounty.tokenSymbol)}
              </div>
            </div>

            <div className="pt-4 border-t border-[#29292E] space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Time Remaining</span>
                <CountdownTimer deadline={bounty.deadline} />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Submission Deadline</span>
                <span className="font-mono tabular-nums text-[#F5F5F5]">
                  {formatDateTime(bounty.deadline)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Review Period Ends</span>
                <span className="font-mono tabular-nums text-[#F5F5F5]">
                  {formatDateTime(bounty.reviewDeadline)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Submissions</span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#F5F5F5]">
                  <Users className="w-3.5 h-3.5 text-[#A1A1AA]" />
                  {submissions.length}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Creator</span>
                <a
                  href={getEtherscanAddressUrl(bounty.creatorAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[#F5F5F5] hover:text-[#FF7A1A]"
                >
                  {formatAddress(bounty.creatorAddress)}
                  {isCreator && ' (You)'}
                </a>
              </div>
            </div>

            {canRefund && (
              <button
                type="button"
                onClick={() => setConfirmRefundOpen(true)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#FF7A1A]" />
                Refund Expired Escrow
              </button>
            )}
          </div>

          {bountyTxs.length > 0 && (
            <div className="bg-[#141416] border border-[#29292E] rounded-md p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#F5F5F5]">
                Bounty On-Chain History
              </h3>
              <div className="divide-y divide-[#29292E] text-xs">
                {bountyTxs.map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[#F5F5F5] font-medium">{tx.type}</div>
                      <div className="font-mono text-[11px] text-[#A1A1AA]">
                        {formatDateTime(tx.createdAt)}
                      </div>
                    </div>
                    <a
                      href={getEtherscanTxUrl(tx.txHash)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#FF7A1A] hover:underline"
                    >
                      {formatAddress(tx.txHash, 6, 4)}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Confirm Winner Selection Modal */}
      <ConfirmModal
        isOpen={Boolean(candidateWinner)}
        isBusy={isTxPending}
        title="Confirm On-Chain Winner Payout"
        message="Are you sure you want to select this contributor as the winner? This will invoke selectWinner() on Sepolia and transfer the escrowed reward."
        confirmLabel="Select Winner & Release Reward"
        cancelLabel="Cancel"
        details={
          candidateWinner && (
            <div className="space-y-1.5">
              <div className="flex justify-between gap-2">
                <span>Submission</span>
                <span className="text-[#F5F5F5] font-medium truncate max-w-[230px]">
                  {candidateWinner.title}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Recipient</span>
                <span className="font-mono text-[#F5F5F5]">
                  {formatAddress(candidateWinner.contributorAddress)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>On-Chain Transfer</span>
                <span className="font-mono text-[#FF7A1A] font-semibold">
                  {formatTokenAmount(bounty.rewardAmount, bounty.tokenSymbol)}
                </span>
              </div>
            </div>
          )
        }
        onConfirm={() => void handleConfirmWinner()}
        onCancel={() => setCandidateWinner(null)}
      />

      {/* Confirm Refund Modal */}
      <ConfirmModal
        isOpen={confirmRefundOpen}
        isBusy={isTxPending}
        title="Refund Expired Bounty Escrow"
        message="This will execute refundExpiredBounty() on Sepolia and return the escrowed reward to your creator wallet."
        confirmLabel="Confirm Refund in MetaMask"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmRefund()}
        onCancel={() => setConfirmRefundOpen(false)}
      />
    </div>
  );
};
