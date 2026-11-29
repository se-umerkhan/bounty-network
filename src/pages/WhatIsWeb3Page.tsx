import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Blocks,
  BookOpen,
  Coins,
  Compass,
  Fuel,
  Globe2,
  ShieldCheck,
} from 'lucide-react';

interface ConceptSection {
  number: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  paragraphs: string[];
  highlights: { label: string; detail: string }[];
}

const WEB3_CONCEPTS: ConceptSection[] = [
  {
    number: '01',
    title: 'What is a Blockchain?',
    subtitle: 'A shared, tamper-proof ledger verified by thousands of computers',
    icon: Blocks,
    paragraphs: [
      'A blockchain is a public digital ledger maintained across thousands of independent computers (nodes) around the world rather than inside one company’s private database. Transactions are grouped into blocks, cryptographically linked together in chronological order, and locked so past records cannot be silently altered.',
      'On Ethereum, developers can also deploy Smart Contracts—small programs that live directly on-chain and execute automatically according to transparent rules. Bounty Network uses a Sepolia smart contract as a neutral escrow vault: funds only move when a contributor submits valid work and the bounty creator selects the winner, or after an expired review window.',
    ],
    highlights: [
      {
        label: 'No Central Intermediary',
        detail: 'Escrow rules are enforced by audited Solidity code, not a middleman holding your money.',
      },
      {
        label: 'Public Verification',
        detail: 'Every deposit, submission, payout, and refund is verifiable on Sepolia Etherscan.',
      },
    ],
  },
  {
    number: '02',
    title: 'Coins & Tokens (ETH vs. ERC-20)',
    subtitle: 'Multi-currency digital assets that power Ethereum applications',
    icon: Coins,
    paragraphs: [
      'Every blockchain network has a native coin used to secure the network and pay transaction fees. On Ethereum (and the Ethereum Sepolia test network), that native coin is Ether (ETH). You need ETH in your wallet whenever you interact with Ethereum.',
      'Alongside native ETH, Ethereum supports thousands of programmable tokens built using the ERC-20 standard—such as USDC, USDT, LINK, and WETH. Because Bounty Network uses a multi-token escrow contract, creators can fund challenges in native ETH or any Sepolia ERC-20 coin, and winners receive the exact coin locked in escrow.',
    ],
    highlights: [
      {
        label: 'Native Coin (ETH)',
        detail: 'Sent directly in one transaction to fund bounties and required on every wallet to pay gas.',
      },
      {
        label: 'ERC-20 Tokens (USDC, USDT, LINK, WETH)',
        detail: 'Smart-contract currencies that prompt a one-time allowance approval before locking into escrow.',
      },
    ],
  },
  {
    number: '03',
    title: 'What is a Gas Fee?',
    subtitle: 'The small network fee paid to validators to process on-chain actions',
    icon: Fuel,
    paragraphs: [
      'Every write operation on Ethereum—such as funding a bounty, recording a submission hash, approving an ERC-20 token, or releasing a payout—requires computation and storage across the global network. A gas fee is the small amount of ETH paid to network validators who verify and include your transaction in a block.',
      'Simple actions like signing a free login message ("Verify Ownership") happen off-chain and cost 0 gas. On Ethereum Sepolia Testnet, gas fees use free test ETH from public faucets so you can test every workflow safely without spending real money.',
    ],
    highlights: [
      {
        label: 'Paid in ETH Only',
        detail: 'Even when paying a bounty reward in USDC or LINK, the tiny transaction gas fee is always paid in ETH.',
      },
      {
        label: 'Dynamic Network Pricing',
        detail: 'Gas fees rise when the network is busy and drop when traffic is light; MetaMask previews the fee before you confirm.',
      },
    ],
  },
  {
    number: '04',
    title: 'Why Web3?',
    subtitle: 'Direct ownership, borderless payouts, and programmable trust',
    icon: Globe2,
    paragraphs: [
      'Traditional freelance platforms require bank accounts, regional payment rails, multi-day settlement delays, and high platform commissions—and can freeze funds arbitrarily. Web3 replaces platform gatekeepers with cryptographic wallets and open protocols.',
      'With Web3, anyone anywhere in the world can connect a MetaMask wallet in seconds, verify ownership with a cryptographic signature, lock or earn rewards across multiple currencies, and settle payouts directly wallet-to-wallet with full transparency.',
    ],
    highlights: [
      {
        label: 'Instant Global Settlement',
        detail: 'Rewards move straight from smart contract escrow to the winner’s wallet in seconds, anywhere on Earth.',
      },
      {
        label: 'Self-Custody & Portability',
        detail: 'You control your funds and on-chain reputation with your own wallet—no centralized account lock-in.',
      },
    ],
  },
];

export const WhatIsWeb3Page: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-[#29292E]">
        <span className="text-xs font-mono text-[#FF7A1A] block mb-1">
          GUIDELINES · WEB3 FUNDAMENTALS
        </span>
        <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
          What is Web3?
        </h2>
        <p className="text-sm text-[#A1A1AA] mt-1 max-w-2xl leading-relaxed">
          A practical primer on blockchains, ETH and ERC-20 coins, gas fees, and why decentralized escrow powers open Web3 bounties.
        </p>
      </div>

      {/* Quick Overview Strip */}
      <div className="bg-[#141416] border border-[#29292E] rounded-md p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#FF7A1A] shrink-0 mt-0.5" />
          <div className="text-xs text-[#A1A1AA] leading-relaxed">
            <span className="text-[#F5F5F5] font-semibold block mb-0.5">
              Safe Sandbox Environment (Ethereum Sepolia)
            </span>
            Bounty Network currently operates on the Ethereum Sepolia testnet, meaning you can explore wallets, multi-currency escrow, and smart contract payouts using free test ETH and test tokens.
          </div>
        </div>
        <Link
          to="/setup"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5" />
          Open Setup Guide
        </Link>
      </div>

      {/* Concept Sections */}
      <div className="space-y-5">
        {WEB3_CONCEPTS.map((section) => {
          const Icon = section.icon;
          return (
            <section
              key={section.number}
              className="bg-[#141416] border border-[#29292E] rounded-md p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded bg-[#1B1B1F] border border-[#29292E] flex items-center justify-center shrink-0 text-[#FF7A1A]">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <span className="font-mono text-[11px] text-[#FF7A1A] block">
                    CONCEPT {section.number}
                  </span>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F5]">
                    {section.title}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">{section.subtitle}</p>
                </div>
              </div>

              <div className="space-y-3 text-sm text-[#A1A1AA] leading-relaxed">
                {section.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {section.highlights.map((item) => (
                  <div
                    key={item.label}
                    className="bg-[#0B0B0D] border border-[#29292E] rounded p-3.5 space-y-1"
                  >
                    <div className="text-xs font-semibold text-[#F5F5F5]">{item.label}</div>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Bottom Next-Step Strip */}
      <div className="bg-[#141416] border border-[#29292E] rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#F5F5F5]">
            Ready to try your first on-chain workflow?
          </h3>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Follow the 5-step Setup Guide to connect MetaMask or browse live bounties right away.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to="/setup"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#F5F5F5] bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] rounded transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#FF7A1A]" />
            Setup Guide
          </Link>
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
          >
            <Compass className="w-3.5 h-3.5" />
            Explore Bounties
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};
