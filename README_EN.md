# FixLedger — Offline Repair-Shop Ticket Ledger

Offline repair tickets for phone/computer shops: intake, quote approval guard (blocks "ready for pickup" when the actual charge exceeds the approved quote by >10% and >¥20), 6-digit pickup codes with a check digit, warranty countdown, overdue/stale-pickup alerts, margin stats, paste import, CSV/JSON backup, printable list, PWA. No login; data stays in your browser.

Live: https://jk1186439-dotcom.github.io/fixledger-studio/ · MIT · Core logic in `core.js`, tests via `node test.js`.
