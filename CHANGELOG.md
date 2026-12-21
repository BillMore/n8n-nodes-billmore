# Changelog

## 1.4.1

- BillMore API keys now have permissions per resource (read and write for documents, contacts, products, and accounting), chosen when a key is created. Keys that existed before keep full access, so nothing changes for a credential that works today.
- When a key lacks a permission, the error now says to create a key with that permission under Extensions, then API. Before, every permission error advised asking support to enable email sending, which is right only for **Send**.

## 1.4.0

- Document **Get Many** has three new filters: **Paid From Date** and **Paid To Date** for the day an invoice was paid in full, and **Due Before** for the due date. **Due Before** together with **Paid** set to No lists overdue invoices. Partly paid invoices have no paid date and are not matched by the paid date filters.
- Document **Get Many** has a new **Options** field with **Include Amounts**. It adds `netAmount` and `vatAmount` to every document, so a report no longer needs one **Get** per document. **Simplify** keeps both fields.
- Document **Get Many** now returns `paidNotes`.
- When the daily request quota of the API key is used up, the error now says that requests work again after 00:00 UTC.
- Contact **Create** and **Update** have an **Address Format** picker: **Address Lines** (the three free lines) or **Structured** (street, postal code, city, address addition). **Additional Fields** and **Update Fields** offer the address fields of the chosen format, and only those are sent. E-invoices need the structured address, or postal code and city in Address Line 2.
- On Contact **Update**, **Address Format** starts at **Keep Current Address**, which offers and sends no address field. A workflow saved with an earlier version that sets Address Line 1, 2, or 3 on Update no longer changes the address until you choose **Address Lines** there. Contact Create and the client typed into a document send what they sent before.
- Document **Create** and **Update** have a **Client Address Format** picker next to **Client Details**, with the same two formats.
- New contact fields for e-invoices: **Buyer Reference** (Leitweg-ID), **Default Export Type**, and **Electronic Address** with its scheme. **Client Details** on a document has **Buyer Reference** and **Electronic Address** too. **Clear Fields** on Contact Update lists the new fields.

## 1.3.0

- New **Idempotency Key**: under **Additional Fields** on Create for documents, contacts, products, and accounting entries, and under **Options** on payment Add, Settle, Reverse, and Correct. With a key, a repeated run with the same data is answered with the result of the first run instead of creating a duplicate or recording a payment twice. Keys are remembered for 24 hours, payment keys permanently. Without a key nothing changes.
- Payment **Add**, **Settle**, **Reverse**, and **Correct** no longer have **Expected Version**. The BillMore API has no payment version anymore, so there is no need to run **Get** first. A value saved in a workflow from 1.2.0 is ignored. The `version` field is gone from the payment output.
- **Idempotency Key** replaces the payment option **Operation ID**, so every operation uses the same field.
- With 1.2.0, a payment write that maps **Expected Version** from **Get** stops with an error once the API no longer returns `version`. Update to 1.3.0. A fixed number typed into the field keeps working, since the API ignores it.

## 1.2.0

- New **Payment** resource for invoices and bookings: **Get** the paid and open amount with the payment history, **Add** a payment, **Settle** the open balance, **Reverse** or **Correct** a payment. Works for every company. The first part payment makes the company use individual payments for good.
- Booking positions have a **Reverse-Charge Rate** (§ 13b UStG). The base is sent as the line amount. The position fields are now in alphabetical order.
- **Simplify** keeps `paymentStatus` (open, partial, paid) on documents and bookings.
- Payment notes can be sent but are not part of any output: the API does not return them.

## 1.1.2

- **Service Date End** is required when Service Date Type is Service Period, on Document Create and Update. The n8n review asked for this on Create. An expression that returns no end date stops with an error instead of sending a period without an end.

## 1.1.1

- Document Create has a **Document Date** picker: **Today**, or **Set Date** with a date field. The date is no longer in Additional Fields on Create. On Update it stays in Update Fields.
- On Document Create, Document Date and Service Date now come right after Document Type.
- A date field outside a collection ignored an expression that returns a date object, such as `{{ $now }}` or `{{ $today.minus({ days: 1 }) }}`. The service date, paid date, sent date, and custom status date were left out of the request, and a booking date was reported as missing. These expressions now work. `{{ $now.toISO() }}` and typed dates always worked.
- **Set Date** with a date that cannot be read now stops with an error instead of creating the document with today's date.

## 1.1.0

- Optional fields moved into **Additional Fields** on Create, **Update Fields** on Update, and **Options** on Send, Cancel, and the trigger. The n8n review asked for this layout. **Clear Fields** is now in Update Fields, and **Document Type** and **Max Items** on the trigger are under Options.
- Workflows saved with 1.0.x need their optional fields set again, because those fields have new places and names.
- The notice about Poll Times was removed from the trigger. The advice to poll every 15 minutes is in the trigger description and the README.
- The codex files now name the nodes `n8n-nodes-billmore.billmore` and `n8n-nodes-billmore.billmoreTrigger`.

## 1.0.1

- **Get** returned a list of records instead of the chosen one on n8n versions before 2.39. The record id was added to the URL with an expression function those versions do not have, so the request went to the list. Update, Delete, Send, Cancel, and the receipt operations failed there for the same reason. This affected documents, contacts, products, and accounting entries.
- An empty record id now stops the node with "Choose the … or enter its ID" instead of sending a request.

## 1.0.0

First release.

- **BillMore** action node for documents, contacts, products, accounting bookings, and the company profile and usage.
- Document create, update, send, cancel, and file download as PDF, Factur-X / ZUGFeRD, or XRechnung.
- **Clear Fields** on update empties optional fields of a document, contact, product, or booking. The name, the contact type, the product title, and the price stay. On a document it can also set the due date from the payment term again.
- Receipt upload and download on bookings.
- **BillMore Trigger** polls for new documents (optionally of one type) and new contacts. A backlog is sent oldest first, up to Max Items per check.
