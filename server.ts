import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import {
  createPublicClient,
  decodeEventLog,
  formatUnits,
  http,
  isAddress,
  verifyMessage,
  zeroAddress,
} from 'viem';
import { sepolia } from 'viem/chains';
import { z } from 'zod';
import { BOUNTY_ESCROW_ABI, ERC20_ABI } from './src/contracts/bountyEscrowAbi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_ANON_KEY = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const SEPOLIA_RPC_URL = (process.env.SEPOLIA_RPC_URL || process.env.VITE_SEPOLIA_RPC_URL || '').trim();
const BOUNTY_CONTRACT_ADDRESS = (
  process.env.BOUNTY_CONTRACT_ADDRESS ||
  process.env.VITE_BOUNTY_CONTRACT_ADDRESS ||
  ''
).trim();

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const SUPABASE_KEY = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;

// Shared database client (works with publishable key + RLS or optional service role key)
const supabaseDb =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

// Optional service-role client (only needed if persisting auth_nonces in Postgres)
const supabaseAdmin =
  SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    Boolean(error.message && error.message.toLowerCase().includes('schema cache'))
  );
}

async function isSupabaseSchemaReady(): Promise<boolean> {
  if (!supabaseDb) return false;
  const { error } = await supabaseDb.from('bounties').select('id').limit(1);
  if (error && isMissingTableError(error)) return false;
  return !error;
}

async function ensureWalletUserExists(walletAddress: string): Promise<void> {
  if (!supabaseDb) return;
  await supabaseDb.from('users').upsert(
    {
      wallet_address: walletAddress.toLowerCase(),
      last_signed_in_at: new Date().toISOString(),
    },
    { onConflict: 'wallet_address' }
  );
}

const sepoliaPublicClient = createPublicClient({
  chain: sepolia,
  transport: http(SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com'),
});

// Ephemeral fallback nonce store when Supabase is not yet configured
const memoryNonces = new Map<string, { address: string; message: string; expiresAt: number }>();

// Verified-receipt-backed session store when Supabase is not yet configured
// (Only populated after real Sepolia receipt + event verification; never mocked)
interface MemoryBountyRow {
  id: string;
  onchain_bounty_id: number;
  title: string;
  short_description: string;
  description: string;
  category: string;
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
}

interface MemorySubmissionRow {
  id: string;
  bounty_id: string;
  onchain_bounty_id: number;
  onchain_submission_id: number;
  contributor_address: string;
  title: string;
  explanation: string;
  evidence_url: string;
  github_url: string | null;
  additional_links: string[];
  content_hash: string;
  tx_hash: string;
  status: string;
  created_at: string;
}

interface MemoryTransactionRow {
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

const memoryBounties = new Map<string, MemoryBountyRow>();
const memorySubmissions = new Map<string, MemorySubmissionRow>();
const memoryTransactions = new Map<string, MemoryTransactionRow>();

const SAFE_HTTP_URL = z
  .string()
  .trim()
  .url()
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL must use http:// or https://' }
  );

const ALLOWED_CATEGORIES = [
  'Smart Contracts',
  'dApp Development',
  'Web3 Design',
  'Security Audits',
  'Agentic Wallets & MCP',
] as const;

interface SessionPayload {
  address: string;
  exp: number;
}

function signSessionToken(address: string): string {
  const payload: SessionPayload = {
    address: address.toLowerCase(),
    exp: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.address || !isAddress(payload.address)) return null;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

interface AuthedRequest extends express.Request {
  walletAddress?: string;
}

function requireWalletAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Wallet signature authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Wallet session expired or invalid. Please sign in again.' });
    return;
  }
  req.walletAddress = payload.address;
  next();
}

function buildSignInMessage(address: string, nonce: string, issuedAt: string): string {
  return [
    'Bounty Network — Wallet Ownership Verification',
    '',
    `Address: ${address.toLowerCase()}`,
    'Network: Ethereum Sepolia (Chain ID: 11155111)',
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    '',
    'Signing this message proves wallet ownership without sending a transaction or gas fee.',
  ].join('\n');
}

const authRateWindow = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  // Prune expired buckets opportunistically
  if (authRateWindow.size > 500) {
    for (const [k, v] of authRateWindow.entries()) {
      if (v.resetAt < now) authRateWindow.delete(k);
    }
  }
  const existing = authRateWindow.get(ip);
  if (!existing || existing.resetAt < now) {
    authRateWindow.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= 30) {
    return false;
  }
  existing.count += 1;
  return true;
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '256kb' }));

// Health & Configuration Status (never exposes secret values)
app.get('/api/config/status', async (_req, res) => {
  const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
  const supabaseSchemaReady = supabaseConfigured ? await isSupabaseSchemaReady() : false;
  res.json({
    supabaseConfigured,
    supabaseSchemaReady,
    contractConfigured: Boolean(BOUNTY_CONTRACT_ADDRESS && isAddress(BOUNTY_CONTRACT_ADDRESS)),
    rpcConfigured: true,
    contractAddress: isAddress(BOUNTY_CONTRACT_ADDRESS) ? BOUNTY_CONTRACT_ADDRESS : null,
    sepoliaChainId: sepolia.id,
  });
});

