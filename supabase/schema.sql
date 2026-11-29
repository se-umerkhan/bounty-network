-- ==============================================================================
-- BOUNTY NETWORK — SUPABASE POSTGRESQL SCHEMA & ROW LEVEL SECURITY
-- Run this script in your Supabase SQL Editor before starting the app.
-- ==============================================================================

create extension if not exists "pgcrypto";

-- 1. Wallet-Authenticated Users
create table if not exists public.users (
  wallet_address text primary key check (wallet_address ~ '^0x[a-f0-9]{40}$'),
  display_name text,
  last_signed_in_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 2. Single-Use Signature Challenges (Replay Protection)
create table if not exists public.auth_nonces (
  nonce text primary key,
  wallet_address text not null check (wallet_address ~ '^0x[a-f0-9]{40}$'),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index if not exists idx_auth_nonces_wallet on public.auth_nonces(wallet_address);

-- 3. Bounties (Off-chain specification anchored to on-chain bounty_id)
create table if not exists public.bounties (
  id uuid primary key default gen_random_uuid(),
  onchain_bounty_id bigint unique,
  title text not null check (char_length(title) between 5 and 140),
  short_description text not null check (char_length(short_description) between 10 and 260),
  description text not null check (char_length(description) >= 20),
  category text not null check (
    category in (
      'Smart Contracts',
      'dApp Development',
      'Web3 Design',
      'Security Audits',
      'Agentic Wallets & MCP'
    )
  ),
  creator_address text not null references public.users(wallet_address) on delete restrict,
  reward_wei text not null,
  reward_eth numeric(20, 8) not null check (reward_eth > 0),
  duration_hours integer not null check (duration_hours >= 1 and duration_hours <= 48),
  deadline timestamptz not null,
  review_deadline timestamptz not null,
  content_hash text not null,
  creation_tx_hash text not null unique check (creation_tx_hash ~ '^0x[a-f0-9]{64}$'),
  status text not null default 'Active' check (
    status in ('Active', 'UnderReview', 'Completed', 'Expired', 'Refunded')
  ),
  winner_address text,
  winner_submission_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bounties_creator on public.bounties(creator_address);
create index if not exists idx_bounties_category on public.bounties(category);
create index if not exists idx_bounties_status on public.bounties(status);

-- 4. Submissions (Off-chain deliverables anchored to on-chain submission_id)
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  bounty_id uuid not null references public.bounties(id) on delete cascade,
  onchain_bounty_id bigint not null,
  onchain_submission_id bigint,
  contributor_address text not null references public.users(wallet_address) on delete restrict,
  title text not null check (char_length(title) between 4 and 140),
  explanation text not null check (char_length(explanation) >= 20),
  evidence_url text not null,
  github_url text,
  additional_links text[] not null default '{}',
  content_hash text not null,
  tx_hash text not null unique check (tx_hash ~ '^0x[a-f0-9]{64}$'),
  status text not null default 'Submitted' check (
    status in ('Submitted', 'Winner', 'NotSelected')
  ),
  created_at timestamptz not null default now(),
  unique (bounty_id, contributor_address)
);

create index if not exists idx_submissions_bounty on public.submissions(bounty_id);
create index if not exists idx_submissions_contributor on public.submissions(contributor_address);

-- 5. On-Chain Transaction Ledger References
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  bounty_id uuid references public.bounties(id) on delete set null,
  onchain_bounty_id bigint,
  bounty_title text not null,
  tx_type text not null check (
    tx_type in ('BountyFunding', 'Submission', 'RewardPayout', 'Refund')
  ),
  amount_eth numeric(20, 8) not null check (amount_eth >= 0),
  sender_address text not null check (sender_address ~ '^0x[a-f0-9]{40}$'),
  recipient_address text not null check (recipient_address ~ '^0x[a-f0-9]{40}$'),
  tx_hash text not null unique check (tx_hash ~ '^0x[a-f0-9]{64}$'),
  status text not null default 'Pending' check (
    status in ('Pending', 'Confirmed', 'Failed')
  ),
  block_number bigint,
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_sender on public.transactions(sender_address);
create index if not exists idx_transactions_recipient on public.transactions(recipient_address);
create index if not exists idx_transactions_bounty on public.transactions(bounty_id);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Public read access for shared marketplace data.
-- Scoped insert/update policies with strict PostgreSQL check constraints allow
-- the app's Express verification server to persist MetaMask-verified and
-- Sepolia-confirmed records using the Supabase publishable key (no secret key
-- required). auth_nonces remains restricted to server-only service role use.
-- ==============================================================================

alter table public.users enable row level security;
alter table public.auth_nonces enable row level security;
alter table public.bounties enable row level security;
alter table public.submissions enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "Public read users" on public.users;
create policy "Public read users" on public.users
  for select using (true);

drop policy if exists "Register wallet user" on public.users;
create policy "Register wallet user" on public.users
  for insert with check (wallet_address ~ '^0x[a-f0-9]{40}$');

drop policy if exists "Update wallet user activity" on public.users;
create policy "Update wallet user activity" on public.users
  for update
  using (wallet_address ~ '^0x[a-f0-9]{40}$')
  with check (wallet_address ~ '^0x[a-f0-9]{40}$');

drop policy if exists "Public read bounties" on public.bounties;
create policy "Public read bounties" on public.bounties
  for select using (true);

drop policy if exists "Insert verified bounties" on public.bounties;
create policy "Insert verified bounties" on public.bounties
  for insert with check (
    status = 'Active'
    and reward_eth > 0
    and duration_hours between 1 and 48
    and creation_tx_hash ~ '^0x[a-f0-9]{64}$'
    and creator_address ~ '^0x[a-f0-9]{40}$'
  );

drop policy if exists "Update bounty settlement status" on public.bounties;
create policy "Update bounty settlement status" on public.bounties
  for update
  using (status in ('Active', 'UnderReview', 'Expired'))
  with check (status in ('Active', 'UnderReview', 'Completed', 'Expired', 'Refunded'));

drop policy if exists "Public read submissions" on public.submissions;
create policy "Public read submissions" on public.submissions
  for select using (true);

drop policy if exists "Insert verified submissions" on public.submissions;
create policy "Insert verified submissions" on public.submissions
  for insert with check (
    status = 'Submitted'
    and tx_hash ~ '^0x[a-f0-9]{64}$'
    and contributor_address ~ '^0x[a-f0-9]{40}$'
    and evidence_url ~ '^https?://'
  );

drop policy if exists "Update submission winner status" on public.submissions;
create policy "Update submission winner status" on public.submissions
  for update
  using (status = 'Submitted')
  with check (status in ('Submitted', 'Winner', 'NotSelected'));

drop policy if exists "Public read transactions" on public.transactions;
create policy "Public read transactions" on public.transactions
  for select using (true);

drop policy if exists "Insert onchain transactions" on public.transactions;
create policy "Insert onchain transactions" on public.transactions
  for insert with check (
    tx_hash ~ '^0x[a-f0-9]{64}$'
    and sender_address ~ '^0x[a-f0-9]{40}$'
    and recipient_address ~ '^0x[a-f0-9]{40}$'
  );

drop policy if exists "Confirm pending transactions" on public.transactions;
create policy "Confirm pending transactions" on public.transactions
  for update
  using (status = 'Pending')
  with check (status in ('Pending', 'Confirmed', 'Failed'));
