import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, gt, lte, ne, or, sql } from 'drizzle-orm';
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
import { BOUNTY_ESCROW_ABI, ERC20_ABI } from '../../src/contracts/bountyEscrowAbi.ts';
import { getDb } from '../../db/index.ts';
import { authNonces, bounties, submissions, transactions, users, walletSessions } from '../../db/schema.ts';

const SEPOLIA_RPC_URL = (process.env.SEPOLIA_RPC_URL || process.env.VITE_SEPOLIA_RPC_URL || '').trim();
const BOUNTY_CONTRACT_ADDRESS = (
  process.env.BOUNTY_CONTRACT_ADDRESS ||
  process.env.VITE_BOUNTY_CONTRACT_ADDRESS ||
  ''
).trim();

async function isDatabaseReady(): Promise<boolean> {
  try {
    await getDb().execute(sql`
      select 1 from ${bounties}
      cross join ${submissions}
      cross join ${transactions}
      cross join ${users}
      cross join ${authNonces}
      cross join ${walletSessions}
      limit 0
    `);
    return true;
  } catch {
    return false;
  }
}

const sepoliaPublicClient = createPublicClient({
  chain: sepolia,
  transport: http(SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com'),
});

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

const SESSION_DURATION_SECONDS = 24 * 60 * 60;
const NONCE_DURATION_MS = 10 * 60 * 1000;
const UUID = z.string().uuid();

interface AuthedRequest extends express.Request {
  walletAddress?: string;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function requireWalletAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!token) {
    res.status(401).json({ error: 'Wallet signature authentication required. Please sign in again.' });
    return;
  }

  const [session] = await getDb().select({ walletAddress: walletSessions.wallet_address })
    .from(walletSessions)
    .where(and(
      eq(walletSessions.token_hash, hashToken(token)),
      gt(walletSessions.expires_at, new Date().toISOString())
    ));
  if (!session) {
    res.status(401).json({ error: 'Wallet session expired or invalid. Please sign in again.' });
    return;
  }
  req.walletAddress = session.walletAddress;
  next();
}

async function getBounty(id: unknown) {
  const parsed = UUID.safeParse(id);
  if (!parsed.success) return undefined;
  const [bounty] = await getDb().select().from(bounties).where(eq(bounties.id, parsed.data));
  return bounty;
}

function recordConfirmedTransaction(
  database: Pick<ReturnType<typeof getDb>, 'insert'>,
  values: typeof transactions.$inferInsert
) {
  return database.insert(transactions).values(values)
    .onConflictDoUpdate({ target: transactions.tx_hash, set: values });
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
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '256kb' }));

