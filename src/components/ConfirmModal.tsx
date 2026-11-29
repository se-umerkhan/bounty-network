import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  details?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isBusy = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isBusy, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md bg-[#141416] border border-[#29292E] rounded-md p-6">
        <div className="flex items-start justify-between gap-4 mb-3">
          <h3
            id="confirm-modal-title"
            className="font-display text-lg font-semibold text-[#F5F5F5]"
          >
            {title}
          </h3>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="p-1 text-[#A1A1AA] hover:text-[#F5F5F5] rounded transition-colors disabled:opacity-40"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#A1A1AA] leading-relaxed mb-4">{message}</p>

        {details && (
          <div className="mb-5 p-3.5 bg-[#0B0B0D] border border-[#29292E] rounded text-xs text-[#A1A1AA]">
            {details}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#1B1B1F] border border-[#29292E] rounded transition-colors whitespace-nowrap disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold text-[#0B0B0D] bg-[#FF7A1A] hover:bg-[#FF8F3D] rounded transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {isBusy ? 'Confirming in MetaMask...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
