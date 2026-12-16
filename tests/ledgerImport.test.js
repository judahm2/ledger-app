import test from 'node:test';
import assert from 'node:assert/strict';
import { matchExistingLedgerCustomer, resolveLedgerCustomer, resolveUnpaidInvoice } from '../src/ledgerImport.js';

test('matches an existing customer using Ledger customer data', () => {
    const savedCustomer = {
        id: 'CUST-42',
        name: 'Taylor Example',
        company: 'Example Studio',
        email: 'taylor@example.test',
        phone: '+27 12 345 6789',
        address: 'Ledger address',
    };

    const result = matchExistingLedgerCustomer(
        { id: 'NEW-CLIENT', name: 'Taylor Example', email: 'TAYLOR@example.test' },
        [savedCustomer],
    );

    assert.equal(result.customer, savedCustomer);
    assert.equal(result.error, '');
});

test('prefers the exact saved company over a different contact-name match', () => {
    const requestedCompany = {
        id: 'CUST-42',
        name: 'Taylor Example',
        company: 'Example Studio',
        email: 'billing@example.test',
        address: 'Ledger address',
    };
    const otherCustomer = {
        id: 'CUST-99',
        name: 'Taylor Example',
        company: 'Taylor Consulting',
        email: 'taylor@consulting.test',
        address: 'Other Ledger address',
    };

    const result = matchExistingLedgerCustomer(
        { id: 'NEW-CLIENT', name: 'Taylor Example', company: 'Example Studio' },
        [otherCustomer, requestedCompany],
    );

    assert.equal(result.customer, requestedCompany);
    assert.equal(result.customer.address, 'Ledger address');
    assert.equal(result.error, '');
});

test('rejects ambiguous client name instead of selecting or creating a customer', () => {
    const result = matchExistingLedgerCustomer(
        { id: 'NEW-CLIENT', name: 'Example Studio' },
        [
            { id: 'CUST-1', company: 'Example Studio', name: 'Taylor' },
            { id: 'CUST-2', company: 'Other Co', name: 'Example Studio' },
        ],
    );

    assert.equal(result.customer, null);
    assert.match(result.error, /More than one saved Ledger customer/);
});

test('rejects an unmatched client without creating a Ledger customer', () => {
    const result = matchExistingLedgerCustomer({ name: 'Missing Client' }, []);

    assert.equal(result.customer, null);
    assert.match(result.error, /No exact saved Ledger customer/);
});

test('allows an explicitly supplied new contact and company to be added to Ledger', () => {
    const result = resolveLedgerCustomer(
        {
            id: 'NEW-CLIENT',
            name: 'Mrs H A Nkuna',
            company: 'Royal Social Services and Wellness Centre',
            email: 'office@example.test',
        },
        [],
        { allowNewClient: true, documentType: 'Quotation' },
    );

    assert.equal(result.isNew, true);
    assert.equal(result.error, '');
    assert.equal(result.customer.id, 'NEW-CLIENT');
    assert.equal(result.customer.name, 'Mrs H A Nkuna');
    assert.equal(result.customer.company, 'Royal Social Services and Wellness Centre');
});

test('does not create a new customer without explicit permission or both identity fields', () => {
    assert.match(
        resolveLedgerCustomer(
            { name: 'Mrs H A Nkuna', company: 'Royal Social Services' },
            [],
        ).error,
        /provide the contact and company details/,
    );
    assert.match(
        resolveLedgerCustomer(
            { name: 'Mrs H A Nkuna', company: '' },
            [],
            { allowNewClient: true },
        ).error,
        /provide both a contact name and company name/,
    );
    assert.match(
        resolveLedgerCustomer(
            { name: 'Mrs H A Nkuna', company: 'Royal Social Services' },
            [],
            { allowNewClient: true, documentType: 'Receipt' },
        ).error,
        /existing Ledger customer/,
    );
});

test('resolves a receipt to one unpaid invoice belonging to the matched Ledger customer', () => {
    const customer = { id: 'CUST-1' };
    const invoice = {
        documentType: 'Invoice',
        status: 'Outstanding',
        documentDetails: { docNo: 'RS-2026-001' },
        clientDetails: { id: 'CUST-1' },
    };

    const result = resolveUnpaidInvoice('', customer, [invoice]);

    assert.equal(result.invoice, invoice);
    assert.equal(result.error, '');
});

test('rejects paid and ambiguous receipt source invoices', () => {
    const customer = { id: 'CUST-1' };
    const paidInvoice = {
        documentType: 'Invoice',
        status: 'Paid',
        documentDetails: { docNo: 'RS-2026-001' },
        clientDetails: { id: 'CUST-1' },
    };

    assert.match(resolveUnpaidInvoice('RS-2026-001', customer, [paidInvoice]).error, /already marked paid/);
    assert.match(
        resolveUnpaidInvoice('', customer, [
            { ...paidInvoice, status: 'Outstanding' },
            { ...paidInvoice, documentDetails: { docNo: 'RS-2026-002' }, status: 'Outstanding' },
        ]).error,
        /More than one unpaid Ledger invoice/,
    );
});
