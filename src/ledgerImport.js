const normalizeText = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
const normalizePhone = (value) => String(value || '').replace(/\D/g, '');

export function matchExistingLedgerCustomer(incoming, customers) {
    const savedCustomers = Array.isArray(customers) ? customers.filter((customer) => customer && typeof customer === 'object') : [];
    const matchAtTier = (predicate, description) => {
        const matches = savedCustomers.filter(predicate);
        if (matches.length === 1) return { customer: matches[0], error: '' };
        if (matches.length > 1) return { customer: null, error: `More than one saved Ledger customer matches by ${description}.` };
        return null;
    };

    const incomingId = String(incoming?.id || '').trim();
    if (incomingId && incomingId !== 'NEW-CLIENT') {
        const result = matchAtTier((customer) => String(customer.id || '') === incomingId, 'customer ID');
        if (result) return result;
    }

    const email = normalizeText(incoming?.email);
    if (email) {
        const result = matchAtTier((customer) => normalizeText(customer.email) === email, 'email');
        if (result) return result;
    }

    const phone = normalizePhone(incoming?.phone);
    if (phone) {
        const result = matchAtTier((customer) => normalizePhone(customer.phone) === phone, 'phone number');
        if (result) return result;
    }

    const names = new Set([normalizeText(incoming?.name), normalizeText(incoming?.company)].filter(Boolean));
    if (names.size) {
        const result = matchAtTier(
            (customer) => names.has(normalizeText(customer.name)) || names.has(normalizeText(customer.company)),
            'name or company',
        );
        if (result) return result;
    }

    const label = String(incoming?.company || incoming?.name || 'the requested client').trim();
    return {
        customer: null,
        error: `No exact saved Ledger customer matches "${label}". No document was created.`,
    };
}

export function resolveUnpaidInvoice(sourceDocumentNo, customer, documents) {
    const customerId = String(customer?.id || '');
    const invoicesForCustomer = (Array.isArray(documents) ? documents : []).filter(
        (document) =>
            document?.documentType === 'Invoice' &&
            String(document?.clientDetails?.id || '') === customerId,
    );
    const requestedNumber = String(sourceDocumentNo || '').trim().toLowerCase();
    const candidates = requestedNumber
        ? invoicesForCustomer.filter(
              (document) => String(document?.documentDetails?.docNo || '').trim().toLowerCase() === requestedNumber,
          )
        : invoicesForCustomer.filter(
              (document) =>
                  String(document?.status || '').toLowerCase() !== 'paid' &&
                  document?.documentDetails?.isPaid !== true,
          );

    if (candidates.length === 0) {
        return {
            invoice: null,
            error: requestedNumber
                ? `No matching Ledger invoice "${sourceDocumentNo}" was found for this client.`
                : 'No unpaid Ledger invoice was found for this client.',
        };
    }
    if (candidates.length > 1) {
        return {
            invoice: null,
            error: 'More than one unpaid Ledger invoice matches this client. Specify the invoice number.',
        };
    }

    const invoice = candidates[0];
    if (String(invoice.status || '').toLowerCase() === 'paid' || invoice.documentDetails?.isPaid === true) {
        return { invoice: null, error: `Ledger invoice "${invoice.documentDetails.docNo}" is already marked paid.` };
    }
    return { invoice, error: '' };
}
