# Bounty Network — Setup, Contract Deployment & Run Guide

Bounty Network uses **MetaMask + viem** on **Ethereum Sepolia**, a **Solidity (`contracts/BountyNetworkEscrow.sol`)** escrow contract compiled and deployed with **Hardhat**, and an **Express** verification API on **Netlify Server** backed by **Netlify Database**.

> **Note:** No Supabase credentials or paid RPC key are needed. Netlify supplies the database connection and applies the checked-in migrations at deploy time. A deployed `BountyNetworkEscrow.sol` and `VITE_BOUNTY_CONTRACT_ADDRESS` are still needed for on-chain escrow funding.

---

## 1. Install Dependencies

```bash
bun install
```

---

## 2. Create `.env` and Set Up a Dedicated Sepolia Test Wallet

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

**Security best practices for deployment:**
1. Create a **brand-new, dedicated test wallet** in MetaMask (do **not** use a wallet holding real mainnet funds).
2. Switch MetaMask to **Sepolia** (`Chain ID: 11155111`).
3. Export that test wallet's private key (MetaMask -> Account Details -> Show Private Key) and paste it into `DEPLOYER_PRIVATE_KEY` in `.env`.
   - **Never** prefix a private key with `VITE_`.
   - **Never** commit `.env` to Git (`.env` is already in `.gitignore`).

---

## 3. Get Free Sepolia Test ETH

Send free Sepolia test ETH to your deployer wallet address using any Sepolia faucet (you only need ~0.05–0.1 Sepolia ETH to deploy and test bounties):
- Google Cloud Web3 Faucet (Ethereum Sepolia)
- Alchemy Sepolia Faucet
- PoW Sepolia Faucet (`sepolia-faucet.pk910.de`)

Verify your balance in MetaMask on the **Sepolia** network before deploying.

---

## 4. Compile, Test & Deploy `BountyNetworkEscrow.sol`

1. **Compile the Solidity contract:**
   ```bash
   npm run contracts:compile
   ```
2. **Run automated contract tests:**
   ```bash
   npm run contracts:test
   ```
3. **Deploy to Ethereum Sepolia:**
   ```bash
   npm run contracts:deploy
   ```
4. Look at the terminal output after deployment completes:
   ```text
   BountyNetworkEscrow deployed at: 0xYourDeployedContractAddress
   Contract on Sepolia Etherscan: https://sepolia.etherscan.io/address/0xYourDeployedContractAddress
   ```
5. Copy that deployed address into `.env`:
   ```env
   VITE_BOUNTY_CONTRACT_ADDRESS=0xYourDeployedContractAddress
   ```
   *(Optional)* Set `SEPOLIA_RPC_URL` / `VITE_SEPOLIA_RPC_URL` if you want to use a custom RPC provider.

---

## 5. Restart & Test Bounty Funding

1. Use Node.js 24 and Netlify CLI 27.17 or newer. From a checkout linked to the Netlify project, start Vite and Express together:
   ```bash
   netlify db migrations apply
   bun run dev
   ```
   The first command prepares your local database. Open the frontend at `http://localhost:5173`. Vite proxies `/api` to Netlify Dev on port 8889. Check `http://localhost:8889/api/config/status` for `databaseReady: true`.
2. Open the app, click **Connect Wallet**, and make sure MetaMask is on **Sepolia**.
3. Go to **Create Bounty**, enter a title, summary, description, deliverables, acceptance criteria, reward (e.g., `0.01` Sepolia ETH), and duration (`6`, `12`, `24`, or `48` hours).
4. Click **Review Transaction Summary**, then **Confirm & Fund in MetaMask**.
5. Sign the wallet verification prompt, approve the Sepolia escrow transaction in MetaMask, wait for Sepolia confirmation, and open the **Sepolia Etherscan** link to inspect your live transaction.

Netlify Database starts empty. Records from an existing Supabase project are not imported automatically; the old SQL is kept as a reference for a separate data migration.

