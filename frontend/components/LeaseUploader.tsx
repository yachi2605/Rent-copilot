'use client';

import { useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';

interface LeaseUploaderProps {
  onFileSelected: (file: File) => void;
  isLoading?: boolean;
}

export default function LeaseUploader({ onFileSelected, isLoading }: LeaseUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = useCallback(
    (file?: File) => {
      if (!file) return;
      if (file.type !== 'application/pdf') {
        alert('Please upload a PDF file.');
        return;
      }
      onFileSelected(file);
    },
    [onFileSelected]
  );

  return (
    <div className="rp-section space-y-4">
      <div>
        <label htmlFor="lease-pdf" className="block text-base font-semibold text-brand-ink">Choose a lease PDF</label>
        <p id="lease-pdf-help" className="mt-1 text-sm text-brand-muted">Select a text-based PDF. Scanned or unreadable pages may not be covered.</p>
      </div>
      <input
        id="lease-pdf"
        ref={inputRef}
        type="file"
        accept="application/pdf"
        aria-describedby="lease-pdf-help"
        className="sr-only"
        onChange={(event) => handleFile(event.target.files?.[0])}
      />
      <Button onClick={() => inputRef.current?.click()} disabled={isLoading} aria-controls="lease-pdf">
        {isLoading ? 'Reviewing lease…' : 'Select PDF to review'}
      </Button>
    </div>
  );
}
