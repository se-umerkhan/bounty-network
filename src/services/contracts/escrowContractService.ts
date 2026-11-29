import {
  decodeEventLog,
  formatEther,
  formatUnits,
  isAddress,
  keccak256,
  parseUnits,
  stringToHex,
  zeroAddress,
} from 'viem';
import { BOUNTY_ESCROW_ABI, ERC20_ABI } from '../../contracts/bountyEscrowAbi';
import {
  hasValidContractAddress,
  NATIVE_ETH_ADDRESS,
  SEPOLIA_CHAIN,
  SEPOLIA_CHAIN_ID,
  SEPOLIA_SUPPORTED_TOKENS,
} from '../../config/network';
import {
  createMetaMaskWalletClient,
  createSepoliaPublicClient,
  metamaskService,
} from '../wallet/metamaskService';

export interface OnChainSummary {
  totalEscrowedEth: number;
}

export interface Erc20TokenInfo {
  address: `0x${string}`;
  symbol: string;
  decimals: number;
  isNative: boolean;
  balanceFormatted: string | null;
}

export interface TokenBalanceSnapshot {
  address: `0x${string}`;
  symbol: string;
  name: string;
  decimals: number;
  isNative: boolean;
  balanceDisplay: string;
}

function formatWalletTokenBalance(rawBalance: bigint, decimals: number): string {
  if (rawBalance === 0n) return '0';
  const asNum = Number(formatUnits(rawBalance, decimals));
  if (!Number.isFinite(asNum) || asNum === 0) return '0';
  if (asNum < 0.0001) return '<0.0001';
  return asNum.toFixed(4).replace(/\.?0+$/, '');
}

async function assertReadyForSepoliaWrite(contractAddress: string): Promise<`0x${string}`> {
  if (!hasValidContractAddress(contractAddress)) {
    throw new Error(
      'Escrow smart contract address is not configured. Deploy the escrow contract and set VITE_BOUNTY_CONTRACT_ADDRESS.'
    );
  }
  const activeChainId = await metamaskService.getChainId();
  if (activeChainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(
      `MetaMask is connected to Chain ${activeChainId ?? 'unknown'}. Switch to Ethereum Sepolia (${SEPOLIA_CHAIN_ID}) first.`
    );
  }
  return contractAddress;
}

