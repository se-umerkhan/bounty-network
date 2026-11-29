import { useCallback, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BountyNetworkProvider } from './context/BountyNetworkContext';
import { Layout } from './components/Layout';
import { EscrowVaultSplash } from './components/EscrowVaultSplash';
import { OverviewPage } from './pages/OverviewPage';
import { ExploreBountiesPage } from './pages/ExploreBountiesPage';
import { BountyDetailPage } from './pages/BountyDetailPage';
import { CreateBountyPage } from './pages/CreateBountyPage';
import { SetupGuidePage } from './pages/SetupGuidePage';
import { WhatIsWeb3Page } from './pages/WhatIsWeb3Page';
import { MyBountiesPage } from './pages/MyBountiesPage';
import { MySubmissionsPage } from './pages/MySubmissionsPage';
import { TransactionsPage } from './pages/TransactionsPage';

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  return (
    <BrowserRouter>
      <BountyNetworkProvider>
        <EscrowVaultSplash visible={showSplash} onComplete={handleSplashComplete} />
        <Layout>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/explore" element={<ExploreBountiesPage />} />
            <Route path="/bounties/:id" element={<BountyDetailPage />} />
            <Route path="/create" element={<CreateBountyPage />} />
            <Route path="/setup" element={<SetupGuidePage />} />
            <Route path="/what-is-web3" element={<WhatIsWeb3Page />} />
            <Route path="/my-bounties" element={<MyBountiesPage />} />
            <Route path="/my-submissions" element={<MySubmissionsPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </BountyNetworkProvider>
    </BrowserRouter>
  );
}
