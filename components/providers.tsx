"use client";
import { ConnectionProvider, WalletProvider, type WalletContextState } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { useCallback, useState, type ReactNode } from 'react';
import '@solana/wallet-adapter-react-ui/styles.css';
import LanguageProvider from './language-provider';
import SeekerConnectRegistration from './seeker-connect-registration';
export const endpoint=process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com';
type Adapter = WalletContextState['wallets'][number]['adapter'];
export default function Providers({children}:{children:ReactNode}){
 const [wallets,setWallets]=useState<Adapter[]>([]);
 const preserveMobileFallback=useCallback((adapter:Adapter)=>setWallets(current=>current.includes(adapter)?current:[adapter]),[]);
 return <LanguageProvider><ConnectionProvider endpoint={endpoint}><WalletProvider wallets={wallets} autoConnect={false}><WalletModalProvider><SeekerConnectRegistration preserveMobileFallback={preserveMobileFallback}>{children}</SeekerConnectRegistration></WalletModalProvider></WalletProvider></ConnectionProvider></LanguageProvider>;
}
