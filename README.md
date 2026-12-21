# n8n-nodes-billmore

n8n community node for [BillMore](https://billmore.com), the invoicing app. It creates and reads documents, contacts, products, and bookings, and it can start a workflow when a document or a contact is created.

The API is documented at [api-docs.billmore.com](https://api-docs.billmore.com).

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

## Installation

On a self-hosted n8n, open **Settings**, then **Community Nodes**, then **Install**, and enter:

```
n8n-nodes-billmore
```

After n8n has verified the package, it also shows up in the node panel under community nodes.

## Credentials

Create a key in the BillMore app under **Extensions**, then **API**. One key belongs to one company, and BillMore shows it only once. Paste it into the **BillMore API** credential. The node sends it as `Authorization: Bearer <key>`.

Saving the credential calls `GET https://api.billmore.com/v1/health`. A successful test means the key was accepted.

A key has permissions, chosen when it is created: read and write for documents, contacts, products, and accounting. A key with full access works for every operation of this node except **Send**. With a restricted key, an operation outside its permissions fails with status 403, and the error names the missing permission. Payments belong to their invoice or booking, so they need the document or accounting permission.

**Send** needs the email permission on that key, which cannot be chosen when creating a key. Without it, BillMore refuses the call. The node tells you to ask support@billmore.de to enable email sending.

## Rate limits

Each API key allows **5 requests per second**, a burst of **10**, and **5,000 requests per day**. The day runs from 00:00 to 24:00 UTC. The platform ceiling across all keys is 50 requests per second with a burst of 100.

A request over a limit fails with status 429: `Too Many Requests` for the per-second limit, `Limit Exceeded` once the daily quota is used up. After `Limit Exceeded`, requests are refused until 00:00 UTC.

On **BillMore Trigger**, set **Poll Times** to every 15 minutes. The field starts at every minute, and a check every minute can use up the daily quota.

A receipt upload must be a PDF or XML of **4 MB** or smaller.

## Operations

**BillMore** is the action node.

| Resource | Operations |
|---|---|
| Document | Get many, Get, Create, Update, Delete, Send, Cancel, Download file, Download cancellation file |
| Contact | Get many, Get, Create, Update, Delete |
| Product | Get many, Get, Create, Update, Delete |
| Accounting | Get many, Get, Create, Update, Delete, Upload receipt, Download receipt, Delete receipt |
| Payment | Get, Add, Settle, Reverse, Correct (for an invoice or a booking) |
| Company | Get the company, Get usage |

**BillMore Trigger** polls for new items.

| Event | What it does |
|---|---|
| New Document | Documents created since the last check. **Document Type** under **Options** limits it to one type, such as invoices. |
| New Contact | Contacts created since the last check |

The first real check only remembers the newest item, so existing records do not start the workflow. A manual test returns that newest item so you can map fields. Later checks send only newer items, oldest first. **Max Items** under **Options** defaults to 10. The rest wait for the next check. After a large import, a check reads back up to 5,000 items, so it uses more requests until the backlog is sent.

There is no booking trigger. The booking list is ordered by booking date, not by the time the booking was created.

## Usage

- Optional fields are under **Additional Fields** on Create, **Update Fields** on Update, and **Options** on Send, Cancel, and the trigger.
- A new document gets today's date. To use another day, choose **Set Date** under **Document Date**.
- Create and update send only the fields you fill in. A price is either net or gross. A document client is either an existing contact or details you type.
- A contact address is either three free lines or a structured address (street, postal code, city, address addition). **Address Format** on Contact Create and Update chooses the format, and **Additional Fields** or **Update Fields** then offer its fields. Only the fields of the chosen format are sent. On Update the picker starts at **Keep Current Address**, which leaves the address alone; choosing a format switches the contact to it. A client typed into a document has the same picker, **Client Address Format**. E-invoices need postal code and city: use the structured address, or put both into Address Line 2.
- For e-invoices a contact can have a **Buyer Reference** (Leitweg-ID), an **Electronic Address** with its scheme (without one BillMore uses the email address), and a **Default Export Type**. The default export type applies to documents created without one, for example in BillMore; Document Create in this node always sends its own **Export Type**. A client typed into a document has **Buyer Reference** and **Electronic Address** as well.
- To empty a field on Update, use **Clear Fields** in **Update Fields**. On a document it removes the introduction, notes, discount, buyer reference, or order reference, or sets the due date from the payment term again. Contacts, products, and bookings have the same option for their optional fields. The name, the contact type, the product title, and the price stay.
- **Idempotency Key** keeps a repeated run from creating a duplicate. It is under **Additional Fields** on every Create (document, contact, product, accounting entry) and under **Options** on the payment writes. Map a value that identifies what you create, for example the order ID of the source system. If the node runs again with the same key and the same data, BillMore returns the result of the first run; the same key with other data is refused. Keys are remembered for 24 hours, payment keys permanently. Without a key every run creates a new record, as before.
- Delete returns `{ "deleted": true }`.
- Downloads put the file on the binary property `data`, with the file name from the response. Add your storage or email node after the download and use that property.
- **Simplify** on Get and Get Many keeps the most useful fields for documents, contacts, and bookings.
- Document **Get Many** filters by document date, by the day an invoice was paid in full (**Paid From Date**, **Paid To Date**), and by due date (**Due Before**; with **Paid** set to No it lists overdue invoices). A partly paid invoice has no paid date and is not matched by the paid date filters. **Include Amounts** under **Options** adds `netAmount` and `vatAmount` to every document, so a report does not need one **Get** per document.
- Receipt upload reads the binary property you name (default `data`) and replaces the one receipt stored on that booking.
- **Payment** works for every company. The first part payment makes the company use individual payments for good; BillMore apps from before that feature then need an update. A write needs nothing but the payment: there is no **Get** to run first and no version to map (the **Expected Version** field was removed in 1.3.0). Amounts are entered in the currency and sent as cents. Set an **Idempotency Key** under **Options** if a re-run must not record a payment twice, for example the bank transaction ID together with the record ID; without one, a second run records the action again. A **Note** is stored but never returned: notes can be confidential, so the payment output has none.
- A booking position's **Reverse-Charge Rate** (§ 13b UStG) belongs on a reverse-charge account at tax rate 0; 0 means not set, and BillMore keeps the stored rate of a line whose account stays the same. A line that replaces a reverse-charge line under another account is refused until the rate is stated again; removing a stored rate is done in BillMore.

## Example workflows

Import a file from `workflows/` with the n8n menu **Import from File**, then choose your BillMore API credential on each BillMore node.

| File | What it shows |
|---|---|
| [workflows/new-document-to-storage.json](workflows/new-document-to-storage.json) | A new invoice is downloaded. Connect Google Drive, Dropbox, or S3 to the binary property `data`. |
| [workflows/order-to-invoice.json](workflows/order-to-invoice.json) | A POST to the webhook creates a PDF invoice and replies with its id and number. |
| [workflows/billmore-app-test.json](workflows/billmore-app-test.json) | Runs every operation once: company, contacts, documents, products, and accounting. Pick one of your contacts on **Create PDF invoice**, and set your own address on **Send invoice**, because it sends a real email. |

## Compatibility

Tested with n8n **2.36** and **2.49**. Record ids are placed in the URL by the node's code, not with the `toPathSegment` expression function: n8n before 2.39 does not have it, and version 1.0.0, which relied on it, called `/documents/` there and returned the list instead of one record.

## Development

```bash
npm install
npm run lint
npm test
npm run dev
```

`npm test` builds the TypeScript and runs the unit tests. `npm run dev` opens a local n8n with this node loaded. For local HTTP in a browser, start it with `N8N_SECURE_COOKIE=false npm run dev`.

## Releases

This repository is a read-only copy of a folder in BillMore's internal repository. Changes made here are overwritten by the next sync, so please open issues instead of pull requests.

A new `version` in `package.json` arrives here as a tag with the same number, for example `1.0.1`. That tag runs `publish.yml`, which publishes the package to npm with provenance. Do not run `npm run release` on your machine.

## Resources

- [BillMore API docs](https://api-docs.billmore.com)
- [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/installation/)
