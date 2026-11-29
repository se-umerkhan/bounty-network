import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Blocks,
  BookOpen,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEtherscanAddressUrl, SEPOLIA_SUPPORTED_TOKENS } from '../config/network';
import {
  escrowContractService,
  TokenBalanceSnapshot,
} from '../services/contracts/escrowContractService';
import { formatAddress } from '../services/wallet/metamaskService';
import { ToastContainer } from './ToastContainer';

interface LayoutProps {
  children: React.ReactNode;
}

const MARKETPLACE_NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/explore', label: 'Explore Bounties', icon: Compass },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
];

const GUIDELINES_NAV = [
  { to: '/setup', label: 'Setup Guide', icon: BookOpen },
  { to: '/what-is-web3', label: 'What is Web3', icon: Blocks },
];

const WORKSPACE_NAV = [
  { to: '/my-bounties', label: 'My Bounties', icon: FolderKanban },
  { to: '/my-submissions', label: 'My Submissions', icon: FileCheck2 },
];

function getPageTitle(pathname: string): string {
  if (pathname === '/') return 'Overview';
  if (pathname.startsWith('/explore')) return 'Explore Bounties';
  if (pathname.startsWith('/create')) return 'Create Bounty';
  if (pathname.startsWith('/setup')) return 'Setup Guide';
  if (pathname.startsWith('/what-is-web3')) return 'What is Web3';
  if (pathname.startsWith('/my-bounties')) return 'My Bounties';
  if (pathname.startsWith('/my-submissions')) return 'My Submissions';
  if (pathname.startsWith('/transactions')) return 'Transactions';
  if (pathname.startsWith('/bounties/')) return 'Bounty Specification';
  return 'Bounty Network';
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    wallet,
    dataLoadError,
    refreshAll,
    globalSearch,
    setGlobalSearch,
    connectWallet,
    switchWalletAccount,
    switchToSepolia,
    authenticateWallet,
    disconnectWallet,
    pushToast,
  } = useBountyNetwork();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [walletDropdownOpen, setWalletDropdownOpen] = useState(false);
  const [currencyDropdownOpen, setCurrencyDropdownOpen] = useState(false);
  const [selectedCurrencySymbol, setSelectedCurrencySymbol] = useState<string>('ETH');
  const [tokenBalances, setTokenBalances] = useState<TokenBalanceSnapshot[]>(() =>
    SEPOLIA_SUPPORTED_TOKENS.map((t) => ({
      address: t.address,
      symbol: t.symbol,
      name: t.name,
      decimals: t.decimals,
      isNative: t.isNative,
      balanceDisplay: '0',
    }))
  );
  const [isRefreshingBalances, setIsRefreshingBalances] = useState(false);
  const [copied, setCopied] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);

  const walletRef = useRef<HTMLDivElement>(null);
  const currencyRef = useRef<HTMLDivElement>(null);
  const pageTitle = getPageTitle(location.pathname);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (walletRef.current && !walletRef.current.contains(e.target as Node)) {
        setWalletDropdownOpen(false);
      }
      if (currencyRef.current && !currencyRef.current.contains(e.target as Node)) {
        setCurrencyDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const refreshMultiBalances = useCallback(async () => {
    setIsRefreshingBalances(true);
    try {
      const snapshots = await escrowContractService.readSupportedTokenBalances(
        wallet.isConnected ? wallet.address : null
      );
      setTokenBalances(snapshots);
    } finally {
      setIsRefreshingBalances(false);
    }
  }, [wallet.isConnected, wallet.address]);

  useEffect(() => {
    void refreshMultiBalances();
  }, [refreshMultiBalances, wallet.balanceEth, wallet.chainId]);

  const activeCurrency = useMemo(() => {
    const matched =
      tokenBalances.find((t) => t.symbol === selectedCurrencySymbol) ?? tokenBalances[0];
    if (
      matched?.symbol === 'ETH' &&
      wallet.isConnected &&
      wallet.balanceEth !== null &&
      matched.balanceDisplay === '0'
    ) {
      const trimmedEth =
        wallet.balanceEth === '0.0000'
          ? '0'
          : wallet.balanceEth.replace(/\.?0+$/, '') || '0';
      return { ...matched, balanceDisplay: trimmedEth };
    }
    return matched;
  }, [tokenBalances, selectedCurrencySymbol, wallet.isConnected, wallet.balanceEth]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!location.pathname.startsWith('/explore') && !location.pathname.startsWith('/transactions')) {
      navigate('/explore');
    }
  };

  const handleCopyAddress = async () => {
    if (!wallet.address) return;
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      pushToast({ title: 'Wallet address copied', variant: 'info' });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({ title: 'Unable to copy address', variant: 'error' });
    }
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('se.umerkhan@gmail.com');
      setEmailCopied(true);
      pushToast({ title: 'Email copied', description: 'se.umerkhan@gmail.com', variant: 'info' });
      window.setTimeout(() => setEmailCopied(false), 1800);
    } catch {
      pushToast({ title: 'Unable to copy email', variant: 'error' });
    }
  };

  const renderNavGroup = (items: typeof MARKETPLACE_NAV) =>
    items.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded text-sm font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[#1B1B1F] text-[#F5F5F5] border border-[#29292E]'
                : 'text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#141416] border border-transparent'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FF7A1A]' : 'text-[#71717A]'}`}
              />
              <span>{item.label}</span>
            </>
          )}
        </NavLink>
      );
    });

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0B0B0D] border-r border-[#29292E]">
      {/* Brand Lockup */}
      <div className="px-5 h-16 flex items-center justify-between border-b border-[#29292E] shrink-0">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-[#F5F5F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A1A] rounded"
        >
          <div className="w-7 h-7 rounded bg-[#FF7A1A] flex items-center justify-center text-[#0B0B0D] font-display font-bold text-sm shrink-0">
            B
          </div>
          <div className="leading-tight">
            <span className="font-display text-sm font-bold tracking-tight block whitespace-nowrap">
              Bounty Network
            </span>
            <span className="text-[11px] text-[#A1A1AA] block whitespace-nowrap">
              By Umer Khan
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarCollapsed(true)}
          className="hidden lg:inline-flex p-1.5 text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#141416] rounded transition-colors"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#A1A1AA] hover:text-[#F5F5F5] rounded"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Action */}
      <div className="p-4">
        <Link
          to="/create"
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          Create Bounty
        </Link>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 px-3 space-y-6 overflow-y-auto" aria-label="Primary navigation">
        <div>
          <div className="px-3 pb-2 text-[11px] font-medium text-[#71717A]">
            Marketplace
          </div>
          <div className="space-y-1">{renderNavGroup(MARKETPLACE_NAV)}</div>
        </div>

        <div>
          <div className="px-3 pb-2 text-[11px] font-medium text-[#71717A]">
            Workspace
          </div>
          <div className="space-y-1">{renderNavGroup(WORKSPACE_NAV)}</div>
        </div>

        <div>
          <div className="px-3 pb-2 text-[11px] font-medium text-[#71717A]">
            Guidelines
          </div>
          <div className="space-y-1">{renderNavGroup(GUIDELINES_NAV)}</div>
        </div>
      </nav>

      {/* Protocol Footer */}
      <div className="p-4 border-t border-[#29292E] text-xs text-[#A1A1AA] space-y-1.5">
        <div className="font-medium text-[#F5F5F5]">For Queries &amp; Complaints</div>
        <div className="flex items-center justify-between gap-2">
          <a
            href="mailto: se.umerkhan@gmail.com"
            className="text-[11px] font-mono text-[#FF7A1A] hover:underline truncate"
          >
            se.umerkhan@gmail.com
          </a>
          <button
            type="button"
            onClick={handleCopyEmail}
            className="p-1 text-[#71717A] hover:text-[#F5F5F5] hover:bg-[#141416] rounded transition-colors shrink-0"
            aria-label="Copy support email"
            title="Copy email"
          >
            {emailCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F5F5F5] flex">
      {/* Desktop Sidebar */}
      {!sidebarCollapsed && (
        <aside className="hidden lg:block w-[244px] shrink-0 sticky top-0 h-screen">
          {SidebarContent}
        </aside>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[260px] max-w-[85vw] h-full z-50">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-[#0B0B0D]/95 backdrop-blur-xs border-b border-[#29292E] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-0.5 text-[#A1A1AA] hover:text-[#F5F5F5] rounded border border-[#29292E] bg-[#141416] shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden lg:inline-flex p-2 -ml-1 text-[#A1A1AA] hover:text-[#FF7A1A] rounded border border-[#29292E] bg-[#141416] transition-colors shrink-0"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <h1 className="font-display text-sm sm:text-lg font-semibold text-[#F5F5F5] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Search Input */}
            <form onSubmit={handleSearchSubmit} className="hidden md:block relative w-52 xl:w-64">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search challenges or addresses..."
                aria-label="Search challenges or addresses"
                className="w-full h-9 pl-8 pr-3 text-xs bg-[#141416] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none transition-colors"
              />
            </form>

            {/* Real Sepolia Multi-Currency Indicator & Balance Selector */}
            {wallet.isConnected && !wallet.isSepolia ? (
              <button
                type="button"
                onClick={switchToSepolia}
                className="h-9 px-2.5 sm:px-3 bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/50 text-[#F59E0B] rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Switch to Sepolia
              </button>
            ) : (
              <div className="relative" ref={currencyRef}>
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !currencyDropdownOpen;
                    setCurrencyDropdownOpen(nextOpen);
                    if (nextOpen) {
                      void refreshMultiBalances();
                    }
                  }}
                  aria-expanded={currencyDropdownOpen}
                  aria-label="Select Sepolia currency balance"
                  className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3 bg-[#141416] hover:bg-[#1B1B1F] border border-[#29292E] rounded text-xs text-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
                >
                  {wallet.isConnected && wallet.address ? (
                    <span className="font-mono text-[11px] tabular-nums flex items-center gap-1">
                      <span className="text-[#F5F5F5]">
                        {activeCurrency?.balanceDisplay ?? '0'}
                      </span>
                      <span className="text-[#FF7A1A] font-semibold">
                        {activeCurrency?.symbol ?? selectedCurrencySymbol}
                      </span>
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] font-semibold text-[#FF7A1A]">
                      {activeCurrency?.symbol ?? selectedCurrencySymbol}
                    </span>
                  )}
                  <ChevronDown className="w-3 h-3 text-[#A1A1AA] shrink-0" />
                </button>

                {currencyDropdownOpen && (
                  <div className="fixed inset-x-3 top-[68px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-68 bg-[#141416] border border-[#29292E] rounded-md shadow-2xl overflow-hidden z-50">
                    <div className="px-3.5 py-2.5 border-b border-[#29292E] flex items-center justify-between gap-2 bg-[#0B0B0D]">
                      <span className="text-xs font-semibold text-[#F5F5F5]">
                        Connected wallet balances
                      </span>
                      <button
                        type="button"
                        onClick={() => void refreshMultiBalances()}
                        disabled={isRefreshingBalances}
                        title="Refresh balances"
                        aria-label="Refresh coin balances"
                        className="p-1 text-[#A1A1AA] hover:text-[#FF7A1A] rounded transition-colors disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isRefreshingBalances ? 'animate-spin' : ''}`}
                        />
                      </button>
                    </div>

                    <div className="p-1.5 divide-y divide-[#29292E]/50">
                      {tokenBalances.map((coin) => {
                        const isSelected = coin.symbol === selectedCurrencySymbol;
                        const displayBalance =
                          coin.symbol === 'ETH' &&
                          wallet.isConnected &&
                          wallet.balanceEth !== null &&
                          coin.balanceDisplay === '0'
                            ? wallet.balanceEth === '0.0000'
                              ? '0'
                              : wallet.balanceEth.replace(/\.?0+$/, '') || '0'
                            : coin.balanceDisplay;

                        return (
                          <button
                            key={coin.address}
                            type="button"
                            onClick={() => {
                              setSelectedCurrencySymbol(coin.symbol);
                              setCurrencyDropdownOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded flex items-center justify-between gap-3 text-left transition-colors ${
                              isSelected
                                ? 'bg-[#FF7A1A]/10 text-[#F5F5F5]'
                                : 'hover:bg-[#1B1B1F] text-[#A1A1AA]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-mono text-xs font-semibold ${
                                    isSelected ? 'text-[#FF7A1A]' : 'text-[#F5F5F5]'
                                  }`}
                                >
                                  {coin.symbol}
                                </span>
                                {isSelected && (
                                  <Check className="w-3 h-3 text-[#FF7A1A] shrink-0" />
                                )}
                              </div>
                              <div className="text-[11px] text-[#71717A] truncate">
                                {coin.name}
                              </div>
                            </div>

                            <span
                              className={`font-mono text-xs tabular-nums shrink-0 ${
                                displayBalance !== '0'
                                  ? 'text-[#F5F5F5] font-medium'
                                  : 'text-[#71717A]'
                              }`}
                            >
                              {displayBalance} {coin.symbol}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Real MetaMask Connection Control */}
            <div className="relative" ref={walletRef}>
              {!wallet.isMetaMaskInstalled ? (
                <a
                  href="https://metamask.io/download/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 sm:gap-2 h-9 px-2.5 sm:px-3.5 bg-[#1B1B1F] hover:bg-[#242429] border border-[#29292E] text-[#F5F5F5] text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#FF7A1A] shrink-0" />
                  <span>Install MetaMask</span>
                </a>
              ) : wallet.isConnected && wallet.address ? (
                <>
                  <button
                    type="button"
                    onClick={() => setWalletDropdownOpen((prev) => !prev)}
                    className="flex items-center gap-1.5 sm:gap-2 h-9 px-2 sm:px-3 bg-[#141416] hover:bg-[#1B1B1F] border border-[#29292E] rounded text-xs font-medium text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[#FF7A1A] shrink-0" />
                    <span className="font-mono tabular-nums">
                      {formatAddress(wallet.address)}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                  </button>

                  {walletDropdownOpen && (
                    <div className="fixed inset-x-3 top-[68px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-72 bg-[#141416] border border-[#29292E] rounded-md shadow-2xl overflow-hidden z-50">
                      <div className="p-4 border-b border-[#29292E] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#F5F5F5]">
                            MetaMask Connected
                          </span>
                          <span className="font-mono text-[11px] text-[#FF7A1A]">
                            {wallet.isSepolia ? 'Sepolia' : `Chain ${wallet.chainId ?? '?'}`}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                          <span className="font-mono truncate">
                            {formatAddress(wallet.address, 10, 8)}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyAddress}
                            className="p-1 text-[#A1A1AA] hover:text-[#F5F5F5] rounded shrink-0"
                            aria-label="Copy wallet address"
                          >
                            {copied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-[#A1A1AA]">ETH Balance</span>
                          <span className="font-mono tabular-nums text-[#F5F5F5] font-medium">
                            {wallet.balanceEth ?? '0.0000'} ETH
                          </span>
                        </div>
                      </div>

                      <div className="p-2 border-b border-[#29292E] space-y-1">
                        {!wallet.authToken ? (
                          <button
                            type="button"
                            disabled={wallet.isAuthenticating}
                            onClick={() => {
                              void authenticateWallet();
                              setWalletDropdownOpen(false);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-[#FF7A1A] hover:bg-[#1B1B1F] rounded transition-colors"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            {wallet.isAuthenticating
                              ? 'Awaiting Signature...'
                              : 'Verify Ownership (Sign)'}
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 px-2.5 py-2 text-xs text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Signature Session Verified</span>
                          </div>
                        )}

                        <a
                          href={getEtherscanAddressUrl(wallet.address)}
                          target="_blank"
                          rel="noreferrer"
                          className="w-full flex items-center justify-between px-2.5 py-2 text-xs text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#1B1B1F] rounded transition-colors"
                        >
                          <span>View on Sepolia Etherscan</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <div className="p-2 space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            void switchWalletAccount();
                            setWalletDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-[#F5F5F5] hover:bg-[#1B1B1F] rounded transition-colors"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5 text-[#FF7A1A] shrink-0" />
                          Switch MetaMask Account
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            disconnectWallet();
                            setWalletDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5 shrink-0" />
                          Disconnect Session
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={wallet.isConnecting}
                  onClick={() => void connectWallet()}
                  className="flex items-center gap-1.5 sm:gap-2 h-9 px-2.5 sm:px-3.5 bg-[#FF7A1A] hover:bg-[#FF8F3D] text-[#0B0B0D] text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
                  {wallet.isConnecting ? 'Connecting...' : 'Connect Wallet'}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {dataLoadError && (
            <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded border border-[#F59E0B]/40 bg-[#141416] px-4 py-3 text-sm text-[#F5F5F5]">
              <span>{dataLoadError}</span>
              <button type="button" onClick={() => void refreshAll()} className="font-semibold text-[#F59E0B] hover:underline">
                Retry
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      <ToastContainer />
    </div>
  );
};
