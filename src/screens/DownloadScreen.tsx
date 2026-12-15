import React from 'react';
import { DownloadPage } from '../pages/DownloadPage';

// Keep the older lazy-screen entry on the same release and device logic as /download.
export function DownloadScreen({ onNavigate }: { onNavigate?: (path: string) => void }) {
  return <DownloadPage onNavigate={onNavigate ?? (path => window.location.assign(path))} />;
}
