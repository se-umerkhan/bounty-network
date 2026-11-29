import { useCallback, useEffect, useState } from 'react';
import {
  getMetaMaskProvider,
  isMetaMaskInstalled,
  metamaskService,
} from '../services/wallet/metamaskService';
import { apiService } from '../services/supabase/apiService';
import { WalletState } from '../types/bounty';

export function useMetaMaskWallet(
  onNotify?: (toast: {
    title: string;
    description?: string;
    variant: 'success' | 'info' | 'error';
  }) => void
) {
  const [wallet, setWallet] = useState<WalletState>(() => ({
    isMetaMaskInstalled: isMetaMaskInstalled(),
    isConnected: false,
    isConnecting: false,
    address: null,
    chainId: null,
    isSepolia: false,
    balanceEth: null,
    authToken: null,
    isAuthenticating: false,
  }));
  const [hasExplicitlyDisconnected, setHasExplicitlyDisconnected] = useState(false);

  const refreshAccountState = useCallback(async (address: `0x${string}` | null) => {
    if (!address) {
      setWallet((prev) => ({
        ...prev,
        isConnected: false,
        address: null,
        balanceEth: null,
        authToken: null,
      }));
      return;
    }

    try {
      const [chainId, balanceEth] = await Promise.all([
        metamaskService.getChainId(),
        metamaskService.getBalanceEth(address),
      ]);

      setWallet((prev) => ({
        ...prev,
        isMetaMaskInstalled: true,
        isConnected: true,
        address,
        chainId,
        isSepolia: metamaskService.isSepoliaChain(chainId),
        balanceEth,
      }));
    } catch {
      setWallet((prev) => ({
        ...prev,
        isConnected: true,
        address,
      }));
    }
  }, []);

  // Hydrate existing authorized MetaMask session (never silent mock fallback)
  useEffect(() => {
    const installed = isMetaMaskInstalled();
    setWallet((prev) => ({ ...prev, isMetaMaskInstalled: installed }));
    if (!installed) return;

    let cancelled = false;
    (async () => {
      const accounts = await metamaskService.getConnectedAccounts();
      if (cancelled) return;
      if (accounts.length > 0) {
        await refreshAccountState(accounts[0]);
      } else {
        const chainId = await metamaskService.getChainId();
        if (!cancelled) {
          setWallet((prev) => ({
            ...prev,
            chainId,
            isSepolia: metamaskService.isSepoliaChain(chainId),
          }));
        }
      }
    })();

    const provider = getMetaMaskProvider();
    if (!provider?.on || !provider?.removeListener) return;

    const handleAccountsChanged = (accountsArg: unknown) => {
      const accounts = Array.isArray(accountsArg) ? (accountsArg as `0x${string}`[]) : [];
      // Clear signed session when account changes
      setWallet((prev) => ({ ...prev, authToken: null }));
      if (accounts.length === 0) {
        void refreshAccountState(null);
      } else {
        void refreshAccountState(accounts[0]);
      }
    };

    const handleChainChanged = (chainHexArg: unknown) => {
      const chainHex = typeof chainHexArg === 'string' ? chainHexArg : '0x0';
      const parsedChainId = Number.parseInt(chainHex, 16);
      setWallet((prev) => ({
        ...prev,
        chainId: parsedChainId,
        isSepolia: metamaskService.isSepoliaChain(parsedChainId),
      }));
      setWallet((current) => {
        if (current.address) {
          void metamaskService.getBalanceEth(current.address).then((balanceEth) => {
            setWallet((prev) => ({ ...prev, balanceEth }));
          });
        }
        return current;
      });
    };

    provider.on('accountsChanged', handleAccountsChanged);
    provider.on('chainChanged', handleChainChanged);

    return () => {
      cancelled = true;
      provider.removeListener?.('accountsChanged', handleAccountsChanged);
      provider.removeListener?.('chainChanged', handleChainChanged);
    };
  }, [refreshAccountState]);

  const connectWallet = useCallback(async () => {
    if (!isMetaMaskInstalled()) {
      setWallet((prev) => ({ ...prev, isMetaMaskInstalled: false }));
      onNotify?.({
        title: 'MetaMask not detected',
        description: 'Install the MetaMask browser extension to connect a Sepolia wallet.',
        variant: 'error',
      });
      return;
    }

    setWallet((prev) => ({ ...prev, isConnecting: true }));
    try {
      const accounts = hasExplicitlyDisconnected
        ? await metamaskService.requestAccountSelection()
        : await metamaskService.requestAccounts();
      if (accounts.length === 0) {
        throw new Error('No accounts authorized in MetaMask.');
      }
      setHasExplicitlyDisconnected(false);
      await refreshAccountState(accounts[0]);
      onNotify?.({
        title: 'Wallet connected',
        description: `Connected ${accounts[0].slice(0, 6)}...${accounts[0].slice(-4)}`,
        variant: 'success',
      });
    } catch (err) {
      onNotify?.({
        title: 'Connection cancelled',
        description: err instanceof Error ? err.message : 'MetaMask request was declined.',
        variant: 'error',
      });
    } finally {
      setWallet((prev) => ({ ...prev, isConnecting: false }));
    }
  }, [hasExplicitlyDisconnected, refreshAccountState, onNotify]);

  const switchWalletAccount = useCallback(async () => {
    if (!isMetaMaskInstalled()) return;
    setWallet((prev) => ({ ...prev, isConnecting: true }));
    try {
      const accounts = await metamaskService.requestAccountSelection();
      if (accounts.length === 0) {
        throw new Error('No account selected in MetaMask.');
      }
      setHasExplicitlyDisconnected(false);
      setWallet((prev) => ({ ...prev, authToken: null }));
      await refreshAccountState(accounts[0]);
      onNotify?.({
        title: 'Account switched',
        description: `Active account: ${accounts[0].slice(0, 6)}...${accounts[0].slice(-4)}`,
        variant: 'success',
      });
    } catch (err) {
      onNotify?.({
        title: 'Account switch cancelled',
        description: err instanceof Error ? err.message : 'Could not switch MetaMask account.',
        variant: 'error',
      });
    } finally {
      setWallet((prev) => ({ ...prev, isConnecting: false }));
    }
  }, [refreshAccountState, onNotify]);

  const switchToSepolia = useCallback(async () => {
    try {
      await metamaskService.switchToSepolia();
      const chainId = await metamaskService.getChainId();
      setWallet((prev) => ({
        ...prev,
        chainId,
        isSepolia: metamaskService.isSepoliaChain(chainId),
      }));
      if (wallet.address) {
        const balanceEth = await metamaskService.getBalanceEth(wallet.address);
        setWallet((prev) => ({ ...prev, balanceEth }));
      }
      onNotify?.({
        title: 'Switched to Ethereum Sepolia',
        variant: 'success',
      });
    } catch (err) {
      onNotify?.({
        title: 'Network switch failed',
        description: err instanceof Error ? err.message : 'Could not switch to Sepolia.',
        variant: 'error',
      });
    }
  }, [wallet.address, onNotify]);

  const authenticateWallet = useCallback(async (): Promise<string | null> => {
    if (!wallet.address) {
      throw new Error('Connect MetaMask first.');
    }
    setWallet((prev) => ({ ...prev, isAuthenticating: true }));
    try {
      const challenge = await apiService.requestAuthNonce(wallet.address);
      const signature = await metamaskService.signMessage(wallet.address, challenge.message);
      const verified = await apiService.verifyWalletSignature({
        address: wallet.address,
        nonce: challenge.nonce,
        message: challenge.message,
        signature,
      });

      setWallet((prev) => ({ ...prev, authToken: verified.token }));
      onNotify?.({
        title: 'Wallet ownership verified',
        description: 'Signed authentication session active.',
        variant: 'success',
      });
      return verified.token;
    } catch (err) {
      onNotify?.({
        title: 'Signature verification failed',
        description: err instanceof Error ? err.message : 'Signature declined.',
        variant: 'error',
      });
      return null;
    } finally {
      setWallet((prev) => ({ ...prev, isAuthenticating: false }));
    }
  }, [wallet.address, onNotify]);

  const disconnectWallet = useCallback(() => {
    setHasExplicitlyDisconnected(true);
    setWallet((prev) => ({
      ...prev,
      isConnected: false,
      address: null,
      balanceEth: null,
      authToken: null,
    }));
    onNotify?.({
      title: 'Wallet session disconnected',
      variant: 'info',
    });
  }, [onNotify]);

  const refreshBalance = useCallback(async () => {
    if (!wallet.address) return;
    const balanceEth = await metamaskService.getBalanceEth(wallet.address);
    setWallet((prev) => ({ ...prev, balanceEth }));
  }, [wallet.address]);

  return {
    wallet,
    connectWallet,
    switchWalletAccount,
    switchToSepolia,
    authenticateWallet,
    disconnectWallet,
    refreshBalance,
  };
}
