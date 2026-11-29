
# Bounty Network

**A decentralized, multi-token escrow bounty protocol built on Ethereum for rapid Web3 task execution.**




<!-- Uncomment the line below once demo.png is added to the repository root -->
<!-- ![Bounty Network Preview](./demo.png) -->

---

## Overview

**Bounty Network** eliminates payment friction and counterparty risk in short-turnaround Web3 development. Task creators lock rewards in native **ETH** or **ERC-20 tokens** (`USDC`, `USDT`, `LINK`, `WETH`, or any custom ERC-20 address) inside a non-custodial Solidity escrow vault with strict 48-hour deadlines. Builders submit verifiable deliverables on-chain and receive instant, trustless payouts upon approval.

---

## Core Capabilities

* **Multi-Token Escrow Vault:** Native support for **ETH** and standard **ERC-20** assets via OpenZeppelin's `SafeERC20`, handling non-standard token return values (such as USDT) safely.
* **Automated Approval & Funding Flow:** Seamless two-step ERC-20 `approve()` and `createAndFundBounty()` execution directly through MetaMask.
* **Live Multi-Currency Balance Viewer:** Real-time parallel RPC reads (`balanceOf`) displaying the connected wallet's live balances across all supported Ethereum assets.
* **Time-Boxed Escrow Enforcement:** Enforces strict submission windows (up to 48 hours) with creator-triggered winner payouts and trustless refunds for expired, unfulfilled bounties.
* **Hybrid On-Chain + Off-Chain Indexing:** Combines immutable Solidity state transitions with PostgreSQL metadata indexing for search, category filtering, and submission tracking.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Smart Contracts** | Solidity `^0.8.24`, Hardhat, OpenZeppelin (`ReentrancyGuard`, `SafeERC20`, `IERC20`) |
| **Frontend UI** | React, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| **Web3 Client** | Ethers.js / Viem, MetaMask JSON-RPC Provider |
| **Database & API** | Netlify Database (PostgreSQL), Drizzle ORM, Express on Netlify Server |

---

## Smart Contract Architecture

The escrow lifecycle is governed by `contracts/BountyNetworkMultiTokenEscrow.sol`:

1. **`createAndFundBounty(...)`** — Locks native `ETH` (`msg.value`) or transfers `ERC-20` tokens into the contract vault and registers the deadline and metadata hash on-chain.
2. **`submitWork(...)`** — Records a builder's submission URI/proof on-chain while preventing creators from submitting to their own bounties.
3. **`selectWinner(...)`** — Releases 100% of the escrowed reward directly from the contract vault to the chosen contributor's wallet.
4. **`refundExpiredBounty(...)`** — Allows the creator to reclaim locked funds if the deadline expires with zero approved submissions.

> **Security Safeguards:** Protected against reentrancy attacks via `nonReentrant` modifiers and checks-effects-interactions state ordering.

---

## Repository Structure

```text
bounty-network/
├── contracts/          # Solidity multi-token escrow smart contracts
├── scripts/            # Hardhat deployment & verification scripts
├── test/               # Smart contract unit tests
├── src/
│   ├── hooks/          # Custom Web3 wallet, balance & contract hooks
│   ├── pages/          # Overview, Explore, Create Bounty, Workspace & Setup Guide
│   ├── services/       # Contract adapters and same-origin API client
│   └── utils/          # Token configs, formatters & chain helpers
├── db/                 # Drizzle database schema and client
├── netlify/            # Express server entry point and database migrations
├── supabase/           # Legacy schema reference (not used by Netlify)
└── .env.example        # Environment variable template
