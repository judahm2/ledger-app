# Ledger App

Ledger App is the source of truth for customers, invoices, quotations, and receipts. Its customer and document lists are currently stored in the signed-in browser profile's `localStorage`; Firebase is used for authentication, not ledger-data synchronization.

## Jarvis integration

Jarvis sends document requests to the Ledger App import route. The app reuses an exact saved customer match; if there is no match, it adds a new customer only when the request explicitly includes both a contact name and company. Ambiguous matches are rejected instead of creating a duplicate. It saves the document in the Ledger App, renders a PDF from the selected Ledger template, then returns the saved document and PDF through Jarvis's short-lived local callback. Jarvis only stores that returned PDF under `Documents/Jarvis Ledger`. Requests can contain multiple explicitly priced line items and a VAT rate, including 0%.

The callback must remain restricted to `127.0.0.1` and the `/ledger-document` path. Do not send customer records or PDF data to another host. A receipt import requires explicit full-payment confirmation and one unpaid invoice for the matched customer; the invoice is marked paid and the receipt links to its number.

Use the same browser profile that contains the Ledger data and is signed into the app. If the Ledger data is in another browser profile or device, the current app has no cloud ledger API to fetch it.

## Development

- `npm run dev` starts the Vite development server.
- `npm run test` runs Ledger import matching and receipt-source tests.
- `npm run lint` checks the source.
- `npm run build` creates the production bundle.
