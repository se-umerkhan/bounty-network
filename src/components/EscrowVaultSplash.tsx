import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';

interface EscrowVaultSplashProps {
  visible: boolean;
  onComplete: () => void;
}

export const EscrowVaultSplash: React.FC<EscrowVaultSplashProps> = ({ visible, onComplete }) => {
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      onComplete();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [visible, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="escrow-vault-splash"
          initial={{ opacity: 1, scale: 1 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{
            opacity: 0,
            scale: 1.025,
            transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] },
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#09090B] overflow-hidden select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Welcome to Bounty Network"
        >
          {/* Ambient radial metallic gold & warm orange glow */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 44%, rgba(251, 191, 36, 0.14) 0%, rgba(249, 115, 22, 0.09) 28%, rgba(9, 9, 11, 0) 64%)',
            }}
          />

          {/* Center Vault Emblem & Concentric Rings */}
          <div className="relative flex flex-col items-center px-6 text-center">
            <div className="relative w-36 h-36 flex items-center justify-center mb-8">
              {/* Outer thin metallic gold ring — rotates and snaps into alignment at 0.8s */}
              <motion.svg
                viewBox="0 0 144 144"
                className="absolute inset-0 w-full h-full"
                initial={{ rotate: -135, scale: 0.88, opacity: 0 }}
                animate={{ rotate: 0, scale: 1, opacity: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                aria-hidden="true"
              >
                <circle
                  cx="72"
                  cy="72"
                  r="66"
                  fill="none"
                  stroke="url(#vaultGoldRing)"
                  strokeWidth="1.25"
                  strokeDasharray="36 10 90 12"
                  strokeLinecap="round"
                />
                <defs>
                  <linearGradient id="vaultGoldRing" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.95" />
                    <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="#F97316" stopOpacity="0.95" />
                  </linearGradient>
                </defs>
              </motion.svg>

              {/* Inner thin warm orange ring — counter-rotates and snaps into alignment at 0.8s */}
              <motion.svg
                viewBox="0 0 144 144"
                className="absolute inset-0 w-full h-full"
                initial={{ rotate: 145, scale: 0.84, opacity: 0 }}
                animate={{ rotate: 0, scale: 1, opacity: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                aria-hidden="true"
              >
                <circle
                  cx="72"
                  cy="72"
                  r="52"
                  fill="none"
                  stroke="url(#vaultOrangeRing)"
                  strokeWidth="1.25"
                  strokeDasharray="58 14 48 14"
                  strokeLinecap="round"
                />
                <defs>
                  <linearGradient id="vaultOrangeRing" x1="100%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#F97316" stopOpacity="0.9" />
                    <stop offset="50%" stopColor="#FBBF24" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.85" />
                  </linearGradient>
                </defs>
              </motion.svg>

              {/* Soft vault lock pulse when rings align */}
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: [0, 0.45, 0], scale: [0.85, 1.12, 1.2] }}
                transition={{ delay: 0.72, duration: 0.9, ease: 'easeOut' }}
                className="absolute w-20 h-20 rounded-xl border border-[#FBBF24]/50"
              />

              {/* Centered Orange Rounded-Square "B" Brand Mark */}
              <motion.div
                initial={{ opacity: 0, scale: 0.82 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="relative w-16 h-16 rounded-xl flex items-center justify-center shadow-[0_0_32px_rgba(249,115,22,0.28)] border border-[#FBBF24]/35"
                style={{
                  background: 'linear-gradient(135deg, #FF7A1A 0%, #F97316 55%, #F59E0B 100%)',
                }}
              >
                <span className="font-display text-3xl font-bold text-[#09090B] tracking-tight">
                  B
                </span>
              </motion.div>
            </div>

            {/* Metallic Gold-to-Orange Title Reveal */}
            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-[1.18] pb-1.5 bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F97316] bg-clip-text text-transparent"
            >
              Welcome to Bounty Network
            </motion.h1>

            {/* Clean Protocol Sub-Label */}
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.68, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="mt-2 font-mono text-[11px] sm:text-xs tracking-[0.2em] text-[#A1A1AA] uppercase"
            >
              Get your tasks done under 48h
            </motion.p>
          </div>

          {/* Subtle Skip Button (Bottom-Right) */}
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4, duration: 0.4 }}
            onClick={onComplete}
            className="fixed bottom-6 right-6 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FBBF24] bg-[#141416]/80 hover:bg-[#1B1B1F] border border-[#29292E] rounded transition-colors"
          >
            <span>Skip</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </motion.button>

          {/* 4-Second Bottom Progress Bar */}
          <div className="fixed bottom-0 left-0 right-0 h-[3px] bg-[#1B1B1F]">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 4.0, ease: 'linear' }}
              className="h-full origin-left bg-gradient-to-r from-[#FBBF24] via-[#F59E0B] to-[#F97316]"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