// 1. Wallet Auth: Issue Single-Use Challenge Nonce
app.post('/api/auth/nonce', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAuthRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many authentication requests. Please wait a minute.' });
    return;
  }

  const parsed = z
    .object({
      address: z.string().refine((val) => isAddress(val), 'Invalid Ethereum address'),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Valid Ethereum address is required.' });
    return;
  }

  const now = Date.now();
  for (const [k, v] of memoryNonces.entries()) {
    if (v.expiresAt < now) memoryNonces.delete(k);
  }

  const normalizedAddress = parsed.data.address.toLowerCase();
  const nonceRaw = crypto.randomBytes(24).toString('hex');
  const issuedAt = new Date().toISOString();
  const expiresAtMs = Date.now() + 10 * 60 * 1000;
  const expiresAtDate = new Date(expiresAtMs);
  const nonceSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(`${normalizedAddress}:${nonceRaw}:${expiresAtMs}`)
    .digest('base64url');
  const nonce = `${nonceRaw}.${expiresAtMs}.${nonceSig}`;
  const message = buildSignInMessage(normalizedAddress, nonce, issuedAt);

  if (supabaseAdmin) {
    const { error } = await supabaseAdmin.from('auth_nonces').insert({
      nonce,
      wallet_address: normalizedAddress,
      expires_at: expiresAtDate.toISOString(),
    });
    if (error) {
      res.status(500).json({ error: 'Failed to persist authentication challenge.' });
      return;
    }
  }

  memoryNonces.set(nonce, {
    address: normalizedAddress,
    message,
    expiresAt: expiresAtDate.getTime(),
  });

  res.json({
    nonce,
    message,
    expiresAt: expiresAtDate.toISOString(),
  });
});

