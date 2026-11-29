import { getSupabaseClient } from './supabaseClient';
import {
  Bounty,
  BountyCategory,
  BountyStatus,
  PlatformConfigStatus,
  Submission,
  SubmissionStatus,
  TransactionRecord,
  TransactionStatus,
  TransactionType,
} from '../../types/bounty';

interface RawBountyRow {
  id: string;
  onchain_bounty_id: number | null;
  title: string;
  short_description: string;
  description: string;
  category: BountyCategory;
  creator_address: string;
  reward_wei: string;
  reward_eth: number;
  duration_hours: number;
  deadline: string;
  review_deadline: string;
  content_hash: string;
  creation_tx_hash: string;
  status: string;
  winner_address: string | null;
  winner_submission_id: string | null;
  created_at: string;
  submissions?: Array<{ id: string; contributor_address: string; status: string }>;
}

interface RawSubmissionRow {
  id: string;
  bounty_id: string;
  onchain_bounty_id: number;
  onchain_submission_id: number | null;
  contributor_address: string;
  title: string;
  explanation: string;
  evidence_url: string;
  github_url: string | null;
  additional_links: string[] | null;
  content_hash: string;
  tx_hash: string;
  status: string;
  created_at: string;
}

interface RawTransactionRow {
  id: string;
  bounty_id: string | null;
  onchain_bounty_id: number | null;
  bounty_title: string;
  tx_type: string;
  amount_eth: number;
  sender_address: string;
  recipient_address: string;
  tx_hash: string;
  status: string;
  block_number: number | null;
  created_at: string;
}

function parseDescriptionPayload(rawDesc: string): {
  body: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  tokenAddress: string;
  tokenSymbol: string;
  tokenDecimals: number;
} {
  try {
    const parsed = JSON.parse(rawDesc) as {
      body?: string;
      deliverables?: string[];
      acceptanceCriteria?: string[];
      tokenAddress?: string;
      tokenSymbol?: string;
      tokenDecimals?: number;
    };
    if (typeof parsed.body === 'string') {
      return {
        body: parsed.body,
        deliverables: Array.isArray(parsed.deliverables) ? parsed.deliverables : [],
        acceptanceCriteria: Array.isArray(parsed.acceptanceCriteria)
          ? parsed.acceptanceCriteria
          : [],
        tokenAddress:
          typeof parsed.tokenAddress === 'string' && parsed.tokenAddress
            ? parsed.tokenAddress
            : '0x0000000000000000000000000000000000000000',
        tokenSymbol:
          typeof parsed.tokenSymbol === 'string' && parsed.tokenSymbol.trim()
            ? parsed.tokenSymbol.trim()
            : 'ETH',
        tokenDecimals:
          typeof parsed.tokenDecimals === 'number' && Number.isFinite(parsed.tokenDecimals)
            ? parsed.tokenDecimals
            : 18,
      };
    }
  } catch {
    // Plain text fallback
  }
  return {
    body: rawDesc,
    deliverables: [],
    acceptanceCriteria: [],
    tokenAddress: '0x0000000000000000000000000000000000000000',
    tokenSymbol: 'ETH',
    tokenDecimals: 18,
  };
}

function mapBountyRow(row: RawBountyRow): Bounty {
  const details = parseDescriptionPayload(row.description);
  return {
    id: row.id,
    onchainBountyId: row.onchain_bounty_id,
    title: row.title,
    shortDescription: row.short_description,
    description: details.body,
    category: row.category,
    creatorAddress: row.creator_address,
    rewardWei: row.reward_wei,
    rewardAmount: Number(row.reward_eth),
    tokenAddress: details.tokenAddress,
    tokenSymbol: details.tokenSymbol,
    tokenDecimals: details.tokenDecimals,
    durationHours: row.duration_hours,
    createdAt: row.created_at,
    deadline: row.deadline,
    reviewDeadline: row.review_deadline,
    status: row.status as BountyStatus,
    deliverables: details.deliverables,
    acceptanceCriteria: details.acceptanceCriteria,
    contentHash: row.content_hash,
    creationTxHash: row.creation_tx_hash,
    submissionCount: Array.isArray(row.submissions) ? row.submissions.length : 0,
    winnerAddress: row.winner_address,
    winnerSubmissionId: row.winner_submission_id,
  };
}

function mapSubmissionRow(row: RawSubmissionRow): Submission {
  return {
    id: row.id,
    bountyId: row.bounty_id,
    onchainBountyId: row.onchain_bounty_id,
    onchainSubmissionId: row.onchain_submission_id,
    contributorAddress: row.contributor_address,
    title: row.title,
    explanation: row.explanation,
    evidenceUrl: row.evidence_url,
    githubUrl: row.github_url,
    additionalLinks: Array.isArray(row.additional_links) ? row.additional_links : [],
    contentHash: row.content_hash,
    txHash: row.tx_hash,
    submittedAt: row.created_at,
    status: row.status as SubmissionStatus,
  };
}

