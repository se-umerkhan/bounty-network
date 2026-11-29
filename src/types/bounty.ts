export enum BountyCategory {
  SmartContracts = 'Smart Contracts',
  DAppDevelopment = 'dApp Development',
  Web3Design = 'Web3 Design',
  SecurityAudits = 'Security Audits',
  AgenticWalletsAndMCP = 'Agentic Wallets & MCP',
}

export const BOUNTY_CATEGORIES: readonly BountyCategory[] = [
  BountyCategory.SmartContracts,
  BountyCategory.DAppDevelopment,
  BountyCategory.Web3Design,
  BountyCategory.SecurityAudits,
  BountyCategory.AgenticWalletsAndMCP,
] as const;

export enum BountyStatus {
  Funded = 'Funded',
  Active = 'Active',
  UnderReview = 'UnderReview',
  Completed = 'Completed',
  Expired = 'Expired',
  Refunded = 'Refunded',
}

export enum SubmissionStatus {
  Submitted = 'Submitted',
  Winner = 'Winner',
  NotSelected = 'NotSelected',
}

export enum TransactionType {
  BountyFunding = 'BountyFunding',
  Submission = 'Submission',
  RewardPayout = 'RewardPayout',
  Refund = 'Refund',
}

export enum TransactionStatus {
  Pending = 'Pending',
  Confirmed = 'Confirmed',
  Failed = 'Failed',
}

export interface Bounty {
  id: string;
  onchainBountyId: number | null;
  title: string;
  shortDescription: string;
  description: string;
  category: BountyCategory;
  creatorAddress: string;
  rewardWei: string;
  rewardAmount: number;
  tokenAddress: string;
  tokenSymbol: string;
  tokenDecimals: number;
  durationHours: number;
  createdAt: string;
  deadline: string;
  reviewDeadline: string;
  status: BountyStatus;
  deliverables: string[];
  acceptanceCriteria: string[];
  contentHash: string;
  creationTxHash: string;
  submissionCount: number;
  winnerAddress: string | null;
  winnerSubmissionId: string | null;
}

export interface Submission {
  id: string;
  bountyId: string;
  onchainBountyId: number;
  onchainSubmissionId: number | null;
  contributorAddress: string;
  title: string;
  explanation: string;
  evidenceUrl: string;
  githubUrl?: string | null;
  additionalLinks: string[];
  contentHash: string;
  txHash: string;
  submittedAt: string;
  status: SubmissionStatus;
}

export interface TransactionRecord {
  id: string;
  bountyId: string | null;
  onchainBountyId: number | null;
  bountyTitle: string;
  type: TransactionType;
  amount: number;
  tokenSymbol?: string;
  senderAddress: string;
  recipientAddress: string;
  txHash: string;
  createdAt: string;
  status: TransactionStatus;
  blockNumber: number | null;
}

export interface WalletState {
  isMetaMaskInstalled: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  address: `0x${string}` | null;
  chainId: number | null;
  isSepolia: boolean;
  balanceEth: string | null;
  authToken: string | null; // Kept strictly in React memory
  isAuthenticating: boolean;
}

export interface PlatformConfigStatus {
  supabaseConfigured: boolean;
  supabaseSchemaReady?: boolean;
  contractConfigured: boolean;
  rpcConfigured: boolean;
  contractAddress: string | null;
  sepoliaChainId: number;
}
