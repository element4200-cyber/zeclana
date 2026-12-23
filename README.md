# ZECLANA

ZECLANA prepares native Zcash mainnet payment requests and displays public block data. Users can also bridge assets from Solana to native ZEC through NEAR Intents. ZECLANA issues no token and holds no wallet keys.

## Run and publish

Open index.html with the other files beside it. For a local HTTP preview, serve this directory with any static web server. With Python installed, run `python -m http.server 8080 --bind 127.0.0.1` here and open [the preview](http://127.0.0.1:8080/).

For production, upload this directory to an HTTPS static host. Set index.html as the default document. There is no build step, database, API key or RPC configuration. Keep the asset files beside index.html. The site's content security policy allows WebAssembly and connections to api.zecblock.com and 1click.chaindefuser.com. Set the HTTP response header `Content-Security-Policy: frame-ancestors 'none'` to prevent embedding on other sites. Avoid third-party scripts and analytics on payment pages.

## Solana to Zcash

Choose Bridge from Solana. Supported inputs are native SOL, USDC, USDT and the [Solana ZEC token](https://zechub.wiki/using-zcash/solswap) with mint A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS. The output is native ZEC. The [1Click provider](https://docs.near-intents.org/resources/chain-support) only supports transparent t1 and t3 payout addresses. The bridge does not accept shielded addresses. Shielding later leaves the original public payment visible.

1. Enter the amount, your transparent Zcash address and a Solana wallet you control for refunds. The quote request sends both addresses and the amount to 1Click, which can see your IP address. Anyone with the deposit address may be able to look up the swap.
2. Review the estimated payout, minimum payout and possible refund fee. ZECLANA adds no fee. The [provider fee schedule](https://docs.near-intents.org/integration/distribution-channels/1click-api/authentication) lists an extra 0.25% for unauthenticated quotes. Slippage tolerance is 1%.
3. Get deposit address requests a fresh signed quote. Recheck the final amounts and addresses. Only proceed if you accept the terms and current quote. Keep SOL for network fees. In your wallet, send the exact asset and amount once before the displayed deadline. Do not send other tokens, send from an exchange, or reuse the deposit address.
4. Save the deposit address and source transaction ID privately. Track transfer queries 1Click using that address and shows the provider's status. Check your wallet independently. If a payout is delayed, contact the provider and do not repeat the deposit.

This integration uses the public [1Click API](https://docs.near-intents.org/integration/distribution-channels/1click-api/quickstart/making-a-request) directly. No Helius RPC, partner API key or direct signing permission is required. Keep any future partner credential on a server. Read [1Click terms](https://docs.near-intents.org/security-compliance/terms-of-service) before use. Availability, rates and fees depend on the provider.

The site verifies 1Click quote signatures with the official SDK, matches the quote to the selected route and addresses, and checks expiry. It does not independently verify settlement. Signed dry quotes were tested for all four assets. Deposit, expiry and refund screens were tested with simulations. No funded transfer or live refund was tested.

## Payments

Send ZEC prepares a [ZIP 321 payment URI](https://zips.z.cash/zip-0321) and QR code. The payment link opens a registered Zcash wallet on devices that support it. On other devices, scan the code with a compatible wallet. Wallet support varies. Check the full address, amount, fee and shielded receiver in the wallet before signing.

Receive ZEC creates a request for an address you already control. Leave the amount empty to let the payer choose. The QR code and link disclose the address and any specified amount to anyone who sees them. Only your wallet can confirm receipt of a shielded payment.

The browser checks lowercase mainnet Unified addresses beginning with u1 that contain a recognized Orchard or Sapling receiver, and Sapling addresses beginning with zs1. The input limit is 1,024 characters. The wallet makes the final validity and spendability checks. A [Unified Address](https://zips.z.cash/zip-0316) may also include a transparent receiver. Check the selected receiver and source of funds. [Zcash privacy guide](https://zcash.readthedocs.io/en/latest/rtd_pages/addresses.html)

No private keys, recovery phrases, viewing keys or balance data are needed. The site retains only the motion preference in local storage. Before launch, verify the link and QR behavior on your intended wallets and platforms. The browser tests did not sign or broadcast a transaction. This code has not undergone an independent security audit.

## Explorer

The browser reads [ZecBlock's public API](https://zecblock.com/docs) once per minute while the page is visible, plus explicit searches and refreshes. The provider sees the visitor's IP address and the public identifiers they look up. The green dot indicates a recent block from that feed. It cannot confirm the health of the whole network. The page marks older data and reports outages. Payment requests work without this feed.

For higher traffic, cache recent blocks on a server you control, respect provider limits and change the API base in app.js and the connect-src policy in index.html. Keep paid API keys on the server. The search API expects ZecBlock's REST response format. A raw node RPC URL needs an adapter.

## If you want a built-in wallet

A wallet that displays shielded balances and signs transactions needs more than an RPC URL. Integrate maintained [Zcash wallet libraries](https://github.com/zcash/librustzcash), a compatible compact block service such as [lightwalletd backed by Zebra](https://github.com/ZcashFoundation/zebra/blob/main/book/src/user/lightwalletd.md), local note scanning and secure key storage. Provide recovery, fee review, signing, broadcast and transaction monitoring. Test on testnet and arrange an independent security review before handling mainnet funds.


## Files and licenses

- index.html, site.css and app.js contain the editable interface and logic.
- mark.svg and zeclana.png contain the combined mark and the hero artwork.
- addresses.js bundles [@elemental-zcash/zaddr_wasm_parser 0.2.0](https://www.npmjs.com/package/@elemental-zcash/zaddr_wasm_parser) under Apache 2.0. The bundle embeds the original WASM bytes and adds a mainnet receiver check. See Apache-2.0.txt.
- qrcode.js is [qrcode-generator 2.0.4](https://github.com/kazuhikoarase/qrcode-generator). See QR-LICENSE.txt.
- geist.woff2 is the Latin variable font from @fontsource-variable/geist 5.3.1. See Geist-LICENSE.txt.


The browser bundle also includes @defuse-protocol/one-click-sdk-typescript 0.1.26 and @solana/addresses 8.7.0. See NOTICE.txt for dependency notices.

## Deployment

Cloudflare Pages hosts zeclana.com by direct upload. Changes on GitHub do not automatically update production. Upload the site files at the archive root. The two social graphics and README.md can stay out of the production archive.