function mapTransactionRow(row: RawTransactionRow): TransactionRecord {
  return {
    id: row.id,
    bountyId: row.bounty_id,
    onchainBountyId: row.onchain_bounty_id,
    bountyTitle: row.bounty_title,
    type: row.tx_type as TransactionType,
    amount: Number(row.amount_eth),
    senderAddress: row.sender_address,
    recipientAddress: row.recipient_address,
    txHash: row.tx_hash,
    createdAt: row.created_at,
    status: row.status as TransactionStatus,
    blockNumber: row.block_number,
  };
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const apiService = {
  async getConfigStatus(): Promise<PlatformConfigStatus> {
    const res = await fetch('/api/config/status');
    return handleJson<PlatformConfigStatus>(res);
  },

  async requestAuthNonce(address: string): Promise<{
    nonce: string;
    message: string;
    expiresAt: string;
  }> {
    const res = await fetch('/api/auth/nonce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    });
    return handleJson(res);
  },

  async verifyWalletSignature(params: {
    address: string;
    nonce: string;
    message: string;
    signature: string;
  }): Promise<{ token: string; address: string; expiresInSeconds: number }> {
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return handleJson(res);
  },

  async fetchBounties(): Promise<{ bounties: Bounty[]; configured: boolean }> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('bounties')
        .select('*, submissions ( id, contributor_address, status )')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return {
          bounties: (data as RawBountyRow[]).map(mapBountyRow),
          configured: true,
        };
      }
    }

    const res = await fetch('/api/bounties');
    const data = await handleJson<{ bounties: RawBountyRow[]; configured: boolean }>(res);
    return {
      bounties: data.bounties.map(mapBountyRow),
      configured: data.configured,
    };
  },

  async fetchBountyDetail(id: string): Promise<{
    bounty: Bounty;
    submissions: Submission[];
    transactions: TransactionRecord[];
  } | null> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data: bountyData, error: bErr } = await supabase
        .from('bounties')
        .select('*, submissions ( id, contributor_address, status )')
        .eq('id', id)
        .maybeSingle();

      if (!bErr && bountyData) {
        const [{ data: subsData }, { data: txsData }] = await Promise.all([
          supabase
            .from('submissions')
            .select('*')
            .eq('bounty_id', id)
            .order('created_at', { ascending: false }),
          supabase
            .from('transactions')
            .select('*')
            .eq('bounty_id', id)
            .order('created_at', { ascending: false }),
        ]);

        return {
          bounty: mapBountyRow(bountyData as RawBountyRow),
          submissions: ((subsData ?? []) as RawSubmissionRow[]).map(mapSubmissionRow),
          transactions: ((txsData ?? []) as RawTransactionRow[]).map(mapTransactionRow),
        };
      }
    }

    const res = await fetch(`/api/bounties/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    const data = await handleJson<{
      bounty: RawBountyRow;
      submissions: RawSubmissionRow[];
      transactions: RawTransactionRow[];
    }>(res);
    return {
      bounty: mapBountyRow(data.bounty),
      submissions: data.submissions.map(mapSubmissionRow),
      transactions: data.transactions.map(mapTransactionRow),
    };
  },

  async fetchMySubmissions(address: string): Promise<Submission[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('submissions')
        .select('*')
        .eq('contributor_address', address.toLowerCase())
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return (data as RawSubmissionRow[]).map(mapSubmissionRow);
      }
    }

    const res = await fetch(
      `/api/submissions/by-wallet/${encodeURIComponent(address)}`
    );
    const data = await handleJson<{ submissions: RawSubmissionRow[] }>(res);
    return data.submissions.map(mapSubmissionRow);
  },

  async fetchTransactions(address?: string | null): Promise<TransactionRecord[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase
        .from('transactions')
        .select('*')
        .order('created_at', { ascending: false });

      if (address) {
        const normalized = address.toLowerCase();
        query = query.or(`sender_address.eq.${normalized},recipient_address.eq.${normalized}`);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        return (data as RawTransactionRow[]).map(mapTransactionRow);
      }
    }

    const url = address
      ? `/api/transactions?address=${encodeURIComponent(address)}`
      : '/api/transactions';
    const res = await fetch(url);
    const data = await handleJson<{ transactions: RawTransactionRow[] }>(res);
    return data.transactions.map(mapTransactionRow);
  },

  async trackPendingTransaction(
    token: string,
    payload: {
      bountyId?: string;
      onchainBountyId?: number;
      bountyTitle: string;
      txType: TransactionType;
      amountEth: number;
      recipientAddress: string;
      txHash: string;
    }
  ): Promise<void> {
    await fetch('/api/transactions/pending', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  },

  async createBountyMetadata(
    token: string,
    payload: {
      title: string;
      shortDescription: string;
      description: string;
      category: BountyCategory;
      deliverables: string[];
      acceptanceCriteria: string[];
      durationHours: number;
      creationTxHash: string;
      contentHash: string;
    }
  ): Promise<Bounty> {
    const res = await fetch('/api/bounties', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ bounty: RawBountyRow }>(res);
    return mapBountyRow(data.bounty);
  },

  async createSubmissionMetadata(
    token: string,
    payload: {
      bountyId: string;
      title: string;
      explanation: string;
      evidenceUrl: string;
      githubUrl?: string;
      additionalLinks?: string[];
      contentHash: string;
      txHash: string;
    }
  ): Promise<Submission> {
    const res = await fetch('/api/submissions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await handleJson<{ submission: RawSubmissionRow }>(res);
    return mapSubmissionRow(data.submission);
  },

  async finalizeWinner(
    token: string,
    bountyId: string,
    payload: { submissionId: string; txHash: string }
  ): Promise<void> {
    const res = await fetch(`/api/bounties/${encodeURIComponent(bountyId)}/winner`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    await handleJson(res);
  },

  async finalizeRefund(
    token: string,
    bountyId: string,
    payload: { txHash: string }
  ): Promise<void> {
    const res = await fetch(`/api/bounties/${encodeURIComponent(bountyId)}/refund`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    await handleJson(res);
  },
};
