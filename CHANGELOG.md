# Changelog

## 1.0.0

First release.

- **BillMore** action node for documents, contacts, products, accounting bookings, and the company profile and usage.
- Document create, update, send, cancel, and file download as PDF, Factur-X / ZUGFeRD, or XRechnung.
- **Clear Fields** on update empties optional fields of a document, contact, product, or booking. The name, the contact type, the product title, and the price stay. On a document it can also set the due date from the payment term again.
- Receipt upload and download on bookings.
- **BillMore Trigger** polls for new documents (optionally of one type) and new contacts. A backlog is sent oldest first, up to Max Items per check.
