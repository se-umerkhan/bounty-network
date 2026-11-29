import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, RotateCcw, Search } from 'lucide-react';
import { useBountyNetwork } from '../context/BountyNetworkContext';
import { getEffectiveBountyStatus } from '../services/bountyDomain';
import { BOUNTY_CATEGORIES, BountyCategory, BountyStatus } from '../types/bounty';
import { BountyCard } from '../components/BountyCard';

type SortOption =
  | 'newest'
  | 'highest_reward'
  | 'lowest_reward'
  | 'ending_soon'
  | 'most_submissions';

type StatusFilter =
  | 'All'
  | BountyStatus.Active
  | BountyStatus.UnderReview
  | BountyStatus.Completed
  | BountyStatus.Expired
  | BountyStatus.Refunded;

const EXPLORE_SORT_PREF_KEY = 'bn_explore_sort_pref_v1';
const VALID_SORTS: readonly SortOption[] = [
  'newest',
  'highest_reward',
  'lowest_reward',
  'ending_soon',
  'most_submissions',
];

function loadSortPreference(): SortOption {
  if (typeof window === 'undefined') return 'newest';
  try {
    const saved = window.localStorage.getItem(EXPLORE_SORT_PREF_KEY);
    if (saved && VALID_SORTS.includes(saved as SortOption)) {
      return saved as SortOption;
    }
  } catch {
    // Ignore
  }
  return 'newest';
}

