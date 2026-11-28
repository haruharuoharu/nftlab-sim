# Seeker Connect (opt-in, Devnet only)

NFTLab Sim registers `@solana-mobile/seeker-connect-wallet-standard` **0.2.0** as a normal Wallet Standard wallet. Mint, transfer, redeem, certificate, and optional Anchor receipt signing continue through the existing WalletProvider/Umi paths. There is no Seeker-specific transaction submission or automatic retry.

## Enable after the operator agrees to the relay terms

The operator must review and agree to the Solana Mobile relay terms before using `relay.solanamobile.com`. This PR does not accept terms or deploy anything. The feature flag is a display/registration switch, not a record of legal acceptance.

- Official setup and relay requirement: <https://docs.solanamobile.com/solana-mobile-stack/seeker-connect-quickstart>
- Source: <https://github.com/solana-mobile/seeker-connect>

The feature is **disabled on the production Worker by default**. After agreement, start with the isolated HTTPS test Worker. From this branch (no merge required):

```sh
npm ci
npx wrangler whoami
npm run deploy:seeker-test
```

If `wrangler whoami` reports that you are not authenticated, run `npx wrangler login` on your own PC and select the Cloudflare account that owns `haruharuoharu.workers.dev`. The deployment prints a URL; the expected URL is <https://nftlab-sim-seeker-test.haruharuoharu.workers.dev/>. Open it in Chrome on Seeker. The test Worker uses its own URL for wallet approval and NFT metadata. It has no production analytics/D1 binding or PostgreSQL URL. Progress is saved separately in the browser because the test URL has a different origin. Do not use `npm run deploy:cloudflare` for this test.

For a deployment dry run, run `npm run build:seeker-test`, followed by `npx wrangler deploy --config wrangler.seeker-test.json --dry-run`. To end the real-device test, the account owner can delete the `nftlab-sim-seeker-test` Worker once its URL is no longer needed; deleting it does not remove any Devnet NFTs minted during the test.

After device acceptance, production activation is a separate step:

1. For Cloudflare, change `wrangler.json` → `vars.NEXT_PUBLIC_SEEKER_CONNECT_ENABLED` from `"false"` to `"true"`.
2. Build and deploy using the existing `npm run deploy:cloudflare` procedure. Changing only a runtime variable is insufficient: Next.js inlines `NEXT_PUBLIC_*` values when building. The Cloudflare build takes these values from `wrangler.json`, overriding local environment files.
3. To disable, set the flag to `"false"` and rebuild/redeploy. The ordinary wallet path remains available.

For a local Next.js preview, set `NEXT_PUBLIC_SEEKER_CONNECT_ENABLED=true` in the build/start environment instead. This is suitable for mocked UI tests. Real Seeker verification must use an HTTPS deployment reachable from the phone.

The SDK configuration is in `lib/seeker-connect.ts`:

| Setting | Value |
|---|---|
| `identity.name` | `NFTLab Sim` |
| `identity.uri` | Build-time `NEXT_PUBLIC_APP_URL` (test Worker URL for the test build), otherwise `https://nftlab-sim.haruharuoharu.workers.dev/` |
| `identity.icon` | `/logo.svg` |
| `relayDomain` | `relay.solanamobile.com` |
| `chain` | `solana:devnet` (explicit; SDK default is Mainnet) |

## Display and connection behavior

- Enabled Android browsers receive “Connect with Seeker” and the ordinary wallet choice in the Devnet view. Android detection is not Seeker device attestation; the caption explicitly says it is for Seeker devices.
- Desktop/iOS do not register this SDK wallet. Non-Seeker Android users can continue with another wallet; an unsuccessful Seeker attempt is not retried automatically.
- Wallet registration is lazy/client-only and happens once per page, including React Strict Mode mounts. Registering alone does not connect to the relay or open a wallet. `autoConnect` stays false.
- The direct button synchronously selects the registered adapter and calls the existing WalletProvider connection method within the user gesture. First-time wallet approval still requires an action in the wallet.
- The existing automatically created Mobile Wallet Adapter instance is retained where present. Otherwise the new Standard wallet's `Installed` status would make Wallet Adapter reclassify Android as desktop-like and remove that fallback.
- App captions and recovery hints are Japanese/English. The SDK's own progress/error dialogs retain the SDK's English wording.
- The SDK caches its wallet-issued authorization in browser storage; the wrapper only restores Devnet authorizations and uses memory if storage fails. Disconnect clears the authorization cache. No authorization token, address, or signature is added to analytics.

## Automated checks

```sh
npm test
npm run typecheck
NEXT_PUBLIC_SEEKER_CONNECT_ENABLED=true npm run build
NEXT_PUBLIC_SEEKER_CONNECT_ENABLED=true npm run test:e2e
npm run build:cloudflare
npm run dry-run:cloudflare
```

CI enables the flag for the application/browser job, using mock wallets and RPCs. New tests cover real SDK registration on Devnet without opening the relay, one-click standard-adapter selection/connection, no auto-connect after reload, failed association and fallback, Android MWA retention, and desktop/iOS exclusion. Mocked browser tests are not a substitute for the real Seeker wallet or relay test below.

## Seeker real-device acceptance checklist

Record phone/browser/wallet versions, language, and outcome. Use test assets only; keep the same browser so progress remains available.

1. After operator agreement, enable the flag and open the HTTPS deployment in Chrome on Seeker. Start in simulation: the Seeker button must only appear after selecting **Try on Devnet**.
2. Switch between Japanese/English. Tap **Connect with Seeker** once in the app. Approve in the wallet and return. Verify the app shows the selected wallet address and the Devnet balance/funding guide. Verify the wallet request is for Devnet.
3. Complete the ticket quiz, mint, use the one-wallet practice transfer/return, and redeem. Approve each request as needed. Confirm each transaction in Explorer with `cluster=devnet`.
4. Complete the loyalty and membership exercises in order, then issue the completion NFT. If the existing Anchor receipt is enabled, verify that signature too. Confirm the NFT/receipt address links open on Devnet.
5. Reload: progress remains, but the wallet is not automatically connected. Reconnect and verify the correct account. Disconnect, then select an alternative wallet through the normal picker; verify the displayed account changes.
6. Cancel a connection/approval and test loss of connectivity. The screen must permit deliberate retry or another wallet. There must be no automatic mint/transfer/certificate retry. If a signed transaction is pending, use the existing recovery action before starting another one.
7. On a non-Seeker Android phone, verify the ordinary wallet route still works. If “Connect with Seeker” fails, the explanation and alternative route remain usable.

## Desktop regression checklist

1. With the feature flag enabled, open desktop Chrome with the usual wallet extension. Verify no Seeker button or Seeker wallet entry appears.
2. In Devnet mode, select/connect the usual wallet, then run mint → practice transfer/return → redeem and issue a certificate after all three exercises. Check the optional receipt if enabled.
3. Change wallets, reject an approval, reload, and recover a pending transaction. Verify the existing behavior and no automatic transaction retry.
4. Check Japanese/English and narrow viewport layouts. With the flag disabled, confirm Android also retains the original wallet choice and no Seeker SDK registration occurs.

Real-device acceptance and production activation remain operator steps; this PR does not claim they are complete.