export const escrowContractService = {
  async readContractSummary(contractAddress: string | null): Promise<OnChainSummary | null> {
    if (!hasValidContractAddress(contractAddress)) return null;
    const publicClient = createSepoliaPublicClient();
    if (!publicClient) return null;

    try {
      const balanceWei = await publicClient.getBalance({ address: contractAddress });
      return {
        totalEscrowedEth: Number(formatEther(balanceWei)),
      };
    } catch {
      return null;
    }
  },

  async readSupportedTokenBalances(
    ownerAddress?: string | null
  ): Promise<TokenBalanceSnapshot[]> {
    const publicClient = createSepoliaPublicClient();
    if (!ownerAddress || !isAddress(ownerAddress) || !publicClient) {
      return SEPOLIA_SUPPORTED_TOKENS.map((t) => ({
        address: t.address,
        symbol: t.symbol,
        name: t.name,
        decimals: t.decimals,
        isNative: t.isNative,
        balanceDisplay: '0',
      }));
    }

    const results = await Promise.all(
      SEPOLIA_SUPPORTED_TOKENS.map(async (token) => {
        try {
          const rawBal = token.isNative
            ? await publicClient.getBalance({ address: ownerAddress })
            : await publicClient.readContract({
                address: token.address,
                abi: ERC20_ABI,
                functionName: 'balanceOf',
                args: [ownerAddress],
              });
          return {
            address: token.address,
            symbol: token.symbol,
            name: token.name,
            decimals: token.decimals,
            isNative: token.isNative,
            balanceDisplay: formatWalletTokenBalance(rawBal, token.decimals),
          };
        } catch {
          return {
            address: token.address,
            symbol: token.symbol,
            name: token.name,
            decimals: token.decimals,
            isNative: token.isNative,
            balanceDisplay: '0',
          };
        }
      })
    );

    return results;
  },

  async readTokenInfo(
    tokenAddress: string,
    ownerAddress?: string | null
  ): Promise<Erc20TokenInfo> {
    const publicClient = createSepoliaPublicClient();
    if (!publicClient) {
      throw new Error('Sepolia RPC or MetaMask provider is unavailable.');
    }

    const normalized = tokenAddress.trim();
    if (!isAddress(normalized)) {
      throw new Error('Enter a valid ERC-20 token contract address.');
    }

    if (normalized.toLowerCase() === NATIVE_ETH_ADDRESS.toLowerCase()) {
      let balanceFormatted: string | null = null;
      if (ownerAddress && isAddress(ownerAddress)) {
        const bal = await publicClient.getBalance({ address: ownerAddress }).catch(() => null);
        if (bal !== null) {
          balanceFormatted = Number(formatEther(bal)).toFixed(4);
        }
      }
      return {
        address: zeroAddress,
        symbol: 'ETH',
        decimals: 18,
        isNative: true,
        balanceFormatted,
      };
    }

    const code = await publicClient.getBytecode({ address: normalized }).catch(() => null);
    if (!code || code === '0x') {
      throw new Error('No smart contract exists at this address on Ethereum Sepolia.');
    }

    try {
      const [symbol, decimals] = await Promise.all([
        publicClient.readContract({
          address: normalized,
          abi: ERC20_ABI,
          functionName: 'symbol',
        }),
        publicClient.readContract({
          address: normalized,
          abi: ERC20_ABI,
          functionName: 'decimals',
        }),
      ]);

      let balanceFormatted: string | null = null;
      if (ownerAddress && isAddress(ownerAddress)) {
        const rawBal = await publicClient
          .readContract({
            address: normalized,
            abi: ERC20_ABI,
            functionName: 'balanceOf',
            args: [ownerAddress],
          })
          .catch(() => null);
        if (rawBal !== null) {
          const num = Number(formatUnits(rawBal, Number(decimals)));
          balanceFormatted = Number.isFinite(num)
            ? num.toFixed(Math.min(4, Number(decimals)))
            : formatUnits(rawBal, Number(decimals));
        }
      }

      return {
        address: normalized,
        symbol: String(symbol).trim() || 'TOKEN',
        decimals: Number(decimals),
        isNative: false,
        balanceFormatted,
      };
    } catch {
      throw new Error('Address does not implement standard ERC-20 symbol() and decimals() on Sepolia.');
    }
  },

  computeContentHash(payload: unknown): `0x${string}` {
    return keccak256(stringToHex(JSON.stringify(payload)));
  },

  async createAndFundBounty(params: {
    contractAddress: `0x${string}`;
    account: `0x${string}`;
    durationHours: number;
    tokenAddress?: string;
    tokenDecimals?: number;
    tokenSymbol?: string;
    rewardAmount: string;
    metadataRef: string;
    contentHash: `0x${string}`;
    onStep?: (step: 'approving' | 'funding') => void;
    onApprovalHash?: (txHash: `0x${string}`) => void;
    onHash?: (txHash: `0x${string}`) => void;
  }): Promise<{
    txHash: `0x${string}`;
    blockNumber: bigint;
    onchainBountyId: number | null;
    tokenAddress: `0x${string}`;
    rewardWei: string;
    deadlineIso: string;
    reviewDeadlineIso: string;
  }> {
    const validContract = await assertReadyForSepoliaWrite(params.contractAddress);
    const publicClient = createSepoliaPublicClient();
    if (!publicClient) {
      throw new Error('Sepolia RPC or MetaMask provider is unavailable.');
    }

    const durationHours = Math.trunc(params.durationHours);
    if (!Number.isFinite(durationHours) || durationHours < 1 || durationHours > 48) {
      throw new Error('Bounty duration must be between 1 and 48 hours.');
    }

    const tokenAddrRaw = (params.tokenAddress || NATIVE_ETH_ADDRESS).trim();
    if (!isAddress(tokenAddrRaw)) {
      throw new Error('Selected token contract address is invalid.');
    }
    const tokenAddr = tokenAddrRaw as `0x${string}`;
    const isNativeEth = tokenAddr.toLowerCase() === NATIVE_ETH_ADDRESS.toLowerCase();
    const decimals = isNativeEth ? 18 : Number(params.tokenDecimals ?? 18);
    const symbolLabel = isNativeEth ? 'Sepolia ETH' : params.tokenSymbol || 'tokens';

    let amountUnits: bigint;
    try {
      amountUnits = parseUnits(params.rewardAmount, decimals);
    } catch {
      throw new Error(`Invalid bounty reward amount for ${symbolLabel}.`);
    }
    if (amountUnits <= 0n) {
      throw new Error(`Bounty reward must be greater than 0 ${symbolLabel}.`);
    }

    const bytecode = await publicClient.getBytecode({ address: validContract }).catch(() => null);
    if (bytecode !== null && (!bytecode || bytecode === '0x')) {
      throw new Error(
        `No contract code found at ${validContract} on Ethereum Sepolia. Verify VITE_BOUNTY_CONTRACT_ADDRESS.`
      );
    }

    const walletClient = createMetaMaskWalletClient(params.account);
    const durationSeconds = BigInt(durationHours * 3600);

    // ERC-20 flow: verify token balance & approve escrow contract before funding
    if (!isNativeEth) {
      const tokenBalance = await publicClient
        .readContract({
          address: tokenAddr,
          abi: ERC20_ABI,
          functionName: 'balanceOf',
          args: [params.account],
        })
        .catch(() => null);

      if (tokenBalance !== null && tokenBalance < amountUnits) {
        throw new Error(
          `Insufficient ${symbolLabel} balance in your MetaMask wallet (have ${formatUnits(tokenBalance, decimals)}, need ${params.rewardAmount}).`
        );
      }

      const currentAllowance = await publicClient
        .readContract({
          address: tokenAddr,
          abi: ERC20_ABI,
          functionName: 'allowance',
          args: [params.account, validContract],
        })
        .catch(() => 0n);

      if (currentAllowance < amountUnits) {
        params.onStep?.('approving');
        const approveTxHash = await walletClient.writeContract({
          address: tokenAddr,
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [validContract, amountUnits],
          account: params.account,
          chain: SEPOLIA_CHAIN,
        });
        params.onApprovalHash?.(approveTxHash);

        const approveReceipt = await publicClient.waitForTransactionReceipt({
          hash: approveTxHash,
        });
        if (approveReceipt.status !== 'success') {
          throw new Error(`${symbolLabel} approval transaction reverted on Sepolia.`);
        }
      }
    }

    params.onStep?.('funding');
    const txHash = await walletClient.writeContract({
      address: validContract,
      abi: BOUNTY_ESCROW_ABI,
      functionName: 'createAndFundBounty',
      args: [durationSeconds, tokenAddr, amountUnits, params.metadataRef, params.contentHash],
      value: isNativeEth ? amountUnits : 0n,
      account: params.account,
      chain: SEPOLIA_CHAIN,
    });

    params.onHash?.(txHash);

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== 'success') {
      throw new Error('Bounty creation transaction reverted on Sepolia.');
    }

    let onchainBountyId: number | null = null;
    let resolvedTokenAddress: `0x${string}` = tokenAddr;
    let rewardWei = amountUnits.toString();
    let deadlineIso = new Date(Date.now() + durationHours * 3600 * 1000).toISOString();
    let reviewDeadlineIso = new Date(
      Date.now() + (durationHours + 72) * 3600 * 1000
    ).toISOString();

    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== validContract.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({
          abi: BOUNTY_ESCROW_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === 'BountyCreated') {
          onchainBountyId = Number(decoded.args.bountyId);
          resolvedTokenAddress = decoded.args.token;
          rewardWei = decoded.args.reward.toString();
          deadlineIso = new Date(Number(decoded.args.deadline) * 1000).toISOString();
          reviewDeadlineIso = new Date(Number(decoded.args.reviewDeadline) * 1000).toISOString();
          break;
        }
      } catch {
        // Ignore unrelated logs
      }
    }

    return {
      txHash,
      blockNumber: receipt.blockNumber,
      onchainBountyId,
      tokenAddress: resolvedTokenAddress,
      rewardWei,
      deadlineIso,
      reviewDeadlineIso,
    };
  },

  async submitWork(params: {
    contractAddress: `0x${string}`;
    account: `0x${string}`;
    onchainBountyId: number;
    submissionRef: string;
    contentHash: `0x${string}`;
    onHash?: (txHash: `0x${string}`) => void;
  }): Promise<{ txHash: `0x${string}`; blockNumber: bigint; onchainSubmissionId: number | null }> {
    const validContract = await assertReadyForSepoliaWrite(params.contractAddress);
    const publicClient = createSepoliaPublicClient();
    if (!publicClient) {
      throw new Error('Sepolia RPC or MetaMask provider is unavailable.');
    }

    const walletClient = createMetaMaskWalletClient(params.account);
    const txHash = await walletClient.writeContract({
      address: validContract,
      abi: BOUNTY_ESCROW_ABI,
      functionName: 'submitWork',
      args: [BigInt(params.onchainBountyId), params.submissionRef, params.contentHash],
      account: params.account,
      chain: SEPOLIA_CHAIN,
    });

    params.onHash?.(txHash);

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== 'success') {
      throw new Error('Submission transaction reverted on Sepolia.');
    }

    let onchainSubmissionId: number | null = null;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== validContract.toLowerCase()) continue;
      try {
        const decoded = decodeEventLog({
          abi: BOUNTY_ESCROW_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (decoded.eventName === 'SubmissionReceived') {
          onchainSubmissionId = Number(decoded.args.submissionId);
          break;
        }
      } catch {
        // Ignore
      }
    }

    return { txHash, blockNumber: receipt.blockNumber, onchainSubmissionId };
  },

  async selectWinner(params: {
    contractAddress: `0x${string}`;
    account: `0x${string}`;
    onchainBountyId: number;
    onchainSubmissionId: number;
    onHash?: (txHash: `0x${string}`) => void;
  }): Promise<{ txHash: `0x${string}`; blockNumber: bigint }> {
    const validContract = await assertReadyForSepoliaWrite(params.contractAddress);
    const publicClient = createSepoliaPublicClient();
    if (!publicClient) {
      throw new Error('Sepolia RPC or MetaMask provider is unavailable.');
    }

    const walletClient = createMetaMaskWalletClient(params.account);
    const txHash = await walletClient.writeContract({
      address: validContract,
      abi: BOUNTY_ESCROW_ABI,
      functionName: 'selectWinner',
      args: [BigInt(params.onchainBountyId), BigInt(params.onchainSubmissionId)],
      account: params.account,
      chain: SEPOLIA_CHAIN,
    });

    params.onHash?.(txHash);

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== 'success') {
      throw new Error('Winner selection transaction reverted on Sepolia.');
    }

    return { txHash, blockNumber: receipt.blockNumber };
  },

  async refundExpiredBounty(params: {
    contractAddress: `0x${string}`;
    account: `0x${string}`;
    onchainBountyId: number;
    onHash?: (txHash: `0x${string}`) => void;
  }): Promise<{ txHash: `0x${string}`; blockNumber: bigint }> {
    const validContract = await assertReadyForSepoliaWrite(params.contractAddress);
    const publicClient = createSepoliaPublicClient();
    if (!publicClient) {
      throw new Error('Sepolia RPC or MetaMask provider is unavailable.');
    }

    const walletClient = createMetaMaskWalletClient(params.account);
    const txHash = await walletClient.writeContract({
      address: validContract,
      abi: BOUNTY_ESCROW_ABI,
      functionName: 'refundExpiredBounty',
      args: [BigInt(params.onchainBountyId)],
      account: params.account,
      chain: SEPOLIA_CHAIN,
    });

    params.onHash?.(txHash);

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== 'success') {
      throw new Error('Refund transaction reverted on Sepolia.');
    }

    return { txHash, blockNumber: receipt.blockNumber };
  },
};