// Health & Configuration Status (never exposes secret values)
app.get('/api/config/status', async (_req, res) => {
  res.json({
    databaseReady: await isDatabaseReady(),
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

  const now = new Date();
  const address = parsed.data.address.toLowerCase();
  const nonce = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(now.getTime() + NONCE_DURATION_MS).toISOString();
  const message = buildSignInMessage(address, nonce, now.toISOString());

  const database = getDb();
  await Promise.all([
    database.delete(authNonces).where(lte(authNonces.expires_at, now.toISOString())),
    database.delete(walletSessions).where(lte(walletSessions.expires_at, now.toISOString())),
  ]);
  await database.insert(authNonces).values({ nonce, wallet_address: address, message, expires_at: expiresAt });
  res.json({ nonce, message, expiresAt });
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

  const database = getDb();
  const validNonce = () => and(
    eq(authNonces.nonce, nonce),
    eq(authNonces.wallet_address, normalizedAddress),
    eq(authNonces.message, message),
    gt(authNonces.expires_at, new Date().toISOString())
  );
  const [challenge] = await database.select({ nonce: authNonces.nonce }).from(authNonces).where(validNonce());
  if (!challenge) {
    res.status(400).json({ error: 'Invalid or expired authentication challenge.' });
    return;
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

  const token = crypto.randomBytes(32).toString('hex');
  const signedInAt = new Date();
  const authenticated = await database.transaction(async (tx) => {
    const [consumed] = await tx.delete(authNonces).where(validNonce()).returning({ nonce: authNonces.nonce });
    if (!consumed) return false;

    const lastSignedIn = signedInAt.toISOString();
    await tx.insert(users).values({ wallet_address: normalizedAddress, last_signed_in_at: lastSignedIn })
      .onConflictDoUpdate({ target: users.wallet_address, set: { last_signed_in_at: lastSignedIn } });
    await tx.insert(walletSessions).values({
      wallet_address: normalizedAddress,
      token_hash: hashToken(token),
      expires_at: new Date(signedInAt.getTime() + SESSION_DURATION_SECONDS * 1000).toISOString(),
    });
    return true;
  });
  if (!authenticated) {
    res.status(400).json({ error: 'Invalid or expired authentication challenge.' });
    return;
  }
  res.json({ token, address: normalizedAddress, expiresInSeconds: SESSION_DURATION_SECONDS });
});

// 3. Read Bounties (Off-chain metadata anchored to on-chain bounties)
function withSubmissionSummary(bounty: typeof bounties.$inferSelect, rows: Pick<
  typeof submissions.$inferSelect, 'id' | 'contributor_address' | 'status'
>[]) {
  return {
    ...bounty,
    submissions: rows.map(({ id, contributor_address, status }) => ({ id, contributor_address, status })),
  };
}

app.get('/api/bounties', async (_req, res) => {
  const database = getDb();
  const rows = await database.select({
    bounty: bounties,
    submission: { id: submissions.id, contributor_address: submissions.contributor_address, status: submissions.status },
  }).from(bounties).leftJoin(submissions, eq(submissions.bounty_id, bounties.id)).orderBy(desc(bounties.created_at));

  const feed = new Map<string, ReturnType<typeof withSubmissionSummary>>();
  for (const { bounty, submission } of rows) {
    const item = feed.get(bounty.id) ?? withSubmissionSummary(bounty, []);
    if (submission) item.submissions.push(submission);
    feed.set(bounty.id, item);
  }
  res.json({ bounties: Array.from(feed.values()), configured: true });
});

app.get('/api/bounties/:id', async (req, res) => {
  const bounty = await getBounty(req.params.id);
  if (!bounty) {
    res.status(404).json({ error: 'Bounty not found.' });
    return;
  }
  const database = getDb();
  const [submissionRows, transactionRows] = await Promise.all([
    database.select().from(submissions).where(eq(submissions.bounty_id, bounty.id)).orderBy(desc(submissions.created_at)),
    database.select().from(transactions).where(eq(transactions.bounty_id, bounty.id)).orderBy(desc(transactions.created_at)),
  ]);
  res.json({
    bounty: withSubmissionSummary(bounty, submissionRows),
    submissions: submissionRows,
    transactions: transactionRows,
  });
});

app.get('/api/submissions/by-wallet/:address', async (req, res) => {
  if (!isAddress(req.params.address)) {
    res.json({ submissions: [] });
    return;
  }

  const rows = await getDb().select().from(submissions)
    .where(eq(submissions.contributor_address, req.params.address.toLowerCase()))
    .orderBy(desc(submissions.created_at));
  res.json({ submissions: rows });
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

  const bounty = await getDb().transaction(async (tx) => {
    const [inserted] = await tx.insert(bounties).values({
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
    }).returning();
    await recordConfirmedTransaction(tx, {
      bounty_id: inserted.id,
      onchain_bounty_id: inserted.onchain_bounty_id,
      bounty_title: inserted.title,
      tx_type: 'BountyFunding',
      amount_eth: rewardEth,
      sender_address: req.walletAddress!,
      recipient_address: BOUNTY_CONTRACT_ADDRESS.toLowerCase(),
      tx_hash: txHash,
      status: 'Confirmed',
      block_number: Number(receipt.blockNumber),
    });
    return inserted;
  });
  res.status(201).json({ bounty: withSubmissionSummary(bounty, []) });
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

  const bounty = await getBounty(parsed.data.bountyId);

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

  const submission = await getDb().transaction(async (tx) => {
    const [inserted] = await tx.insert(submissions).values({
      bounty_id: bounty.id,
      onchain_bounty_id: bounty.onchain_bounty_id!,
      onchain_submission_id: onchainSubmissionId,
      contributor_address: req.walletAddress!,
      title: parsed.data.title,
      explanation: parsed.data.explanation,
      evidence_url: parsed.data.evidenceUrl,
      github_url: parsed.data.githubUrl || null,
      additional_links: parsed.data.additionalLinks ?? [],
      content_hash: parsed.data.contentHash,
      tx_hash: txHash,
    }).returning();
    await recordConfirmedTransaction(tx, {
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
    });
    return inserted;
  });
  res.status(201).json({ submission });
});

function unsettledBounty(id: string) {
  return and(eq(bounties.id, id), ne(bounties.status, 'Completed'), ne(bounties.status, 'Refunded'));
}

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

  const bounty = await getBounty(req.params.id);

  if (!bounty || bounty.creator_address !== req.walletAddress) {
    res.status(403).json({ error: 'Only the bounty creator can finalize winner selection.' });
    return;
  }

  if (bounty.status === 'Completed' || bounty.status === 'Refunded') {
    res.status(409).json({ error: 'This bounty has already been settled.' });
    return;
  }

  const [submission] = await getDb().select().from(submissions).where(and(
    eq(submissions.id, parsed.data.submissionId),
    eq(submissions.bounty_id, bounty.id)
  ));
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

  const updated = await getDb().transaction(async (tx) => {
    const [settled] = await tx.update(bounties).set({
      status: 'Completed',
      winner_address: submission.contributor_address,
      winner_submission_id: submission.id,
      updated_at: new Date().toISOString(),
    }).where(unsettledBounty(bounty.id)).returning({ id: bounties.id });
    if (!settled) return false;

    await tx.update(submissions).set({ status: 'Winner' }).where(eq(submissions.id, submission.id));
    await tx.update(submissions).set({ status: 'NotSelected' }).where(and(
      eq(submissions.bounty_id, bounty.id), ne(submissions.id, submission.id)
    ));
    await recordConfirmedTransaction(tx, {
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
    });
    return true;
  });
  if (!updated) {
    res.status(409).json({ error: 'This bounty has already been settled.' });
    return;
  }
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

  const bounty = await getBounty(req.params.id);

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

  const updated = await getDb().transaction(async (tx) => {
    const [settled] = await tx.update(bounties).set({
      status: 'Refunded',
      updated_at: new Date().toISOString(),
    }).where(unsettledBounty(bounty.id)).returning({ id: bounties.id });
    if (!settled) return false;

    await recordConfirmedTransaction(tx, {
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
    });
    return true;
  });
  if (!updated) {
    res.status(409).json({ error: 'This bounty has already been settled.' });
    return;
  }
  res.json({ status: 'Refunded' });
});

// 8. Transactions History
app.get('/api/transactions', async (req, res) => {
  const addressFilter = typeof req.query.address === 'string' ? req.query.address.toLowerCase() : '';

  const filter = isAddress(addressFilter)
    ? or(eq(transactions.sender_address, addressFilter), eq(transactions.recipient_address, addressFilter))
    : undefined;
  const rows = await getDb().select().from(transactions).where(filter).orderBy(desc(transactions.created_at));
  res.json({ transactions: rows, configured: true });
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

  const [transaction] = await getDb().insert(transactions).values({
    bounty_id: parsed.data.bountyId ?? null,
    onchain_bounty_id: parsed.data.onchainBountyId ?? null,
    bounty_title: parsed.data.bountyTitle,
    tx_type: parsed.data.txType,
    amount_eth: parsed.data.amountEth,
    sender_address: req.walletAddress!,
    recipient_address: parsed.data.recipientAddress.toLowerCase(),
    tx_hash: parsed.data.txHash.toLowerCase(),
  }).onConflictDoNothing({ target: transactions.tx_hash }).returning();
  res.status(201).json({ transaction: transaction ?? null, tracked: true });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

const handleApiError: express.ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error?.status === 400 || error?.status === 413) {
    res.status(error.status).json({ error: 'Invalid request body.' });
    return;
  }
  if (error?.cause?.code === '23505') {
    res.status(409).json({ error: 'This record already exists.' });
    return;
  }
  console.error('Bounty Network API request failed:', req.method);
  res.status(500).json({ error: 'Unable to complete the request. Please try again.' });
};
app.use(handleApiError);

export default app;
