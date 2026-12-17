# Changelog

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
