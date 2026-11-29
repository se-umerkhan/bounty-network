import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ENV_CONFIG, hasValidContractAddress } from '../config/network';
import { isSupabaseClientConfigured } from '../services/supabase/supabaseClient';
import { PlatformConfigStatus } from '../types/bounty';

interface ConfigNoticeBannerProps {
  configStatus: PlatformConfigStatus | null;
}

export const ConfigNoticeBanner: React.FC<ConfigNoticeBannerProps> = ({ configStatus }) => {
  if (!configStatus) return null;

  const contractConfigured = Boolean(
    configStatus.contractConfigured || hasValidContractAddress(ENV_CONFIG.contractAddress)
  );
  const supabaseConfigured = Boolean(
    configStatus.supabaseConfigured || isSupabaseClientConfigured()
  );
  const supabaseSchemaReady = Boolean(configStatus.supabaseSchemaReady);

  const allReady = contractConfigured && supabaseConfigured && supabaseSchemaReady;
  if (allReady) return null;

  return (
    <div className="bg-[#141416] border border-[#29292E] rounded-md p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-sm font-semibold text-[#F5F5F5]">
              {!contractConfigured && supabaseConfigured && !supabaseSchemaReady
                ? 'Escrow Contract & Supabase Schema Setup Remaining'
                : !contractConfigured
                  ? 'Escrow Smart Contract Deployment Required'
                  : 'Run Supabase SQL Schema to Activate Shared Database'}
            </span>
            <span className="font-mono text-[11px] text-[#A1A1AA]">
              Target: Ethereum Sepolia (11155111)
            </span>
          </div>
          <p className="text-[#A1A1AA] leading-relaxed">
            {supabaseConfigured && !supabaseSchemaReady
              ? 'Your Supabase client is connected. Execute supabase/schema.sql in your Supabase SQL Editor to create the bounties, submissions, and transactions tables. '
              : ''}
            {!contractConfigured
              ? 'MetaMask connection works immediately. To enable real Sepolia escrow funding, deploy contracts/BountyNetworkEscrow.sol and set VITE_BOUNTY_CONTRACT_ADDRESS in .env.'
              : 'Escrow contract is configured and live Sepolia transactions are enabled.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
            <div className="flex items-center gap-2 text-[#A1A1AA]">
              {contractConfigured ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-xs bg-[#F59E0B] shrink-0" />
              )}
              <span>VITE_BOUNTY_CONTRACT_ADDRESS</span>
            </div>
            <div className="flex items-center gap-2 text-[#A1A1AA]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>SEPOLIA_PROVIDER (MetaMask/RPC)</span>
            </div>
            <div className="flex items-center gap-2 text-[#A1A1AA]">
              {supabaseConfigured && supabaseSchemaReady ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-xs bg-[#F59E0B] shrink-0" />
              )}
              <span>
                {supabaseConfigured
                  ? supabaseSchemaReady
                    ? 'SUPABASE (Connected)'
                    : 'SUPABASE (Run schema.sql)'
                  : 'SUPABASE (Not configured)'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