export const ExploreBountiesPage: React.FC = () => {
  const { bounties, isLoading, globalSearch, setGlobalSearch } =
    useBountyNetwork();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialCategoryParam = searchParams.get('category');
  const validInitialCategory = BOUNTY_CATEGORIES.includes(
    initialCategoryParam as BountyCategory
  )
    ? (initialCategoryParam as BountyCategory)
    : 'All';

  const [selectedCategory, setSelectedCategory] = useState<BountyCategory | 'All'>(
    validInitialCategory
  );
  const [sortBy, setSortBy] = useState<SortOption>(loadSortPreference);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');

  useEffect(() => {
    try {
      window.localStorage.setItem(EXPLORE_SORT_PREF_KEY, sortBy);
    } catch {
      // Ignore
    }
  }, [sortBy]);

  useEffect(() => {
    const param = searchParams.get('category');
    if (param && BOUNTY_CATEGORIES.includes(param as BountyCategory)) {
      setSelectedCategory(param as BountyCategory);
    }
  }, [searchParams]);

  const handleSelectCategory = (cat: BountyCategory | 'All') => {
    setSelectedCategory(cat);
    if (cat === 'All') {
      searchParams.delete('category');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ category: cat }, { replace: true });
    }
  };

  const filteredBounties = useMemo(() => {
    const query = globalSearch.trim().toLowerCase();

    const list = bounties.filter((b) => {
      if (selectedCategory !== 'All' && b.category !== selectedCategory) return false;
      const effectiveStatus = getEffectiveBountyStatus(b);
      if (statusFilter !== 'All' && effectiveStatus !== statusFilter) return false;

      if (query) {
        const matchTitle = b.title.toLowerCase().includes(query);
        const matchDesc = b.shortDescription.toLowerCase().includes(query);
        const matchCategory = b.category.toLowerCase().includes(query);
        const matchCreator = b.creatorAddress.toLowerCase().includes(query);
        if (!matchTitle && !matchDesc && !matchCategory && !matchCreator) {
          return false;
        }
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'highest_reward':
          return b.rewardAmount - a.rewardAmount;
        case 'lowest_reward':
          return a.rewardAmount - b.rewardAmount;
        case 'ending_soon': {
          const now = Date.now();
          const aRem = new Date(a.deadline).getTime() - now;
          const bRem = new Date(b.deadline).getTime() - now;
          if (aRem > 0 && bRem <= 0) return -1;
          if (aRem <= 0 && bRem > 0) return 1;
          return aRem - bRem;
        }
        case 'most_submissions':
          return b.submissionCount - a.submissionCount;
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [bounties, selectedCategory, statusFilter, globalSearch, sortBy]);

  const resetFilters = () => {
    setSelectedCategory('All');
    setStatusFilter('All');
    setSortBy('newest');
    setGlobalSearch('');
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#29292E]">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F5] tracking-tight">
            Explore Bounties
          </h2>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Browse funded 48-hour Web3 challenges anchored on Ethereum Sepolia.
          </p>
        </div>
        <Link
          to="/create"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create Bounty
        </Link>
      </div>

      {/* Category Filter Tabs */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Bounty categories"
      >
        <button
          type="button"
          onClick={() => handleSelectCategory('All')}
          className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
            selectedCategory === 'All'
              ? 'bg-[#FF7A1A]/15 border-[#FF7A1A] text-[#FF7A1A]'
              : 'bg-[#141416] border-[#29292E] text-[#A1A1AA] hover:text-[#F5F5F5]'
          }`}
        >
          All Categories
        </button>
        {BOUNTY_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => handleSelectCategory(category)}
            className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === category
                ? 'bg-[#FF7A1A]/15 border-[#FF7A1A] text-[#FF7A1A]'
                : 'bg-[#141416] border-[#29292E] text-[#A1A1AA] hover:text-[#F5F5F5]'
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Search, Status & Sort Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-[#141416] border border-[#29292E] rounded-md p-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search by title, description, or creator address..."
            aria-label="Filter bounties by keyword"
            className="w-full h-9 pl-9 pr-3 text-sm bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="h-9 px-3 text-xs bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
          >
            <option value="All">Status: All</option>
            <option value={BountyStatus.Active}>Active</option>
            <option value={BountyStatus.UnderReview}>Under Review</option>
            <option value={BountyStatus.Completed}>Completed</option>
            <option value={BountyStatus.Expired}>Expired</option>
            <option value={BountyStatus.Refunded}>Refunded</option>
          </select>

          <select
            aria-label="Sort bounties"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="h-9 px-3 text-xs bg-[#0B0B0D] border border-[#29292E] focus:border-[#FF7A1A] rounded text-[#F5F5F5] focus:outline-none"
          >
            <option value="newest">Sort: Newest</option>
            <option value="highest_reward">Sort: Highest Reward</option>
            <option value="lowest_reward">Sort: Lowest Reward</option>
            <option value="ending_soon">Sort: Ending Soon</option>
            <option value="most_submissions">Sort: Most Submissions</option>
          </select>
        </div>
      </div>

      {/* Count & Clear */}
      <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
        <span className="tabular-nums">
          {isLoading
            ? 'Loading funded bounties...'
            : `Showing ${filteredBounties.length} of ${bounties.length} funded bounties`}
        </span>
        {(selectedCategory !== 'All' || statusFilter !== 'All' || globalSearch) && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 text-[#FF7A1A] hover:underline"
          >
            <RotateCcw className="w-3 h-3" />
            Clear filters
          </button>
        )}
      </div>

      {/* Grid or Empty State */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-56 bg-[#141416] border border-[#29292E] rounded-md p-5 animate-pulse"
            />
          ))}
        </div>
      ) : filteredBounties.length === 0 ? (
        <div className="bg-[#141416] border border-[#29292E] rounded-md py-16 px-6 text-center">
          <h3 className="font-display text-base font-semibold text-[#F5F5F5] mb-1.5">
            {bounties.length === 0 ? 'No funded bounties yet' : 'No matching bounties'}
          </h3>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-5">
            {bounties.length === 0
              ? 'Deploy the Sepolia escrow contract and publish the first funded challenge.'
              : 'Adjust your category, status, or search filters to view available challenges.'}
          </p>
          {bounties.length === 0 ? (
            <Link
              to="/create"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Bounty
            </Link>
          ) : (
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 text-xs font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredBounties.map((bounty) => (
            <BountyCard key={bounty.id} bounty={bounty} />
          ))}
        </div>
      )}
    </div>
  );
};
