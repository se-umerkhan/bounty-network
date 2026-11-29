import {
  createPublicClient,
  createWalletClient,
  custom,
  formatEther,
  http,
  type EIP1193Provider,
} from 'viem';
import {
  ENV_CONFIG,
  SEPOLIA_CHAIN,
  SEPOLIA_CHAIN_HEX,
  SEPOLIA_CHAIN_ID,
} from '../../config/network';

type InjectedEthereumProvider = EIP1193Provider & {
  isMetaMask?: boolean;
  providers?: InjectedEthereumProvider[];
};

declare global {
  interface Window {
    ethereum?: InjectedEthereumProvider;
  }
}

export function formatAddress(address: string, prefixLen = 6, suffixLen = 4): string {
  if (!address) return '';
  if (address.length <= prefixLen + suffixLen + 2) return address;
  return `${address.slice(0, prefixLen)}...${address.slice(-suffixLen)}`;
}

export function addressesEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}

export function getMetaMaskProvider(): InjectedEthereumProvider | null {
  if (typeof window === 'undefined' || !window.ethereum) return null;

  // Handle multi-wallet injection (EIP-1193 providers array)
  if (Array.isArray(window.ethereum.providers)) {
    const mm = window.ethereum.providers.find((p) => p.isMetaMask);
    if (mm) return mm;
  }

  return window.ethereum;
}

export function isMetaMaskInstalled(): boolean {
  const provider = getMetaMaskProvider();
  return Boolean(provider);
}

export function createSepoliaPublicClient() {
  const provider = getMetaMaskProvider();
  if (ENV_CONFIG.sepoliaRpcUrl) {
    return createPublicClient({
      chain: SEPOLIA_CHAIN,
      transport: http(ENV_CONFIG.sepoliaRpcUrl),
    });
  }
  if (provider) {
    return createPublicClient({
      chain: SEPOLIA_CHAIN,
      transport: custom(provider),
    });
  }
  return createPublicClient({
    chain: SEPOLIA_CHAIN,
    transport: http('https://ethereum-sepolia-rpc.publicnode.com'),
  });
}

export function formatWalletError(error: unknown): string {
  if (!error) return 'Transaction failed.';
  const errObj = error as { code?: number; shortMessage?: string; message?: string; details?: string };
  if (errObj.code === 4001 || errObj.message?.includes('User rejected')) {
    return 'Transaction was cancelled in MetaMask.';
  }
  if (errObj.shortMessage) {
    return errObj.shortMessage;
  }
  if (errObj.message) {
    return errObj.message;
  }
  return 'Transaction failed or was declined in MetaMask.';
}

export function createMetaMaskWalletClient(account: `0x${string}`) {
  const provider = getMetaMaskProvider();
  if (!provider) {
    throw new Error('MetaMask provider not found. Please install the MetaMask extension.');
  }
  return createWalletClient({
    account,
    chain: SEPOLIA_CHAIN,
    transport: custom(provider),
  });
}

export const metamaskService = {
  async requestAccounts(): Promise<`0x${string}`[]> {
    const provider = getMetaMaskProvider();
    if (!provider) {
      throw new Error('MetaMask is not installed.');
    }
    const accounts = (await provider.request({
      method: 'eth_requestAccounts',
    })) as `0x${string}`[];
    return accounts ?? [];
  },

  async requestAccountSelection(): Promise<`0x${string}`[]> {
    const provider = getMetaMaskProvider();
    if (!provider) {
      throw new Error('MetaMask is not installed.');
    }
    try {
      await provider.request({
        method: 'wallet_requestPermissions',
        params: [{ eth_accounts: {} }],
      });
    } catch (error) {
      const err = error as { code?: number };
      if (err?.code === 4001) {
        throw error;
      }
      // Fallback if wallet_requestPermissions is unsupported
    }
    const accounts = (await provider.request({
      method: 'eth_accounts',
    })) as `0x${string}`[];
    if (accounts && accounts.length > 0) {
      return accounts;
    }
    return this.requestAccounts();
  },

  async getConnectedAccounts(): Promise<`0x${string}`[]> {
    const provider = getMetaMaskProvider();
    if (!provider) return [];
    const accounts = (await provider.request({
      method: 'eth_accounts',
    })) as `0x${string}`[];
    return accounts ?? [];
  },

  async getChainId(): Promise<number | null> {
    const provider = getMetaMaskProvider();
    if (!provider) return null;
    const hexChainId = (await provider.request({
      method: 'eth_chainId',
    })) as string;
    return Number.parseInt(hexChainId, 16);
  },

  async switchToSepolia(): Promise<void> {
    const provider = getMetaMaskProvider();
    if (!provider) {
      throw new Error('MetaMask is not installed.');
    }

    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: SEPOLIA_CHAIN_HEX }],
      });
    } catch (error) {
      const err = error as { code?: number };
      // 4902: Unrecognized chain — add Sepolia
      if (err?.code === 4902) {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: SEPOLIA_CHAIN_HEX,
              chainName: 'Ethereum Sepolia Testnet',
              nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
              rpcUrls: [
                ENV_CONFIG.sepoliaRpcUrl || 'https://ethereum-sepolia-rpc.publicnode.com',
              ],
              blockExplorerUrls: ['https://sepolia.etherscan.io'],
            },
          ],
        });
      } else {
        throw error;
      }
    }
  },

  async getBalanceEth(address: `0x${string}`): Promise<string> {
    const provider = getMetaMaskProvider();
    const client = provider
      ? createPublicClient({
          chain: SEPOLIA_CHAIN,
          transport: custom(provider),
        })
      : createSepoliaPublicClient();

    if (!client) return '0.0000';
    const balanceWei = await client.getBalance({ address });
    const eth = Number(formatEther(balanceWei));
    return eth.toFixed(4);
  },

  async signMessage(address: `0x${string}`, message: string): Promise<`0x${string}`> {
    const walletClient = createMetaMaskWalletClient(address);
    return walletClient.signMessage({
      account: address,
      message,
    });
  },

  isSepoliaChain(chainId: number | null): boolean {
    return chainId === SEPOLIA_CHAIN_ID;
  },
};
