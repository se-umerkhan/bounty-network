import { isAddress, zeroAddress } from 'viem';
import { sepolia } from 'viem/chains';

export const SEPOLIA_CHAIN = sepolia;
export const SEPOLIA_CHAIN_ID = sepolia.id; // 11155111
export const SEPOLIA_CHAIN_HEX = '0xaa36a7';
export const SEPOLIA_ETHERSCAN_BASE = 'https://sepolia.etherscan.io';
export const NATIVE_ETH_ADDRESS = zeroAddress;

export interface SupportedToken {
  address: `0x${string}`;
  symbol: string;
  name: string;
  decimals: number;
  isNative: boolean;
}

export const SEPOLIA_SUPPORTED_TOKENS: readonly SupportedToken[] = [
  {
    address: NATIVE_ETH_ADDRESS,
    symbol: 'ETH',
    name: 'Sepolia ETH',
    decimals: 18,
    isNative: true,
  },
  {
    address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
    isNative: false,
  },
  {
    address: '0xaA8E23Fb1079EA71e0a56F48a2aA51851D8433D0',
    symbol: 'USDT',
    name: 'Tether USD',
    decimals: 6,
    isNative: false,
  },
  {
    address: '0x779877A7B0D9E8603169DdbD7836e478b4624789',
    symbol: 'LINK',
    name: 'Chainlink',
    decimals: 18,
    isNative: false,
  },
  {
    address: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14',
    symbol: 'WETH',
    name: 'Wrapped Ether',
    decimals: 18,
    isNative: false,
  },
] as const;

export const ENV_CONFIG = {
  sepoliaRpcUrl: (import.meta.env.VITE_SEPOLIA_RPC_URL || '').trim(),
  contractAddress: (import.meta.env.VITE_BOUNTY_CONTRACT_ADDRESS || '').trim(),
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL || '').trim(),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim(),
};

export function hasValidContractAddress(address?: string | null): address is `0x${string}` {
  return Boolean(address && isAddress(address));
}

export function getEtherscanTxUrl(txHash: string): string {
  return `${SEPOLIA_ETHERSCAN_BASE}/tx/${txHash}`;
}

export function getEtherscanAddressUrl(address: string): string {
  return `${SEPOLIA_ETHERSCAN_BASE}/address/${address}`;
}