// 2. Wallet Auth: Cryptographically Verify Signature & Issue Bearer Session
app.post('/api/auth/verify', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAuthRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many verification attempts. Please wait a minute.' });
    return;
  }

  const parsed = z
    .object({
      address: z.string().refine((val) => isAddress(val), 'Invalid Ethereum address'),
      nonce: z.string().min(16).max(256),
      message: z.string().min(20).max(2000),
      signature: z.string().regex(/^0x[a-fA-F0-9]+$/, 'Invalid signature format'),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification payload.' });
    return;
  }

  const normalizedAddress = parsed.data.address.toLowerCase() as `0x${string}`;
  const { nonce, message, signature } = parsed.data;

  // Verify nonce validity and consume single-use entry immediately before async checks
  const memEntry = memoryNonces.get(nonce);
  if (supabaseAdmin) {
    const { data: dbNonce, error: fetchErr } = await supabaseAdmin
      .from('auth_nonces')
      .select('nonce, wallet_address, expires_at, used_at')
      .eq('nonce', nonce)
      .single();

    if (fetchErr || !dbNonce) {
      res.status(400).json({ error: 'Invalid or expired authentication challenge.' });
      return;
    }
    if (
      dbNonce.wallet_address !== normalizedAddress ||
      dbNonce.used_at !== null ||
      new Date(dbNonce.expires_at).getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Challenge expired or already used.' });
      return;
    }
    const { data: markedUsed } = await supabaseAdmin
      .from('auth_nonces')
      .update({ used_at: new Date().toISOString() })
      .eq('nonce', nonce)
      .is('used_at', null)
      .select('nonce')
      .maybeSingle();
    if (!markedUsed) {
      res.status(400).json({ error: 'Challenge already used.' });
      return;
    }
  } else if (memEntry) {
    if (
      memEntry.address !== normalizedAddress ||
      memEntry.expiresAt < Date.now() ||
      memEntry.message !== message
    ) {
      res.status(400).json({ error: 'Invalid or expired authentication challenge.' });
      return;
    }
    memoryNonces.delete(nonce);
  } else {
    // Stateless HMAC challenge verification for serverless deployments
    const parts = nonce.split('.');
    if (parts.length !== 3) {
      res.status(400).json({ error: 'Invalid or expired authentication challenge.' });
      return;
    }
    const [nonceRaw, expStr, sig] = parts;
    const expMs = Number(expStr);
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SIGNING_SECRET)
      .update(`${normalizedAddress}:${nonceRaw}:${expStr}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      !Number.isFinite(expMs) ||
      expMs < Date.now() ||
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf) ||
      !message.includes(`Address: ${normalizedAddress}`) ||
      !message.includes(`Nonce: ${nonce}`) ||
      memoryNonces.has(`used:${nonceRaw}`)
    ) {
      res.status(400).json({ error: 'Invalid or expired authentication challenge.' });
      return;
    }
    memoryNonces.set(`used:${nonceRaw}`, {
      address: normalizedAddress,
      message: '',
      expiresAt: expMs,
    });
  }

  const isValid = await verifyMessage({
    address: normalizedAddress,
    message,
    signature: signature as `0x${string}`,
  }).catch(() => false);

  if (!isValid) {
    res.status(401).json({ error: 'Cryptographic signature verification failed.' });
    return;
  }

  await ensureWalletUserExists(normalizedAddress).catch(() => undefined);

  const token = signSessionToken(normalizedAddress);
  res.json({
    token,
    address: normalizedAddress,
    expiresInSeconds: 24 * 60 * 60,
  });
});

// 3. Read Bounties (Off-chain metadata anchored to on-chain bounties)
app.get('/api/bounties', async (_req, res) => {
  if (supabaseDb) {
    const { data: bounties, error } = await supabaseDb
      .from('bounties')
      .select(
        `
        *,
        submissions ( id, contributor_address, status )
      `
      )
      .order('created_at', { ascending: false });

    if (!error) {
      res.json({ bounties: bounties ?? [], configured: true });
      return;
    }
    if (!isMissingTableError(error)) {
      res.status(500).json({ error: 'Failed to load bounties from Supabase.' });
      return;
    }
  }

  const allSubs = Array.from(memorySubmissions.values());
  const bountiesWithSubs = Array.from(memoryBounties.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((b) => ({
      ...b,
      submissions: allSubs
        .filter((s) => s.bounty_id === b.id)
        .map((s) => ({
          id: s.id,
          contributor_address: s.contributor_address,
          status: s.status,
        })),
    }));
  res.json({ bounties: bountiesWithSubs, configured: false });
});

app.get('/api/bounties/:id', async (req, res) => {
  if (supabaseDb) {
    const { data: bounty, error: bErr } = await supabaseDb
      .from('bounties')
      .select(
        `
        *,
        submissions ( id, contributor_address, status )
      `
      )
      .eq('id', req.params.id)
      .single();

    if (!bErr && bounty) {
      const [{ data: submissions }, { data: transactions }] = await Promise.all([
        supabaseDb
          .from('submissions')
          .select('*')
          .eq('bounty_id', bounty.id)
          .order('created_at', { ascending: false }),
        supabaseDb
          .from('transactions')
          .select('*')
          .eq('bounty_id', bounty.id)
          .order('created_at', { ascending: false }),
      ]);

      res.json({
        bounty,
        submissions: submissions ?? [],
        transactions: transactions ?? [],
      });
      return;
    }

    if (bErr && !isMissingTableError(bErr)) {
      res.status(404).json({ error: 'Bounty not found.' });
      return;
    }
  }

  const bounty = memoryBounties.get(req.params.id);
  if (!bounty) {
    res.status(404).json({ error: 'Bounty not found.' });
    return;
  }
  const submissions = Array.from(memorySubmissions.values())
    .filter((s) => s.bounty_id === bounty.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const transactions = Array.from(memoryTransactions.values())
    .filter((t) => t.bounty_id === bounty.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  res.json({
    bounty: {
      ...bounty,
      submissions: submissions.map((s) => ({
        id: s.id,
        contributor_address: s.contributor_address,
        status: s.status,
      })),
    },
    submissions,
    transactions,
  });
});

app.get('/api/submissions/by-wallet/:address', async (req, res) => {
  if (!isAddress(req.params.address)) {
    res.json({ submissions: [] });
    return;
  }

  const normalized = req.params.address.toLowerCase();
  if (supabaseDb) {
    const { data, error } = await supabaseDb
      .from('submissions')
      .select('*')
      .eq('contributor_address', normalized)
      .order('created_at', { ascending: false });

    if (!error) {
      res.json({ submissions: data ?? [] });
      return;
    }
    if (!isMissingTableError(error)) {
      res.status(500).json({ error: 'Failed to load wallet submissions.' });
      return;
    }
  }

  const submissions = Array.from(memorySubmissions.values())
    .filter((s) => s.contributor_address === normalized)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  res.json({ submissions });
});

// 4. Create & Persist Bounty AFTER Confirmed Sepolia Escrow Transaction
app.post('/api/bounties', requireWalletAuth, async (req: AuthedRequest, res) => {
  if (!isAddress(BOUNTY_CONTRACT_ADDRESS)) {
    res.status(503).json({
      error:
        'Escrow smart contract address is not configured. Deploy BountyNetworkEscrow.sol and set VITE_BOUNTY_CONTRACT_ADDRESS.',
    });
    return;
  }

  const schema = z.object({
    title: z.string().trim().min(5).max(140),
    shortDescription: z.string().trim().min(10).max(260),
    description: z.string().trim().min(20).max(4000),
    category: z.enum(ALLOWED_CATEGORIES),
    deliverables: z.array(z.string().trim().min(2)).min(1).max(12),
    acceptanceCriteria: z.array(z.string().trim().min(2)).min(1).max(12),
    durationHours: z.number().int().min(1).max(48),
    creationTxHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
    contentHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bounty specification payload.' });
    return;
  }

  const txHash = parsed.data.creationTxHash.toLowerCase() as `0x${string}`;
  const receipt = await sepoliaPublicClient.getTransactionReceipt({ hash: txHash }).catch(() => null);

  if (!receipt || receipt.status !== 'success') {
    res.status(400).json({ error: 'Sepolia transaction is not confirmed or failed.' });
    return;
  }

  // Decode BountyCreated event directly from confirmed receipt logs
  let decodedCreated: {
    bountyId: bigint;
    creator: string;
    token: string;
    reward: bigint;
    deadline: bigint;
    reviewDeadline: bigint;
    contentHash: string;
  } | null = null;

  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== BOUNTY_CONTRACT_ADDRESS.toLowerCase()) continue;
    try {
      const event = decodeEventLog({
        abi: BOUNTY_ESCROW_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (event.eventName === 'BountyCreated') {
        decodedCreated = {
          bountyId: event.args.bountyId,
          creator: event.args.creator.toLowerCase(),
          token: event.args.token.toLowerCase(),
          reward: event.args.reward,
          deadline: event.args.deadline,
          reviewDeadline: event.args.reviewDeadline,
          contentHash: String(event.args.contentHash).toLowerCase(),
        };
        break;
      }
    } catch {
      // Ignore unrelated logs
    }
  }

  if (
    !decodedCreated ||
    decodedCreated.creator !== req.walletAddress ||
    decodedCreated.contentHash !== parsed.data.contentHash.toLowerCase()
  ) {
    res.status(400).json({ error: 'Confirmed transaction did not emit a matching BountyCreated event.' });
    return;
  }

  let tokenSymbol = 'ETH';
  let tokenDecimals = 18;
  const tokenAddress = decodedCreated.token;

  if (tokenAddress !== zeroAddress && isAddress(tokenAddress)) {
    try {
      const [sym, dec] = await Promise.all([
        sepoliaPublicClient.readContract({
          address: tokenAddress as `0x${string}`,
          abi: ERC20_ABI,
          functionName: 'symbol',
        }),
        sepoliaPublicClient.readContract({
          address: tokenAddress as `0x${string}`,
          abi: ERC20_ABI,
          functionName: 'decimals',
        }),
      ]);
      tokenSymbol = String(sym).trim() || 'TOKEN';
      tokenDecimals = Number(dec) || 18;
    } catch {
      tokenSymbol = 'TOKEN';
      tokenDecimals = 18;
    }
  }

  const rewardEth = Number(formatUnits(decodedCreated.reward, tokenDecimals));
  const deadlineIso = new Date(Number(decodedCreated.deadline) * 1000).toISOString();
  const reviewDeadlineIso = new Date(Number(decodedCreated.reviewDeadline) * 1000).toISOString();

  const structuredDescription = JSON.stringify({
    body: parsed.data.description,
    deliverables: parsed.data.deliverables,
    acceptanceCriteria: parsed.data.acceptanceCriteria,
    tokenAddress,
    tokenSymbol,
    tokenDecimals,
  });

  if (supabaseDb) {
    await ensureWalletUserExists(req.walletAddress!);
    const { data: insertedBounty, error: insertErr } = await supabaseDb
      .from('bounties')
      .insert({
        onchain_bounty_id: Number(decodedCreated.bountyId),
        title: parsed.data.title,
        short_description: parsed.data.shortDescription,
        description: structuredDescription,
        category: parsed.data.category,
        creator_address: req.walletAddress,
        reward_wei: decodedCreated.reward.toString(),
        reward_eth: rewardEth,
        duration_hours: parsed.data.durationHours,
        deadline: deadlineIso,
        review_deadline: reviewDeadlineIso,
        content_hash: parsed.data.contentHash,
        creation_tx_hash: txHash,
        status: 'Active',
      })
      .select('*')
      .single();

    if (!insertErr && insertedBounty) {
      await supabaseDb.from('transactions').upsert(
        {
          bounty_id: insertedBounty.id,
          onchain_bounty_id: Number(decodedCreated.bountyId),
          bounty_title: parsed.data.title,
          tx_type: 'BountyFunding',
          amount_eth: rewardEth,
          sender_address: req.walletAddress,
          recipient_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
          tx_hash: txHash,
          status: 'Confirmed',
          block_number: Number(receipt.blockNumber),
        },
        { onConflict: 'tx_hash' }
      );

      res.status(201).json({ bounty: insertedBounty });
      return;
    }

    if (insertErr && !isMissingTableError(insertErr)) {
      res.status(500).json({ error: insertErr.message || 'Failed to store bounty metadata.' });
      return;
    }
  }

  const bountyId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const row: MemoryBountyRow = {
    id: bountyId,
    onchain_bounty_id: Number(decodedCreated.bountyId),
    title: parsed.data.title,
    short_description: parsed.data.shortDescription,
    description: structuredDescription,
    category: parsed.data.category,
    creator_address: req.walletAddress!,
    reward_wei: decodedCreated.reward.toString(),
    reward_eth: rewardEth,
    duration_hours: parsed.data.durationHours,
    deadline: deadlineIso,
    review_deadline: reviewDeadlineIso,
    content_hash: parsed.data.contentHash,
    creation_tx_hash: txHash,
    status: 'Active',
    winner_address: null,
    winner_submission_id: null,
    created_at: nowIso,
  };
  memoryBounties.set(bountyId, row);
  memoryTransactions.set(txHash, {
    id: crypto.randomUUID(),
    bounty_id: bountyId,
    onchain_bounty_id: Number(decodedCreated.bountyId),
    bounty_title: parsed.data.title,
    tx_type: 'BountyFunding',
    amount_eth: rewardEth,
    sender_address: req.walletAddress!,
    recipient_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
    tx_hash: txHash,
    status: 'Confirmed',
    block_number: Number(receipt.blockNumber),
    created_at: nowIso,
  });
  res.status(201).json({ bounty: { ...row, submissions: [] } });
});

// 5. Submit Work AFTER Confirmed Sepolia Transaction
app.post('/api/submissions', requireWalletAuth, async (req: AuthedRequest, res) => {
  if (!isAddress(BOUNTY_CONTRACT_ADDRESS)) {
    res.status(503).json({
      error:
        'Escrow smart contract address is not configured. Deploy BountyNetworkEscrow.sol and set VITE_BOUNTY_CONTRACT_ADDRESS.',
    });
    return;
  }

  const schema = z.object({
    bountyId: z.string().uuid(),
    title: z.string().trim().min(4).max(140),
    explanation: z.string().trim().min(20).max(2000),
    evidenceUrl: SAFE_HTTP_URL,
    githubUrl: z
      .union([SAFE_HTTP_URL, z.literal('')])
      .optional(),
    additionalLinks: z.array(SAFE_HTTP_URL).max(5).optional(),
    contentHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid submission payload or unsafe URL scheme.' });
    return;
  }

  let bounty: MemoryBountyRow | null = null;
  let useSupabaseTable = false;
  if (supabaseDb) {
    const { data, error: bErr } = await supabaseDb
      .from('bounties')
      .select('*')
      .eq('id', parsed.data.bountyId)
      .single();
    if (!bErr && data) {
      bounty = data as MemoryBountyRow;
      useSupabaseTable = true;
    } else if (!bErr || !isMissingTableError(bErr)) {
      bounty = null;
    } else {
      bounty = memoryBounties.get(parsed.data.bountyId) ?? null;
    }
  } else {
    bounty = memoryBounties.get(parsed.data.bountyId) ?? null;
  }

  if (!bounty) {
    res.status(404).json({ error: 'Bounty not found.' });
    return;
  }
  if (bounty.creator_address === req.walletAddress) {
    res.status(403).json({ error: 'Creators cannot submit work to their own bounty.' });
    return;
  }

  if (bounty.status !== 'Active') {
    res.status(400).json({ error: 'This bounty is no longer accepting submissions.' });
    return;
  }

  const txHash = parsed.data.txHash.toLowerCase() as `0x${string}`;
  const receipt = await sepoliaPublicClient.getTransactionReceipt({ hash: txHash }).catch(() => null);
  if (!receipt || receipt.status !== 'success') {
    res.status(400).json({ error: 'Submission transaction is not confirmed on Sepolia.' });
    return;
  }

  let onchainSubmissionId: number | null = null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== BOUNTY_CONTRACT_ADDRESS.toLowerCase()) continue;
    try {
      const event = decodeEventLog({
        abi: BOUNTY_ESCROW_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (
        event.eventName === 'SubmissionReceived' &&
        Number(event.args.bountyId) === Number(bounty.onchain_bounty_id) &&
        event.args.contributor.toLowerCase() === req.walletAddress &&
        String(event.args.contentHash).toLowerCase() === parsed.data.contentHash.toLowerCase()
      ) {
        onchainSubmissionId = Number(event.args.submissionId);
        break;
      }
    } catch {
      // Ignore unrelated logs
    }
  }

  if (onchainSubmissionId === null) {
    res.status(400).json({ error: 'Confirmed transaction did not emit matching SubmissionReceived event.' });
    return;
  }

  if (supabaseDb && useSupabaseTable) {
    await ensureWalletUserExists(req.walletAddress!);
    const { data: insertedSub, error: subErr } = await supabaseDb
      .from('submissions')
      .insert({
        bounty_id: bounty.id,
        onchain_bounty_id: bounty.onchain_bounty_id,
        onchain_submission_id: onchainSubmissionId,
        contributor_address: req.walletAddress,
        title: parsed.data.title,
        explanation: parsed.data.explanation,
        evidence_url: parsed.data.evidenceUrl,
        github_url: parsed.data.githubUrl || null,
        additional_links: parsed.data.additionalLinks ?? [],
        content_hash: parsed.data.contentHash,
        tx_hash: txHash,
        status: 'Submitted',
      })
      .select('*')
      .single();

    if (subErr || !insertedSub) {
      res.status(500).json({ error: subErr?.message || 'Failed to save submission.' });
      return;
    }

    await supabaseDb.from('transactions').upsert(
      {
        bounty_id: bounty.id,
        onchain_bounty_id: bounty.onchain_bounty_id,
        bounty_title: bounty.title,
        tx_type: 'Submission',
        amount_eth: 0,
        sender_address: req.walletAddress,
        recipient_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
        tx_hash: txHash,
        status: 'Confirmed',
        block_number: Number(receipt.blockNumber),
      },
      { onConflict: 'tx_hash' }
    );

    res.status(201).json({ submission: insertedSub });
    return;
  }

  const subId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const subRow: MemorySubmissionRow = {
    id: subId,
    bounty_id: bounty.id,
    onchain_bounty_id: bounty.onchain_bounty_id,
    onchain_submission_id: onchainSubmissionId,
    contributor_address: req.walletAddress!,
    title: parsed.data.title,
    explanation: parsed.data.explanation,
    evidence_url: parsed.data.evidenceUrl,
    github_url: parsed.data.githubUrl || null,
    additional_links: parsed.data.additionalLinks ?? [],
    content_hash: parsed.data.contentHash,
    tx_hash: txHash,
    status: 'Submitted',
    created_at: nowIso,
  };
  memorySubmissions.set(subId, subRow);
  memoryTransactions.set(txHash, {
    id: crypto.randomUUID(),
    bounty_id: bounty.id,
    onchain_bounty_id: bounty.onchain_bounty_id,
    bounty_title: bounty.title,
    tx_type: 'Submission',
    amount_eth: 0,
    sender_address: req.walletAddress!,
    recipient_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
    tx_hash: txHash,
    status: 'Confirmed',
    block_number: Number(receipt.blockNumber),
    created_at: nowIso,
  });
  res.status(201).json({ submission: subRow });
});

// 6. Select Winner AFTER Confirmed On-Chain Payout
app.post('/api/bounties/:id/winner', requireWalletAuth, async (req: AuthedRequest, res) => {
  if (!isAddress(BOUNTY_CONTRACT_ADDRESS)) {
    res.status(503).json({
      error:
        'Escrow smart contract address is not configured. Deploy BountyNetworkEscrow.sol and set VITE_BOUNTY_CONTRACT_ADDRESS.',
    });
    return;
  }

  const parsed = z
    .object({
      submissionId: z.string().uuid(),
      txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid winner selection payload.' });
    return;
  }

  let bounty: MemoryBountyRow | null = null;
  let submission: MemorySubmissionRow | null = null;
  let useSupabaseTable = false;
  if (supabaseDb) {
    const { data: bData, error: bErr } = await supabaseDb
      .from('bounties')
      .select('*')
      .eq('id', req.params.id)
      .single();
    if (!bErr && bData) {
      bounty = bData as MemoryBountyRow;
      useSupabaseTable = true;
      const { data: sData } = await supabaseDb
        .from('submissions')
        .select('*')
        .eq('id', parsed.data.submissionId)
        .eq('bounty_id', bounty.id)
        .single();
      submission = (sData as MemorySubmissionRow | null) ?? null;
    } else if (bErr && isMissingTableError(bErr)) {
      bounty = memoryBounties.get(req.params.id) ?? null;
      const candidate = memorySubmissions.get(parsed.data.submissionId) ?? null;
      submission = candidate && bounty && candidate.bounty_id === bounty.id ? candidate : null;
    }
  } else {
    bounty = memoryBounties.get(req.params.id) ?? null;
    const candidate = memorySubmissions.get(parsed.data.submissionId) ?? null;
    submission = candidate && bounty && candidate.bounty_id === bounty.id ? candidate : null;
  }

  if (!bounty || bounty.creator_address !== req.walletAddress) {
    res.status(403).json({ error: 'Only the bounty creator can finalize winner selection.' });
    return;
  }

  if (bounty.status === 'Completed' || bounty.status === 'Refunded') {
    res.status(409).json({ error: 'This bounty has already been settled.' });
    return;
  }

  if (!submission) {
    res.status(404).json({ error: 'Submission not found for this bounty.' });
    return;
  }

  const txHash = parsed.data.txHash.toLowerCase() as `0x${string}`;
  const receipt = await sepoliaPublicClient.getTransactionReceipt({ hash: txHash }).catch(() => null);
  if (!receipt || receipt.status !== 'success') {
    res.status(400).json({ error: 'Winner selection transaction is not confirmed on Sepolia.' });
    return;
  }

  let verifiedWinner = false;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== BOUNTY_CONTRACT_ADDRESS.toLowerCase()) continue;
    try {
      const event = decodeEventLog({
        abi: BOUNTY_ESCROW_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (
        event.eventName === 'WinnerSelected' &&
        Number(event.args.bountyId) === Number(bounty.onchain_bounty_id) &&
        event.args.winner.toLowerCase() === submission.contributor_address.toLowerCase()
      ) {
        verifiedWinner = true;
        break;
      }
    } catch {
      // Ignore
    }
  }

  if (!verifiedWinner) {
    res.status(400).json({ error: 'Confirmed transaction did not emit matching WinnerSelected event.' });
    return;
  }

  if (supabaseDb && useSupabaseTable) {
    await supabaseDb
      .from('bounties')
      .update({
        status: 'Completed',
        winner_address: submission.contributor_address,
        winner_submission_id: submission.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', bounty.id);

    await supabaseDb
      .from('submissions')
      .update({ status: 'Winner' })
      .eq('id', submission.id);

    await supabaseDb
      .from('submissions')
      .update({ status: 'NotSelected' })
      .eq('bounty_id', bounty.id)
      .neq('id', submission.id);

    await supabaseDb.from('transactions').upsert(
      {
        bounty_id: bounty.id,
        onchain_bounty_id: bounty.onchain_bounty_id,
        bounty_title: bounty.title,
        tx_type: 'RewardPayout',
        amount_eth: bounty.reward_eth,
        sender_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
        recipient_address: submission.contributor_address,
        tx_hash: txHash,
        status: 'Confirmed',
        block_number: Number(receipt.blockNumber),
      },
      { onConflict: 'tx_hash' }
    );

    res.json({ status: 'Completed', winnerAddress: submission.contributor_address });
    return;
  }

  bounty.status = 'Completed';
  bounty.winner_address = submission.contributor_address;
  bounty.winner_submission_id = submission.id;
  memoryBounties.set(bounty.id, bounty);
  for (const [sid, subItem] of memorySubmissions.entries()) {
    if (subItem.bounty_id === bounty.id) {
      subItem.status = sid === submission.id ? 'Winner' : 'NotSelected';
      memorySubmissions.set(sid, subItem);
    }
  }
  memoryTransactions.set(txHash, {
    id: crypto.randomUUID(),
    bounty_id: bounty.id,
    onchain_bounty_id: bounty.onchain_bounty_id,
    bounty_title: bounty.title,
    tx_type: 'RewardPayout',
    amount_eth: bounty.reward_eth,
    sender_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
    recipient_address: submission.contributor_address,
    tx_hash: txHash,
    status: 'Confirmed',
    block_number: Number(receipt.blockNumber),
    created_at: new Date().toISOString(),
  });
  res.json({ status: 'Completed', winnerAddress: submission.contributor_address });
});

// 7. Record Refund AFTER Confirmed On-Chain Refund
app.post('/api/bounties/:id/refund', requireWalletAuth, async (req: AuthedRequest, res) => {
  if (!isAddress(BOUNTY_CONTRACT_ADDRESS)) {
    res.status(503).json({
      error:
        'Escrow smart contract address is not configured. Deploy BountyNetworkEscrow.sol and set VITE_BOUNTY_CONTRACT_ADDRESS.',
    });
    return;
  }

  const parsed = z
    .object({
      txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid refund payload.' });
    return;
  }

  let bounty: MemoryBountyRow | null = null;
  let useSupabaseTable = false;
  if (supabaseDb) {
    const { data, error: bErr } = await supabaseDb
      .from('bounties')
      .select('*')
      .eq('id', req.params.id)
      .single();
    if (!bErr && data) {
      bounty = data as MemoryBountyRow;
      useSupabaseTable = true;
    } else if (bErr && isMissingTableError(bErr)) {
      bounty = memoryBounties.get(req.params.id) ?? null;
    }
  } else {
    bounty = memoryBounties.get(req.params.id) ?? null;
  }

  if (!bounty || bounty.creator_address !== req.walletAddress) {
    res.status(403).json({ error: 'Only the bounty creator can record this refund.' });
    return;
  }

  if (bounty.status === 'Completed' || bounty.status === 'Refunded') {
    res.status(409).json({ error: 'This bounty has already been settled.' });
    return;
  }

  const txHash = parsed.data.txHash.toLowerCase() as `0x${string}`;
  const receipt = await sepoliaPublicClient.getTransactionReceipt({ hash: txHash }).catch(() => null);
  if (!receipt || receipt.status !== 'success') {
    res.status(400).json({ error: 'Refund transaction is not confirmed on Sepolia.' });
    return;
  }

  let verifiedRefund = false;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== BOUNTY_CONTRACT_ADDRESS.toLowerCase()) continue;
    try {
      const event = decodeEventLog({
        abi: BOUNTY_ESCROW_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (
        event.eventName === 'BountyRefunded' &&
        Number(event.args.bountyId) === Number(bounty.onchain_bounty_id) &&
        event.args.creator.toLowerCase() === req.walletAddress
      ) {
        verifiedRefund = true;
        break;
      }
    } catch {
      // Ignore
    }
  }

  if (!verifiedRefund) {
    res.status(400).json({ error: 'Confirmed transaction did not emit BountyRefunded event.' });
    return;
  }

  if (supabaseDb && useSupabaseTable) {
    await supabaseDb
      .from('bounties')
      .update({
        status: 'Refunded',
        updated_at: new Date().toISOString(),
      })
      .eq('id', bounty.id);

    await supabaseDb.from('transactions').upsert(
      {
        bounty_id: bounty.id,
        onchain_bounty_id: bounty.onchain_bounty_id,
        bounty_title: bounty.title,
        tx_type: 'Refund',
        amount_eth: bounty.reward_eth,
        sender_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
        recipient_address: req.walletAddress,
        tx_hash: txHash,
        status: 'Confirmed',
        block_number: Number(receipt.blockNumber),
      },
      { onConflict: 'tx_hash' }
    );

    res.json({ status: 'Refunded' });
    return;
  }

  bounty.status = 'Refunded';
  memoryBounties.set(bounty.id, bounty);
  memoryTransactions.set(txHash, {
    id: crypto.randomUUID(),
    bounty_id: bounty.id,
    onchain_bounty_id: bounty.onchain_bounty_id,
    bounty_title: bounty.title,
    tx_type: 'Refund',
    amount_eth: bounty.reward_eth,
    sender_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
    recipient_address: req.walletAddress!,
    tx_hash: txHash,
    status: 'Confirmed',
    block_number: Number(receipt.blockNumber),
    created_at: new Date().toISOString(),
  });
  res.json({ status: 'Refunded' });
});

// 8. Transactions History
app.get('/api/transactions', async (req, res) => {
  const addressFilter = typeof req.query.address === 'string' ? req.query.address.toLowerCase() : '';

  if (supabaseDb) {
    let query = supabaseDb
      .from('transactions')
      .select('*')
      .order('created_at', { ascending: false });

    if (addressFilter && isAddress(addressFilter)) {
      query = query.or(`sender_address.eq.${addressFilter},recipient_address.eq.${addressFilter}`);
    }

    const { data, error } = await query;
    if (!error) {
      res.json({ transactions: data ?? [], configured: true });
      return;
    }
    if (!isMissingTableError(error)) {
      res.status(500).json({ error: 'Failed to load transaction records.' });
      return;
    }
  }

  let txs = Array.from(memoryTransactions.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  if (addressFilter && isAddress(addressFilter)) {
    txs = txs.filter(
      (t) => t.sender_address === addressFilter || t.recipient_address === addressFilter
    );
  }
  res.json({ transactions: txs, configured: false });
});

// 9. Track Pending Transaction Before Confirmation
app.post('/api/transactions/pending', requireWalletAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    bountyId: z.string().uuid().optional(),
    onchainBountyId: z.number().int().positive().optional(),
    bountyTitle: z.string().trim().min(1).max(160),
    txType: z.enum(['BountyFunding', 'Submission', 'RewardPayout', 'Refund']),
    amountEth: z.number().finite().min(0).max(1_000_000_000),
    recipientAddress: z.string().refine((val) => isAddress(val)),
    txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid pending transaction payload.' });
    return;
  }

  if (supabaseDb) {
    const { data, error } = await supabaseDb
      .from('transactions')
      .upsert(
        {
          bounty_id: parsed.data.bountyId ?? null,
          onchain_bounty_id: parsed.data.onchainBountyId ?? null,
          bounty_title: parsed.data.bountyTitle,
          tx_type: parsed.data.txType,
          amount_eth: parsed.data.amountEth,
          sender_address: req.walletAddress,
          recipient_address: parsed.data.recipientAddress.toLowerCase(),
          tx_hash: parsed.data.txHash.toLowerCase(),
          status: 'Pending',
        },
        { onConflict: 'tx_hash', ignoreDuplicates: true }
      )
      .select('*')
      .maybeSingle();

    if (!error) {
      res.status(201).json({ transaction: data, tracked: true });
      return;
    }
    if (!isMissingTableError(error)) {
      res.status(500).json({ error: 'Failed to track pending transaction.' });
      return;
    }
  }

  const hashLower = parsed.data.txHash.toLowerCase();
  if (!memoryTransactions.has(hashLower)) {
    const pendingRow: MemoryTransactionRow = {
      id: crypto.randomUUID(),
      bounty_id: parsed.data.bountyId ?? null,
      onchain_bounty_id: parsed.data.onchainBountyId ?? null,
      bounty_title: parsed.data.bountyTitle,
      tx_type: parsed.data.txType,
      amount_eth: parsed.data.amountEth,
      sender_address: req.walletAddress!,
      recipient_address: parsed.data.recipientAddress.toLowerCase(),
      tx_hash: hashLower,
      status: 'Pending',
      block_number: null,
      created_at: new Date().toISOString(),
    };
    memoryTransactions.set(hashLower, pendingRow);
  }
  res.status(201).json({
    transaction: memoryTransactions.get(hashLower) ?? null,
    tracked: true,
  });
});

// Vite dev middleware or static production serving (skipped in Vercel serverless)
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bounty Network server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export { app };
export default app;
