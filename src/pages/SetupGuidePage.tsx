import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Coins,
  Compass,
  ExternalLink,
  Plus,
  Send,
  Wallet,
} from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';

interface GuideStep {
  step: number;
  title: string;
  summary: string;
  details: string[];
  icon: React.ComponentType<{ className?: string }>;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    step: 1,
    title: 'Create a MetaMask Wallet',
    summary: 'Install the MetaMask browser extension and secure your recovery phrase.',
    details: [
      'Download MetaMask from the official site or Chrome Web Store and pin the extension to your browser toolbar.',
      'Choose "Create a new wallet", set a strong password, and write down your Secret Recovery Phrase offline.',
      'Optional for testing both sides (Creator & Contributor): click your account icon in MetaMask and create a second account so one wallet can test both posting and submitting.',
    ],
    icon: Wallet,
  },
  {
    step: 2,
    title: 'Add Funds',
    summary: 'Fund your wallet with ETH to lock bounty rewards and cover network gas fees.',
    details: [
      'Every bounty reward and on-chain transaction requires ETH in your connected wallet.',
      'On Ethereum Sepolia Testnet, turn on "Show test networks" in MetaMask settings, switch to Sepolia, and claim free test ETH from a Sepolia faucet.',
      'If using a second MetaMask account to submit deliverables, keep a small amount of ETH (e.g., 0.01 ETH) in it for transaction gas.',
    ],
    icon: Coins,
  },
  {
    step: 3,
    title: 'Connect Your Wallet',
    summary: 'Link MetaMask from the top bar and switch to Ethereum Sepolia.',
    details: [
      'Click "Connect Wallet" in the top-right header and approve the MetaMask connection request.',
      'Confirm your active network is Ethereum Sepolia (Chain ID 11155111). If prompted, click "Switch to Sepolia".',
      'Need to change accounts later? Open your wallet dropdown in the header and click "Switch MetaMask Account".',
    ],
    icon: Compass,
  },
  {
    step: 4,
    title: 'Post or Enter a Bounty',
    summary: 'Launch a funded 6–48h escrow challenge or compete on an open build.',
    details: [
      'Creators: Click "+ Create Bounty", define deliverables and acceptance criteria, choose a 6–48 hour duration, and confirm the ETH escrow deposit in MetaMask.',
      'Contributors: Browse "Explore Bounties", verify wallet ownership with a free MetaMask signature, and submit your live deliverable URL and GitHub repository on-chain before the deadline.',
    ],
    icon: Send,
  },
  {
    step: 5,
    title: 'Review & Release Payout',
    summary: 'Evaluate submitted work and settle escrowed ETH straight to the winner.',
    details: [
      'Open your bounty from "My Bounties" to inspect every contributor’s technical notes, live links, and repositories.',
      'Click "Select Winner & Release Reward" on the best submission and confirm in MetaMask—the smart contract transfers 100% of the escrowed ETH directly to the winner’s wallet.',
      'If a challenge expires with no winning submission after the review window, creators can reclaim their escrowed ETH via "Refund Expired Bounty".',
    ],
    icon: Award,
  },
];

