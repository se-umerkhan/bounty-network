import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  RotateCcw,
  ShieldCheck,
  Trophy,
  XCircle,
} from 'lucide-react';
import { BountyStatus, SubmissionStatus, TransactionStatus } from '../types/bounty';

export const BountyStatusBadge: React.FC<{ status: BountyStatus }> = ({ status }) => {
  switch (status) {
    case BountyStatus.Active:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF7A1A] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Active
        </span>
      );
    case BountyStatus.Funded:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          Funded
        </span>
      );
    case BountyStatus.UnderReview:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] whitespace-nowrap">
          <Eye className="w-3.5 h-3.5 shrink-0" />
          Under Review
        </span>
      );
    case BountyStatus.Completed:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
          <Trophy className="w-3.5 h-3.5 shrink-0" />
          Completed
        </span>
      );
    case BountyStatus.Refunded:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          Refunded
        </span>
      );
    case BountyStatus.Expired:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Expired
        </span>
      );
  }
};

export const SubmissionStatusLabel: React.FC<{ status: SubmissionStatus }> = ({ status }) => {
  switch (status) {
    case SubmissionStatus.Winner:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 whitespace-nowrap">
          <Trophy className="w-3.5 h-3.5 shrink-0" />
          Selected as Winner
        </span>
      );
    case SubmissionStatus.NotSelected:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          Not Selected
        </span>
      );
    case SubmissionStatus.Submitted:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF7A1A] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Submitted
        </span>
      );
  }
};

export const TransactionStatusLabel: React.FC<{ status: TransactionStatus }> = ({ status }) => {
  switch (status) {
    case TransactionStatus.Confirmed:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Confirmed
        </span>
      );
    case TransactionStatus.Pending:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pending
        </span>
      );
    case TransactionStatus.Failed:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Failed
        </span>
      );
  }
};
