
# Bounty Network
**A decentralized, multi-token escrow bounty protocol built on Ethereum for rapid Web3 task execution.**


## Overview

**Bounty Network** eliminates payment friction and counterparty risk in short-turnaround Web3 development. Task creators lock rewards in native **ETH** or **ERC-20 tokens** (`USDC`, `USDT`, `LINK`, `WETH`, or any custom ERC-20 address) inside a non-custodial Solidity escrow vault with strict 48-hour deadlines. Builders submit verifiable deliverables on-chain and receive instant, trustless payouts upon approval.

![Demo Screenshot](demo-bc.png)

---

## Core Capabilities

* **Multi-Token Escrow Vault:** Native support for **ETH** and standard **ERC-20** assets via OpenZeppelin's `SafeERC20`, handling non-standard token return values (such as USDT) safely.
* **Automated Approval & Funding Flow:** Seamless two-step ERC-20 `approve()` and `createAndFundBounty()` execution directly through MetaMask.
* **Time-Boxed Escrow Enforcement:** Enforces strict submission windows (up to 48 hours) with creator-triggered winner payouts and trustless refunds for expired, unfulfilled bounties.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Smart Contracts** | Solidity `^0.8.24`, Hardhat, OpenZeppelin (`ReentrancyGuard`, `SafeERC20`, `IERC20`) |
| **Frontend UI** | React, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| **Web3 Client** | Ethers.js / Viem, MetaMask JSON-RPC Provider |
| **Database & API** | Supabase (PostgreSQL), Vercel Serverless Functions |

---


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
│   ├── services/       # Ethers/Viem contract adapters & Supabase client
│   └── utils/          # Token configs, formatters & chain helpers
├── supabase/           # Database schema & migrations
└── .env.example        # Environment variable template