export const SetupGuidePage: React.FC = () => {
  const { wallet, connectWallet, switchToSepolia } = useBountyNetwork();
  const [activeStep, setActiveStep] = useState<number>(1);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);

  const toggleCompleted = (stepNumber: number) => {
    setCompletedSteps((prev) =>
      prev.includes(stepNumber) ? prev.filter((s) => s !== stepNumber) : [...prev, stepNumber]
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-[#29292E] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-[#FF7A1A] block mb-1">
            GUIDELINES · 5-STEP WORKFLOW
          </span>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
            Setup Guide
          </h2>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Everything you need to install MetaMask, fund your wallet, post bounties, and release on-chain payouts.
          </p>
        </div>

        <div className="text-xs font-mono text-[#A1A1AA] bg-[#141416] border border-[#29292E] px-3 py-2 rounded shrink-0">
          Progress:{' '}
          <span className="text-[#FF7A1A] font-semibold">
            {completedSteps.length} / {GUIDE_STEPS.length}
          </span>{' '}
          steps
        </div>
      </div>

      {/* Quick Step Selector Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {GUIDE_STEPS.map((item) => {
          const isActive = activeStep === item.step;
          const isDone = completedSteps.includes(item.step);
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => setActiveStep(item.step)}
              className={`p-3 rounded border text-left transition-colors ${
                isActive
                  ? 'bg-[#1B1B1F] border-[#FF7A1A]'
                  : 'bg-[#141416] border-[#29292E] hover:border-[#3F3F46]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="font-mono text-[11px] text-[#FF7A1A]">STEP 0{item.step}</span>
                {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              </div>
              <div className="text-xs font-medium text-[#F5F5F5] line-clamp-1">{item.title}</div>
            </button>
          );
        })}
      </div>

      {/* Interactive Step Cards */}
      <div className="space-y-4">
        {GUIDE_STEPS.map((item) => {
          const Icon = item.icon;
          const isExpanded = activeStep === item.step;
          const isDone = completedSteps.includes(item.step);

          return (
            <section
              key={item.step}
              className={`bg-[#141416] border rounded-md transition-colors ${
                isExpanded ? 'border-[#FF7A1A]/70' : 'border-[#29292E]'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveStep(item.step)}
                className="w-full p-5 flex items-start justify-between gap-4 text-left"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded flex items-center justify-center shrink-0 border ${
                      isExpanded
                        ? 'bg-[#FF7A1A]/15 border-[#FF7A1A]/50 text-[#FF7A1A]'
                        : 'bg-[#1B1B1F] border-[#29292E] text-[#A1A1AA]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#FF7A1A]">
                        Step {item.step}
                      </span>
                      {isDone && (
                        <span className="text-[11px] font-mono text-emerald-400">· Completed</span>
                      )}
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#F5F5F5] mt-0.5">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#A1A1AA] mt-1">{item.summary}</p>
                  </div>
                </div>
              </button>

              {isExpanded && (
                <div className="px-5 pb-5 pt-1 border-t border-[#29292E]/70 space-y-4">
                  <ul className="space-y-2.5 pt-3">
                    {item.details.map((detail, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-[#A1A1AA]">
                        <span className="font-mono text-xs text-[#FF7A1A] mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span className="leading-relaxed">{detail}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Contextual Actions per Step */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#29292E]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {item.step === 1 && (
                        <>
                          <a
                            href="https://metamask.io/download/"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
                          >
                            Download MetaMask
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href="https://chromewebstore.google.com/detail/metamask/nkbihfbeogaeaoehlefnkodbefgpgknn"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors"
                          >
                            Chrome Web Store
                            <ExternalLink className="w-3.5 h-3.5 text-[#FF7A1A]" />
                          </a>
                        </>
                      )}

                      {item.step === 3 && !wallet.isConnected && (
                        <button
                          type="button"
                          onClick={() => void connectWallet()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          Connect Wallet
                        </button>
                      )}

                      {item.step === 3 && wallet.isConnected && !wallet.isSepolia && (
                        <button
                          type="button"
                          onClick={() => void switchToSepolia()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#F59E0B] hover:bg-[#FBBF24] rounded transition-colors"
                        >
                          Switch to Sepolia
                        </button>
                      )}

                      {item.step === 4 && (
                        <>
                          <Link
                            to="/create"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Create Bounty
                          </Link>
                          <Link
                            to="/explore"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors"
                          >
                            Explore Bounties
                            <ArrowRight className="w-3.5 h-3.5 text-[#FF7A1A]" />
                          </Link>
                        </>
                      )}

                      {item.step === 5 && (
                        <Link
                          to="/my-bounties"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors"
                        >
                          Open My Bounties
                          <ArrowRight className="w-3.5 h-3.5 text-[#FF7A1A]" />
                        </Link>
                      )}
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={() => toggleCompleted(item.step)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                          isDone
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#0B0B0D] border-[#29292E] text-[#A1A1AA] hover:text-[#F5F5F5]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isDone ? 'Completed' : 'Mark Done'}
                      </button>

                      {item.step < GUIDE_STEPS.length && (
                        <button
                          type="button"
                          onClick={() => setActiveStep(item.step + 1)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#FF7A1A] hover:underline"
                        >
                          Next Step
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
