"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useWallet, type WalletContextState } from '@solana/wallet-adapter-react';
import { registerSeekerWallet, shouldOfferSeekerConnect } from '@/lib/seeker-connect';

const SeekerContext = createContext<'hidden' | 'loading' | 'ready' | 'unavailable'>('hidden');

export default function SeekerConnectRegistration({ children, preserveMobileFallback }: {
  children: ReactNode;
  preserveMobileFallback: (adapter: WalletContextState['wallets'][number]['adapter']) => void;
}) {
  const [status, setStatus] = useState<'hidden' | 'loading' | 'ready' | 'unavailable'>('hidden');
  const { wallets } = useWallet();
  const fallback = wallets.find(item => item.adapter.name === 'Mobile Wallet Adapter')?.adapter;
  useEffect(() => {
    if (!shouldOfferSeekerConnect(process.env.NEXT_PUBLIC_SEEKER_CONNECT_ENABLED, navigator.userAgent)) return;
    let active = true;
    // Wallet Adapter otherwise removes its automatic MWA when the newly
    // registered Standard wallet reports Installed. Retain the original instance
    // (and its existing configuration) rather than replacing the connection path.
    if (fallback) preserveMobileFallback(fallback);
    setStatus('loading');
    registerSeekerWallet().then(() => { if (active) setStatus('ready'); })
      .catch(() => { if (active) setStatus('unavailable'); });
    return () => { active = false; };
  }, [fallback, preserveMobileFallback]);
  return <SeekerContext.Provider value={status}>{children}</SeekerContext.Provider>;
}

export const useSeekerConnectStatus = () => useContext(SeekerContext);
