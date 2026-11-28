"use client";
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton, useWalletModal } from '@solana/wallet-adapter-react-ui';
import { SEEKER_WALLET_NAME } from '@/lib/seeker-connect';
import { useLanguage } from './language-provider';
import { useSeekerConnectStatus } from './seeker-connect-registration';

export default function WalletControls() {
  const wallet = useWallet();
  const { locale, t } = useLanguage();
  const status = useSeekerConnectStatus();
  const { setVisible } = useWalletModal();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const currentConnect = useRef(wallet.connect);
  currentConnect.current = wallet.connect;
  const seeker = wallet.wallets.find(item => item.adapter.name === SEEKER_WALLET_NAME);
  const offer = status !== 'hidden' && status !== 'unavailable' && !wallet.connected;

  async function connectSeeker() {
    if (!seeker || inFlight.current || wallet.connecting || wallet.disconnecting) return;
    inFlight.current = true;
    setPending(true);
    setFailed(false);
    try {
      // Commit selection and provider listeners within the user gesture, then
      // use the same WalletProvider.connect() as every other wallet. A mount
      // effect would lose the browser's user activation needed for App Links.
      flushSync(() => wallet.select(seeker.adapter.name));
      await currentConnect.current();
    } catch {
      // Do not retry or log wallet errors/tokens. The SDK owns its interaction
      // dialogs; this hint keeps the ordinary wallet route easy to find.
      setFailed(true);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <div className="wallet-controls">
    <div className="wallet-control-buttons">
      {offer && <button className="seeker-connect-button" disabled={!seeker || pending || wallet.connecting || wallet.disconnecting}
        onClick={connectSeeker}>{pending || wallet.connecting ? t('接続中…') : locale === 'en' ? 'Connect with Seeker' : 'Seekerで接続'}</button>}
      {offer && (!wallet.wallet || wallet.wallet.adapter.name === SEEKER_WALLET_NAME)
        ? <button className="wallet-adapter-button wallet-adapter-button-trigger" disabled={pending || wallet.connecting || wallet.disconnecting}
          onClick={() => { setFailed(false); setVisible(true); }}>{locale === 'en' ? 'Other wallets' : 'ほかのウォレット'}</button>
        : <WalletMultiButton disabled={pending}>
        {wallet.connecting ? t('接続中…') : wallet.disconnecting ? t('切断中…') : wallet.connected && wallet.publicKey
          ? `${wallet.wallet?.adapter.name ?? 'Wallet'} · ${wallet.publicKey.toBase58().slice(0, 4)}…${wallet.publicKey.toBase58().slice(-4)}`
          : wallet.wallet ? locale === 'en' ? `Connect ${wallet.wallet.adapter.name}` : `${wallet.wallet.adapter.name}を接続` : t('ウォレットを選択')}
      </WalletMultiButton>}
    </div>
    {offer && <small>{locale === 'en' ? 'For Seeker devices. First connection requires wallet approval.' : 'Seeker端末向け。初回はウォレットでの承認が必要です。'}</small>}
    {((failed && !wallet.connected) || status === 'unavailable') && <small role="status">{locale === 'en'
      ? 'Seeker connection did not complete. Check your wallet, try again, or choose another wallet. No automatic retry.'
      : 'Seeker接続を完了できませんでした。ウォレットを確認して再試行するか、ほかのウォレットを選んでください。自動再試行は行いません。'}</small>}
  </div>;
}
