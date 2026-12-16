import React, { useState, useRef, useEffect, useCallback } from 'react';
import { LogIn, FileText, Settings, Download, Upload, Plus, Search, Calendar, DollarSign, Users, Trash2, Edit, Save, User, Layout, ChevronDown, ImageIcon, User2, Menu, X, CheckCircle } from 'lucide-react';

// 1. IMPORT FIREBASE FUNCTIONS
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import html2pdf from 'html2pdf.js';
import { resolveLedgerCustomer, resolveUnpaidInvoice } from './ledgerImport.js';
import { normalizePdfColors } from './pdfColors.js';

// --- 1. FIREBASE & AUTH CONFIGURATION (Client-side) ---
const firebaseConfig = {
  apiKey: "AIzaSyCeSoePIKZLQgXSErE2vyjdmpzd2blhUhY",
  authDomain: "leger-app-228f2.firebaseapp.com",
  projectId: "leger-app-228f2",
  storageBucket: "leger-app-228f2.firebasestorage.app",
  messagingSenderId: "23840369680",
  appId: "1:23840369680:web:0ec69e2f99f2be288b6e95"
};

// 2. INITIALIZE FIREBASE
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);


// --- 2. DUMMY DATA STRUCTURES ---

const defaultBrandingSettings = {
    primaryColor: '#039dbf', // Revolit Blue
    accentColor: '#e9b318',  // Revolit Yellow
    companyName: 'REVOLIT SOLUTIONS',
    defaultTemplateStyle: 'StyleA',
    logoUrl: "https://image.url",
    companyInfo: {
        address: 'Address',
        phone: '064 546 8642',
        email: 'info@rs.co.za',
        vatNo: '91976412451',
    },
    paymentDetails: {
        accountHolder: 'REVOLIT SOLUTIONS',
        bankName: 'FNB',
        accountNumber: '00000000',
        paymentNote: 'Payment must be made in full before the due date.',
    },
    contactDetails: {
        contactName: 'Mr Mphela',
        contactPhone: '+27 64 546 8642',
        contactEmail: 'info@revolitsolutions.co.za',
        thankYouNote: 'Thank you for choosing us!',
    },
    templateBThankYou: 'Thank you for your business!',
};

const TemplateOptions = [
    { id: 'StyleA', name: 'Style A (Structured)', description: 'Classic Revolit layout with accent color boxes.' },
    { id: 'StyleB', name: 'Style B (Minimal)', description: 'Clean layout with a heavy bottom border.' },
    { id: 'StyleC', name: 'Style C (Monotone)', description: 'High contrast, black and white, professional lines.' },
    { id: 'StyleD', name: 'Style D (Vibrant Bar)', description: 'Full-height primary color sidebar.' },
    { id: 'StyleE', name: 'Style E (Solid Header)', description: 'Full-width primary color solid header block.' },
    { id: 'StyleF', name: 'Style F (Compact)', description: 'A condensed view for smaller transactions (Minimal look).' },
    { id: 'StyleG', name: 'Style G (Corporate)', description: 'Black-and-white professional look with a dark title bar.' },
    { id: 'StyleH', name: 'Style H (Elegant)', description: 'Centered header with thin accent lines and a serif feel.' },
    { id: 'StyleI', name: 'Style I (Dark Header)', description: 'Dark charcoal banner with accent-colored totals.' },
    { id: 'StyleJ', name: 'Style J (Accent Strip)', description: 'Light layout with a thick top accent strip and boxed totals.' },
];

// Document-number prefix = initials of the company name (REVOLIT SOLUTIONS -> RS)
const getCompanyPrefix = (companyName) => {
    const words = String(companyName || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    if (words.length === 0) return 'DOC';
    if (words.length === 1) return words[0].slice(0, 3);
    return words.map(w => w[0]).join('');
};

// Trailing sequence number of a document number (RS-2025-12-05-001 -> 1)
const getSequenceFromDocNo = (docNo) => {
    const n = parseInt(String(docNo || '').split('-').pop(), 10);
    return Number.isNaN(n) ? 0 : n;
};

const generateDateBasedID = (prefix, sequenceNum) => {
    const date = new Date();
    const YYYY = date.getFullYear();
    const MM = String(date.getMonth() + 1).padStart(2, '0');
    const DD = String(date.getDate()).padStart(2, '0');
    const num = String(sequenceNum).padStart(3, '0');
    return `${prefix}-${YYYY}-${MM}-${DD}-${num}`;
};

const sendJarvisCallback = async (callback, payload) => {
    const callbackUrl = new URL(callback?.url || '');
    if (
        callbackUrl.protocol !== 'http:' ||
        !['127.0.0.1', 'localhost'].includes(callbackUrl.hostname) ||
        callbackUrl.pathname !== '/ledger-document' ||
        callbackUrl.username ||
        callbackUrl.password ||
        callbackUrl.search ||
        callbackUrl.hash ||
        !callback?.token
    ) {
        throw new Error('Invalid Jarvis callback address.');
    }

    const response = await fetch(callbackUrl.href, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${callback.token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(`Jarvis callback returned HTTP ${response.status}.`);
};

const createLedgerPdfBase64 = async () => {
    const source = document.getElementById('document-template');
    if (!source) throw new Error('Ledger App could not find the document print view.');

    const printable = source.cloneNode(true);
    const sourceElements = [source, ...source.querySelectorAll('*')];
    const printableElements = [printable, ...printable.querySelectorAll('*')];

    await Promise.all(sourceElements.map(async (sourceElement, index) => {
        const printableElement = printableElements[index];
        const computedStyle = window.getComputedStyle(sourceElement);
        const properties = [];
        for (let styleIndex = 0; styleIndex < computedStyle.length; styleIndex += 1) {
            properties.push(computedStyle.item(styleIndex));
        }
        const normalizedStyles = await Promise.all(properties.map(async (property) => [
            property,
            await normalizePdfColors(computedStyle.getPropertyValue(property)),
        ]));
        normalizedStyles.forEach(([property, value]) => printableElement.style.setProperty(property, value));

        if (sourceElement instanceof HTMLInputElement && printableElement instanceof HTMLInputElement) {
            printableElement.value = sourceElement.value;
            printableElement.checked = sourceElement.checked;
        } else if (sourceElement instanceof HTMLTextAreaElement && printableElement instanceof HTMLTextAreaElement) {
            printableElement.value = sourceElement.value;
        } else if (sourceElement instanceof HTMLSelectElement && printableElement instanceof HTMLSelectElement) {
            printableElement.value = sourceElement.value;
        }
    }));

    Array.from(printable.querySelectorAll('*'))
        .filter((element) => element.classList.contains('print:hidden'))
        .forEach((element) => element.remove());
    [printable, ...printable.querySelectorAll('*')].forEach((element) => element.removeAttribute('class'));
    Object.assign(printable.style, {
        position: 'fixed',
        left: '-10000px',
        top: '0',
        width: '794px',
        maxWidth: '794px',
        backgroundColor: '#ffffff',
        zIndex: '-1',
    });
    document.body.appendChild(printable);

    try {
        const pdfBlob = await html2pdf()
            .set({
                margin: 10,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
                pagebreak: { mode: ['css', 'legacy'] },
            })
            .from(printable)
            .outputPdf('blob');
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = () => reject(new Error('Ledger App could not encode the PDF for Jarvis.'));
            reader.readAsDataURL(pdfBlob);
        });
    } finally {
        printable.remove();
    }
};

const getIDCycleYear = (date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    if (month === 0) {
        return year - 1;
    }
    return year;
};

const initialClient = {
    id: 'NEW-CLIENT',
    company: 'Client Company (Optional)',
    name: 'New Client Name',
    address: 'Street address',
    cityStateZip: 'State / City, Zip code',
    phone: 'Client Phone',
    email: 'Client Email',
};

const initialData = (docType = 'Invoice', id = null, defaultTemplate = 'StyleA', prefix = getCompanyPrefix(defaultBrandingSettings.companyName)) => ({
  id: id || `TEMP-${Date.now()}`,
  documentType: docType, // 'Invoice', 'Quotation', 'Receipt'
  status: docType === 'Receipt' ? 'Paid' : 'Draft',
  templateStyle: defaultTemplate,
  documentDetails: {
    docNo: generateDateBasedID(prefix, 999),
    date: new Date().toISOString().split('T')[0],
    terms: 'Due Upon Receipt',
    isPaid: docType === 'Receipt',
    stampText: docType === 'Receipt' ? 'RECEIPT - PAID' : '',
  },
  clientDetails: initialClient,
  lineItems: [
    { description: 'Service/Product Description', qty: 1, unitPrice: 100.00, amount: 100.00 },
  ],
  totals: {
    subtotal: 100.00,
    taxRate: 15,
    tax: 15.00,
    totalDue: 115.00,
  },
});

const tempSampleCustomers = [
    { id: 'CUST-001', company: 'Acme Corp', name: 'Wile E. Coyote', address: '123 Desert Rd', cityStateZip: 'Phoenix, AZ, 85001', phone: '555-1234', email: 'wile@acme.com' },
    { id: 'CUST-002', company: 'Stark Industries', name: 'Tony Stark', address: '10880 Malibu Point', cityStateZip: 'Malibu, CA, 90265', phone: '555-4321', email: 'tony@stark.com' },
    { id: 'CUST-003', company: 'Wayne Enterprises', name: 'Bruce Wayne', address: '1007 Mountain Drive', cityStateZip: 'Gotham, NJ, 07099', phone: '555-9876', email: 'bruce@wayne.com' },
];

const sampleLedger = [
    {
        ...initialData('Invoice', 'RS-2025-12-09-001'),
        status: 'Outstanding',
        templateStyle: 'StyleA',
        documentDetails: { ...initialData().documentDetails, docNo: 'RS-2025-12-05-001', date: '2025-12-05', isPaid: false, stampText: '' },
        clientDetails: tempSampleCustomers[0],
        totals: { subtotal: 500.00, taxRate: 15, tax: 75.00, totalDue: 575.00 },
        lineItems: [{ description: 'Annual Subscription', qty: 1, unitPrice: 500.00, amount: 500.00 }],
    },
    {
        ...initialData('Quotation', 'RS-2025-12-09-002'),
        status: 'Pending',
        templateStyle: 'StyleB',
        documentDetails: { ...initialData().documentDetails, docNo: 'RS-2025-12-08-002', date: '2025-12-08', isPaid: false, stampText: '' },
        clientDetails: tempSampleCustomers[1],
        totals: { subtotal: 1200.00, taxRate: 15, tax: 180.00, totalDue: 1380.00 },
        lineItems: [{ description: 'Consulting Services', qty: 10, unitPrice: 120.00, amount: 1200.00 }],
    },
    {
        ...initialData('Receipt', 'RS-2025-12-09-003'),
        status: 'Paid',
        templateStyle: 'StyleA',
        documentDetails: { ...initialData().documentDetails, docNo: 'RS-2025-12-01-003', date: '2025-12-01', isPaid: true, stampText: 'PAID' },
        clientDetails: tempSampleCustomers[2],
        totals: { subtotal: 300.00, taxRate: 15, tax: 45.00, totalDue: 345.00 },
        lineItems: [{ description: 'Website Maintenance', qty: 3, unitPrice: 100.00, amount: 300.00 }],
    },
];

const getInitialState = (key, fallbackValue) => {
    const stored = localStorage.getItem(key);
    if (stored) {
        try {
            const parsed = JSON.parse(stored);
            if (key === 'brandingSettings' && typeof parsed === 'object') {
                return {
                    ...fallbackValue,
                    ...parsed,
                    companyInfo: {
                        ...fallbackValue.companyInfo,
                        ...parsed.companyInfo
                    },
                    paymentDetails: {
                        ...fallbackValue.paymentDetails,
                        ...parsed.paymentDetails
                    },
                    contactDetails: {
                        ...fallbackValue.contactDetails,
                        ...parsed.contactDetails
                    },
                };
            }
            return parsed;
        } catch (e) {
            console.error(`Error parsing localStorage key "${key}":`, e);
            return fallbackValue;
        }
    }
    return fallbackValue;
};


// --- 3. CUSTOM COMPONENTS & UTILITIES ---

// File name used for print / Save as PDF: Type-DocNo-ClientCompany (falls back to client name)
const getDocumentFileName = (doc) => {
    const typeAbbr = { Invoice: 'Inv', Quotation: 'Quo', Receipt: 'Rec' }[doc.documentType] || 'Doc';
    const company = (doc.clientDetails?.company || '').trim();
    const hasCompany = company && company !== initialClient.company;
    const client = hasCompany ? company : (doc.clientDetails?.name || '').trim();
    return [typeAbbr, doc.documentDetails?.docNo, client]
        .filter(Boolean)
        .join('-')
        .replace(/[\\/:*?"<>|]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
};

const formatCurrency = (amount) => `R ${parseFloat(amount).toFixed(2)}`;

const ModalMessage = ({ message, isVisible, onClose, primaryColor }) => {
    if (!isVisible) return null;

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 flex items-center justify-center z-50">
            <div className="bg-white p-6 rounded-xl shadow-2xl w-80 text-center">
                <h3 className="text-xl font-bold mb-4" style={{ color: primaryColor }}>Action Successful</h3>
                <p className="text-gray-700 mb-6">{message}</p>
                <button
                    onClick={onClose}
                    className="text-white py-2 px-4 rounded-lg hover:opacity-80 transition font-semibold"
                    style={{ backgroundColor: primaryColor }}
                >
                    Close
                </button>
            </div>
        </div>
    );
};

const ClientDetailsBlock = ({ details, isEditable, onDetailChange, customers, onSelectCustomer, brandingSettings, style = 'modern' }) => {
    const { primaryColor } = brandingSettings;
    const isPreloadedCustomer = customers.some(c => c.id === details.id && details.id !== 'NEW-CLIENT');

    const blockClassName = style === 'minimal'
        ? "p-0 mb-4"
        : style === 'monotone'
        ? "p-4 mb-4 border-l-4 border-gray-900 bg-gray-50/50 rounded-r-lg"
        : "p-4 mb-4 border-l-4 bg-gray-50/50 rounded-r-lg";

    const blockStyle = style === 'minimal'
        ? {}
        : style === 'monotone'
        ? { borderLeftColor: '#000' }
        : { borderLeftColor: primaryColor };

    const titleStyle = style === 'monotone' ? { color: '#000' } : { color: primaryColor };

    return (
        <div className={blockClassName} style={blockStyle}>
            <h3 className="text-sm font-bold mb-2 uppercase" style={titleStyle}>Bill To</h3>

            {/* Customer Selection Dropdown - HIDDEN ON PRINT */}
            <div className="mb-4 print:hidden">
                <label className="flex text-xs font-semibold text-gray-700 mb-1 items-center">
                    <User size={14} className="mr-1" /> Select Existing Customer:
                </label>
                <select
                    onChange={(e) => onSelectCustomer(e.target.value)}
                    value={isPreloadedCustomer ? details.id : 'NEW-CLIENT'}
                    className="w-full p-2 border border-gray-300 rounded-lg text-xs bg-white focus:ring-1 transition"
                >
                    <option value="NEW-CLIENT" disabled={isPreloadedCustomer && isEditable}>
                        -- Select or Enter New Customer Details --
                    </option>
                    {customers.map(customer => (
                        <option key={customer.id} value={customer.id}>
                            {customer.name} ({customer.company})
                        </option>
                    ))}
                </select>
            </div>

            {/* Client Details Inputs */}
            {Object.entries(details).map(([key, value]) => (
                (key !== 'id') && (
                    <div
                        key={key}
                        className="text-xs flex mb-0.5"
                    >
                        <label className="capitalize font-semibold mr-2 min-w-[100px]">{key.replace(/([A-Z])/g, ' $1').replace('id', 'ID')}:</label>
                        <input
                            type="text"
                            value={value}
                            onChange={(e) => isEditable && onDetailChange('clientDetails', key, e.target.value)}
                            className={`flex-1 text-gray-700 p-0.5 ${isEditable ? 'border-b border-gray-300 focus:outline-none' : 'border-none bg-transparent'} print:border-none print:shadow-none print:bg-transparent`}
                            style={isEditable ? { borderBottomColor: primaryColor } : {}}
                            readOnly={!isEditable}
                        />
                    </div>
                )
            ))}
        </div>
    );
};

const LineItemsTable = ({ items, isEditable, onItemChange, onDeleteItem, onAddItem, brandingSettings, style = 'modern' }) => {
    const { primaryColor } = brandingSettings;

    let headerStyle = "px-4 py-3 text-left text-xs font-bold uppercase tracking-wider";
    let tableHeaderClasses = '';
    let tableHeaderInlineStyle = {};

    if (style === 'simple' || style === 'monotone') {
        tableHeaderClasses = "text-gray-700 bg-gray-100 border-b-2 border-gray-300";
        if (style === 'monotone') {
            tableHeaderClasses = "text-gray-900 bg-white border-b-2 border-gray-900";
        }
    } else {
        tableHeaderClasses = "text-white";
        tableHeaderInlineStyle = { backgroundColor: primaryColor };
    }

    return (
      <div className="mb-4 overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-300 rounded-lg overflow-hidden">
          <thead className={tableHeaderClasses} style={tableHeaderInlineStyle}>
            <tr>
              <th className={`${headerStyle} w-1/2`}>DESCRIPTION</th>
              <th className={`${headerStyle} text-center w-16`}>QTY</th>
              <th className={`${headerStyle} text-right w-24`}>UNIT PRICE (R)</th>
              <th className={`${headerStyle} text-right w-28`}>AMOUNT (R)</th>
              {isEditable && <th className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wider w-12 print:hidden"></th>}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {items.map((item, index) => (
              <tr key={index}>
                <td className="px-4 py-2">
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => onItemChange(index, 'description', e.target.value)}
                    className={`w-full text-xs text-gray-700 p-1 ${isEditable ? 'border-b border-gray-300 focus:outline-none' : 'border-none'} print:border-none print:shadow-none print:bg-transparent`}
                    style={isEditable ? { borderBottomColor: primaryColor } : {}}
                    readOnly={!isEditable}
                  />
                </td>
                <td className="px-4 py-2 text-center">
                  <input
                    type="number"
                    value={item.qty}
                    onChange={(e) => onItemChange(index, 'qty', e.target.value)}
                    className={`w-16 text-xs text-gray-700 text-center p-1 ${isEditable ? 'border-b border-gray-300 focus:outline-none' : 'border-none'} print:border-none print:shadow-none print:bg-transparent`}
                    style={isEditable ? { borderBottomColor: primaryColor } : {}}
                    readOnly={!isEditable}
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  <input
                    type="number"
                    value={item.unitPrice.toFixed(2)}
                    onChange={(e) => onItemChange(index, 'unitPrice', e.target.value)}
                    className={`w-24 text-xs text-gray-700 text-right p-1 ${isEditable ? 'border-b border-gray-300 focus:outline-none' : 'border-none'} print:border-none print:shadow-none print:bg-transparent`}
                    style={isEditable ? { borderBottomColor: primaryColor } : {}}
                    readOnly={!isEditable}
                  />
                </td>
                <td className="px-4 py-2 text-right text-xs font-bold" style={{ color: primaryColor }}>
                  {formatCurrency(item.qty * item.unitPrice)}
                </td>
                {isEditable && (
                  <td className="px-4 py-2 text-center print:hidden">
                    <button onClick={() => onDeleteItem(index)} className="text-red-500 hover:text-red-700 transition">
                      <Trash2 size={16} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {isEditable && (
          <button
            onClick={onAddItem}
            className="mt-4 hover:opacity-80 text-sm flex items-center font-bold p-2 transition duration-200 bg-gray-100 rounded-lg print:hidden"
            style={{ color: primaryColor }}
          >
            <Plus size={16} className="mr-1" /> Add Line Item
          </button>
        )}
      </div>
    );
};

const TotalsSummary = ({ totals, isEditable, onTotalChange, brandingSettings, style = 'modern' }) => {
    const { primaryColor } = brandingSettings;

    const finalRowColor = style === 'monotone' ? '#000' : primaryColor;
    const finalRowTextColor = style === 'monotone' ? 'text-gray-100' : 'text-white';
    const totalBoxBorder = style === 'monotone' ? 'border-2 border-gray-900' : 'border-2 border-gray-300';

    return (
        <div className="flex justify-end">
            <table className={`w-full sm:w-80 ${totalBoxBorder} rounded-lg overflow-hidden`}>
                <tbody>
                    <tr className="border-t border-gray-200">
                        <td className="py-1 px-2 text-xs font-medium">SUBTOTAL</td>
                        <td className="py-1 px-2 text-right text-xs">{formatCurrency(totals.subtotal)}</td>
                    </tr>
                    <tr>
                        <td className="py-1 px-2 text-xs font-medium flex items-center">
                            TAX RATE (%)
                        </td>
                        <td className="py-1 px-2 text-right text-xs">
                            <input
                                type="number"
                                value={totals.taxRate}
                                onChange={(e) => isEditable && onTotalChange('taxRate', e.target.value)}
                                className={`w-12 text-xs text-gray-700 text-right p-0.5 ${isEditable ? 'border-b border-gray-300 focus:outline-none bg-transparent' : 'border-none bg-transparent'} print:border-none print:shadow-none`}
                                style={{ borderBottomColor: isEditable ? primaryColor : undefined }}
                                readOnly={!isEditable}
                            />%
                        </td>
                    </tr>
                    <tr>
                        <td className="py-1 px-2 text-xs font-medium">TAX</td>
                        <td className="py-1 px-2 text-right text-xs">{formatCurrency(totals.tax)}</td>
                    </tr>
                    <tr className={`${finalRowTextColor} font-bold`} style={{ backgroundColor: finalRowColor }}>
                        <td className="p-3 text-base rounded-bl-lg">TOTAL DUE</td>
                        <td className="p-3 text-right text-base rounded-br-lg">{formatCurrency(totals.totalDue)}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
};

const EditableFooterInput = ({ label, section, fieldKey, value, type = 'text', readOnly, isEditable, handleTemplateDetailChange, primaryColor }) => (
    <div className='text-xs flex mb-0.5'>
        <span className='font-semibold mr-1 shrink-0'>{label}:</span>
        <input
            type={type}
            value={value}
            onChange={(e) => isEditable && handleTemplateDetailChange(section, fieldKey, e.target.value)}
            className={`flex-1 text-gray-700 p-0.5 ${isEditable ? 'border-b border-gray-300 focus:outline-none' : 'border-none bg-transparent'} print:border-none print:shadow-none print:bg-transparent`}
            style={isEditable ? { borderBottomColor: primaryColor } : {}}
            readOnly={!isEditable || readOnly}
        />
    </div>
);

// Shared footer: payment + contact details, editable in edit mode (used by every template)
const EditableFooter = ({ brandingSettings, isEditable, handleTemplateDetailChange, color, showThankYou = true, className = '' }) => {
    const { paymentDetails, contactDetails } = brandingSettings;
    const common = { isEditable, handleTemplateDetailChange, primaryColor: color };
    return (
        <div className={`flex flex-col sm:flex-row justify-between items-start text-xs space-y-4 sm:space-y-0 sm:space-x-8 ${className}`}>
            <div className="flex-1 w-full">
                <h3 className="text-sm font-bold mb-2 uppercase" style={{ color }}>Payment Details</h3>
                <EditableFooterInput label="Account Holder" section="brandingSettings.paymentDetails" fieldKey="accountHolder" value={paymentDetails.accountHolder} {...common} />
                <EditableFooterInput label="Bank" section="brandingSettings.paymentDetails" fieldKey="bankName" value={paymentDetails.bankName} {...common} />
                <EditableFooterInput label="Account Number" section="brandingSettings.paymentDetails" fieldKey="accountNumber" value={paymentDetails.accountNumber} {...common} />
                <EditableFooterInput label="Note" section="brandingSettings.paymentDetails" fieldKey="paymentNote" value={paymentDetails.paymentNote} {...common} />
            </div>
            <div className="flex-1 w-full">
                <h3 className="text-sm font-bold mb-2 uppercase" style={{ color }}>Contact Details</h3>
                <EditableFooterInput label="Contact" section="brandingSettings.contactDetails" fieldKey="contactName" value={contactDetails.contactName} {...common} />
                <EditableFooterInput label="Phone" section="brandingSettings.contactDetails" fieldKey="contactPhone" value={contactDetails.contactPhone} {...common} />
                <EditableFooterInput label="Email" section="brandingSettings.contactDetails" fieldKey="contactEmail" value={contactDetails.contactEmail} {...common} />
                {showThankYou && (
                    <div className="mt-3">
                        <EditableFooterInput label="Note" section="brandingSettings.contactDetails" fieldKey="thankYouNote" value={contactDetails.thankYouNote} {...common} />
                    </div>
                )}
            </div>
        </div>
    );
};

// Shared top-of-document stamp for paid receipts
const PaidStamp = ({ currentDoc, colorClass = 'text-green-500 border-green-500' }) => (
    currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' ? (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
            <span className={`text-8xl font-black opacity-20 transform -rotate-12 select-none border-4 p-8 rounded-xl ${colorClass}`}>
                {currentDoc.documentDetails.stampText}
            </span>
        </div>
    ) : null
);

// Module-level (stable identity) so inputs keep focus while typing
const docInputBase = {
    A: 'font-bold text-xs text-gray-700',
    B: 'font-normal text-xs text-gray-700',
    C: 'font-normal text-xs text-gray-900',
    E: 'font-normal text-xs text-gray-700',
};
const EditableDocInput = ({ variant = 'B', isEditable, primaryColor, value, onChange, className = '', readOnly, style = {}, type = 'text' }) => (
    <input
        type={type}
        value={value}
        onChange={onChange}
        className={`w-full p-0.5 ${docInputBase[variant]} ${className} ${isEditable ? `border-b ${variant === 'C' ? 'border-gray-400' : 'border-gray-300'} focus:outline-none bg-transparent` : 'border-none bg-transparent'} print:border-none print:bg-transparent print:shadow-none`}
        style={{ borderBottomColor: isEditable ? primaryColor : undefined, ...style }}
        readOnly={!isEditable || readOnly}
    />
);


// -------------------------------------------------------------
// Template Component 1: TemplateStyleA (Structured/Modern)
// -------------------------------------------------------------
const TemplateStyleA = ({ currentDoc, isEditable, handleTemplateDetailChange, customerList, handleSelectCustomer, handleLineItemChange, handleDeleteItem, handleAddItem, brandingSettings }) => {
    const { primaryColor, accentColor, logoUrl, companyName, companyInfo, paymentDetails, contactDetails } = brandingSettings;

    return (
        <div id="document-template" className="relative bg-white p-4 sm:p-10 max-w-4xl mx-auto shadow-2xl border border-gray-100 rounded-lg print:p-6 print:max-w-full print:mx-0 print:shadow-none print:border-none">

            {currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <span className="text-8xl font-black text-red-500 opacity-20 transform -rotate-12 select-none border-4 border-red-500 p-8 rounded-xl shadow-2xl">
                        {currentDoc.documentDetails.stampText}
                    </span>
                </div>
            )}

            <div className="flex flex-col sm:flex-row justify-between items-start mb-4">
                <div className="flex flex-col items-start max-w-sm mb-4 sm:mb-0">
                    <div className="mb-3">
                        <img
                            src={logoUrl}
                            alt="Company Logo"
                            className="w-auto max-w-[150px] max-h-[70px] rounded-lg object-contain"
                            onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='150' height='70'><rect width='150' height='70' fill='%23ccc'/><text x='75' y='40' font-size='12' text-anchor='middle' fill='%23666'>Logo Missing</text></svg>"; }}
                        />
                    </div>
                    <div className="text-left">
                        <p className="text-xl font-bold" style={{ color: primaryColor }}>
                            {companyName.split(' ')[0]} <span style={{ color: accentColor }}>{companyName.split(' ').slice(1).join(' ')}</span>
                        </p>
                        <p className="text-xs mt-1">Address: {companyInfo.address}</p>
                        <p className="text-xs">Phone: {companyInfo.phone}</p>
                        <p className="text-xs">Email: {companyInfo.email}</p>
                        <p className="text-xs">Vat No. {companyInfo.vatNo}</p>
                    </div>
                </div>

                <div className="text-left sm:text-right space-y-2 text-sm w-full sm:w-70">
                    <h2 className="text-2xl font-bold mb-4 uppercase" style={{ color: primaryColor }}>
                        {currentDoc.documentType}
                    </h2>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="text-left p-2 rounded-lg print:border-none print:bg-transparent" style={{ backgroundColor: `${accentColor}20`, border: `1px solid ${accentColor}` }}>
                            <p className="text-xs font-bold text-gray-500 uppercase">DOC NO</p>
                            <EditableDocInput variant="A" isEditable={isEditable} primaryColor={primaryColor}
                                value={currentDoc.documentDetails.docNo}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'docNo', e.target.value)}
                                style={{ color: accentColor }}
                            />
                        </div>
                        <div className="text-left p-2 rounded-lg print:border-none print:bg-transparent" style={{ backgroundColor: `${accentColor}20`, border: `1px solid ${accentColor}` }}>
                            <p className="text-xs font-bold text-gray-500 uppercase">CUSTOMER ID</p>
                            <EditableDocInput variant="A" isEditable={isEditable} primaryColor={primaryColor}
                                value={currentDoc.clientDetails.id}
                                onChange={(e) => isEditable && handleTemplateDetailChange('clientDetails', 'id', e.target.value)}
                                style={{ color: accentColor }}
                                readOnly={true}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="text-left p-2 rounded-lg print:border-none print:bg-transparent" style={{ backgroundColor: `${accentColor}20`, border: `1px solid ${accentColor}` }}>
                            <p className="text-xs font-bold text-gray-500 uppercase">DATE</p>
                            <EditableDocInput variant="A" isEditable={isEditable} primaryColor={primaryColor}
                                type="date"
                                value={currentDoc.documentDetails.date}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'date', e.target.value)}
                                className="font-bold p-0.5 text-gray-700 text-xs mt-1"
                                readOnly={!isEditable}
                            />
                        </div>
                        <div className="text-left p-2 rounded-lg print:border-none print:bg-transparent" style={{ backgroundColor: `${accentColor}20`, border: `1px solid ${accentColor}` }}>
                            <p className="text-xs font-bold text-gray-500 uppercase">TERMS</p>
                            <EditableDocInput variant="A" isEditable={isEditable} primaryColor={primaryColor}
                                value={currentDoc.documentDetails.terms}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'terms', e.target.value)}
                                className="font-bold p-0.5 text-gray-700 text-xs mt-1"
                                readOnly={!isEditable}
                            />
                        </div>
                    </div>
                </div>
            </div>

            <hr className="my-4" style={{ borderColor: primaryColor, borderTopWidth: '1px' }} />

            <ClientDetailsBlock
                details={currentDoc.clientDetails}
                isEditable={isEditable}
                onDetailChange={handleTemplateDetailChange}
                customers={customerList}
                onSelectCustomer={handleSelectCustomer}
                brandingSettings={brandingSettings}
            />

            <LineItemsTable
                items={currentDoc.lineItems}
                isEditable={isEditable}
                onItemChange={handleLineItemChange}
                onDeleteItem={handleDeleteItem}
                onAddItem={handleAddItem}
                brandingSettings={brandingSettings}
                style="modern"
            />

            <div className='max-w-full mx-auto'>
                <TotalsSummary
                    totals={currentDoc.totals}
                    isEditable={isEditable}
                    onTotalChange={(key, value) => handleTemplateDetailChange('totals', key, value)}
                    brandingSettings={brandingSettings}
                />
            </div>

            <hr className="my-6 border-gray-300" />

            <div className="flex flex-col sm:flex-row justify-between items-start text-xs space-y-4 sm:space-y-0">
                <div>
                    <h3 className="text-sm font-bold mb-2 uppercase" style={{ color: primaryColor }}>Payment Details</h3>
                    <EditableFooterInput label="Account Holder" section="brandingSettings.paymentDetails" fieldKey="accountHolder" value={paymentDetails.accountHolder} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                    <EditableFooterInput label="Bank" section="brandingSettings.paymentDetails" fieldKey="bankName" value={paymentDetails.bankName} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                    <EditableFooterInput label="Account Number" section="brandingSettings.paymentDetails" fieldKey="accountNumber" value={paymentDetails.accountNumber} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                    <EditableFooterInput label="Note" section="brandingSettings.paymentDetails" fieldKey="paymentNote" value={paymentDetails.paymentNote} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                </div>

                <div className="text-left sm:text-right">
                    <h3 className="text-sm font-bold mb-2 uppercase" style={{ color: primaryColor }}>Contact Details</h3>
                    <EditableFooterInput label="Contact" section="brandingSettings.contactDetails" fieldKey="contactName" value={contactDetails.contactName} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                    <EditableFooterInput label="Phone" section="brandingSettings.contactDetails" fieldKey="contactPhone" value={contactDetails.contactPhone} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                    <EditableFooterInput label="Email" section="brandingSettings.contactDetails" fieldKey="contactEmail" value={contactDetails.contactEmail} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />

                    <div className='mt-4'>
                        <EditableFooterInput label="Note" section="brandingSettings.contactDetails" fieldKey="thankYouNote" value={contactDetails.thankYouNote} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={primaryColor} />
                    </div>
                </div>
            </div>

            <div className='h-4 print:h-0'></div>
        </div>
    );
};


// -------------------------------------------------------------
// Template Component 2: TemplateStyleB (Minimal)
// -------------------------------------------------------------
const TemplateStyleB = ({ currentDoc, isEditable, handleTemplateDetailChange, customerList, handleSelectCustomer, handleLineItemChange, handleDeleteItem, handleAddItem, brandingSettings }) => {
    const { primaryColor, logoUrl, companyName, companyInfo, templateBThankYou } = brandingSettings;

    return (
        <div
            id="document-template"
            className="relative bg-white p-4 sm:p-10 max-w-4xl mx-auto shadow-lg rounded-lg print:p-6 print:max-w-full print:mx-0 print:shadow-none"
            style={{ borderBottomColor: primaryColor, borderBottomWidth: '4px', borderStyle: 'solid' }}
        >
            {currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <span className="text-9xl font-black text-green-500 opacity-20 transform -rotate-12 select-none border-4 border-green-500 p-10 rounded-xl shadow-2xl">
                        {currentDoc.documentDetails.stampText}
                    </span>
                </div>
            )}

            <div className="flex justify-between items-start mb-8">
                <div className="flex flex-col items-start max-w-sm">
                    <h2 className="text-4xl font-extrabold mb-4 uppercase" style={{ color: primaryColor }}>
                        {currentDoc.documentType}
                    </h2>

                    <div className="text-left mt-2">
                        <p className="text-sm font-bold text-gray-700 mb-1">{companyName}</p>
                        <p className="text-xs">{companyInfo.address}</p>
                        <p className="text-xs">Email: {companyInfo.email}</p>
                        <p className="text-xs">VAT No: {companyInfo.vatNo}</p>
                    </div>
                </div>

                <div className="flex flex-col items-end text-right space-y-4">
                    <div className="mb-3">
                        <img
                            src={logoUrl}
                            alt="Company Logo"
                            className="w-auto max-w-[120px] max-h-[60px] object-contain rounded-lg"
                            onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='60'><rect width='120' height='60' fill='%23ccc'/><text x='60' y='35' font-size='10' text-anchor='middle' fill='%23666'>Logo</text></svg>"; }}
                        />
                    </div>

                    <div className='p-4 border-l-4 border-r-4 text-xs space-y-1' style={{ borderColor: primaryColor }}>
                        <p><span className="font-bold">{currentDoc.documentType} No:</span>
                            <EditableDocInput variant="B" isEditable={isEditable} primaryColor={primaryColor}
                                value={currentDoc.documentDetails.docNo}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'docNo', e.target.value)}
                                className="inline w-auto ml-1 font-bold"
                            />
                        </p>
                        <p><span className="font-bold">Date:</span>
                            <input
                                type="date"
                                value={currentDoc.documentDetails.date}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'date', e.target.value)}
                                className={`w-auto ml-1 font-normal text-xs text-gray-700 p-0.5 ${isEditable ? 'border-b border-gray-300 focus:outline-none bg-transparent' : 'border-none bg-transparent'} print:border-none print:bg-transparent print:shadow-none`}
                                style={{ borderBottomColor: isEditable ? primaryColor : undefined }}
                                readOnly={!isEditable}
                            />
                        </p>
                        <p className="font-bold">Customer ID: {currentDoc.clientDetails.id}</p>
                    </div>
                </div>
            </div>

            <hr className="my-6 border-gray-300" />
            <div className='flex flex-col md:flex-row justify-between mb-8 p-0'>
                <div className="w-full md:w-1/2 md:pr-8 mb-4 md:mb-0">
                    <ClientDetailsBlock
                        details={currentDoc.clientDetails}
                        isEditable={isEditable}
                        onDetailChange={handleTemplateDetailChange}
                        customers={customerList}
                        onSelectCustomer={handleSelectCustomer}
                        brandingSettings={brandingSettings}
                        style="minimal"
                    />
                </div>

                <div className="w-full md:w-1/2 md:pl-8 mt-4 md:mt-0">
                    <h3 className="text-sm font-bold mb-2 uppercase text-gray-700">Additional Details</h3>
                    <div className="space-y-1">
                        <p className="text-xs">
                            <span className="font-semibold">Terms:</span>
                            <EditableDocInput variant="B" isEditable={isEditable} primaryColor={primaryColor}
                                value={currentDoc.documentDetails.terms}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'terms', e.target.value)}
                                className="inline w-3/4 ml-1"
                            />
                        </p>
                        <p className="text-xs">
                            <span className="font-semibold">Prepared By:</span>
                            <EditableDocInput variant="B" isEditable={isEditable} primaryColor={primaryColor}
                                value={brandingSettings.contactDetails.contactName}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.contactDetails', 'contactName', e.target.value)}
                                className="inline w-3/4 ml-1"
                            />
                        </p>
                    </div>
                </div>
            </div>

            <div className="mb-8">
                <LineItemsTable
                    items={currentDoc.lineItems}
                    isEditable={isEditable}
                    onItemChange={handleLineItemChange}
                    onDeleteItem={handleDeleteItem}
                    onAddItem={handleAddItem}
                    brandingSettings={brandingSettings}
                    style="simple"
                />
            </div>

            <div className="flex justify-end">
                <table className="w-full sm:w-80">
                    <tbody>
                        <tr>
                            <td className="py-1 px-2 text-xs font-medium text-right">SUBTOTAL</td>
                            <td className="py-1 px-2 text-right text-xs border-b border-gray-200">{formatCurrency(currentDoc.totals.subtotal)}</td>
                        </tr>
                        <tr>
                            <td className="py-1 px-2 text-xs font-medium text-right">TAX RATE (%)</td>
                            <td className="py-1 px-2 text-right text-xs border-b border-gray-200">
                                <EditableDocInput variant="B" isEditable={isEditable} primaryColor={primaryColor}
                                    type="number"
                                    value={currentDoc.totals.taxRate}
                                    onChange={(e) => isEditable && handleTemplateDetailChange('totals', 'taxRate', e.target.value)}
                                    className="w-12 inline text-right"
                                    readOnly={!isEditable}
                                />%
                            </td>
                        </tr>
                        <tr>
                            <td className="py-1 px-2 text-xs font-medium text-right">TAX</td>
                            <td className="py-1 px-2 text-right text-xs border-b border-gray-200">{formatCurrency(currentDoc.totals.tax)}</td>
                        </tr>
                        <tr className="font-bold border-t-2" style={{ borderColor: primaryColor }}>
                            <td className="p-3 text-base text-right" style={{ color: primaryColor }}>TOTAL DUE</td>
                            <td className="p-3 text-base text-right" style={{ color: primaryColor }}>{formatCurrency(currentDoc.totals.totalDue)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <hr className="my-8 border-gray-300" />
            <div className="text-center">
                <div className="text-sm font-bold" style={{ color: primaryColor }}>
                    {isEditable ? (
                        <input
                            type="text"
                            value={templateBThankYou}
                            onChange={(e) => handleTemplateDetailChange('brandingSettings', 'templateBThankYou', e.target.value)}
                            className="w-full text-center p-0.5 border-b border-gray-300 focus:outline-none bg-transparent"
                            style={{ borderBottomColor: primaryColor, color: primaryColor }}
                        />
                    ) : (
                        templateBThankYou
                    )}
                </div>
                <p className="text-xs text-gray-500 mt-2 mb-4">
                    Please ensure payment is made to the following account details.
                </p>
                <div className="text-left">
                    <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} showThankYou={false} />
                </div>
            </div>

            <div className='h-4 print:h-0'></div>
        </div>
    );
};


// -------------------------------------------------------------
// Template Component 3: TemplateStyleC (Monotone)
// -------------------------------------------------------------
const TemplateStyleC = ({ currentDoc, isEditable, handleTemplateDetailChange, customerList, handleSelectCustomer, handleLineItemChange, handleDeleteItem, handleAddItem, brandingSettings }) => {
    const { primaryColor, logoUrl, companyName, companyInfo, paymentDetails, contactDetails } = brandingSettings;

    return (
        <div id="document-template" className="relative bg-white p-4 sm:p-10 max-w-4xl mx-auto shadow-2xl border border-gray-900 rounded-lg print:p-6 print:max-w-full print:mx-0 print:shadow-none print:border-none">

            {currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <span className="text-8xl font-black text-gray-900 opacity-10 transform -rotate-12 select-none border-4 border-gray-900 p-8 rounded-xl shadow-2xl">
                        {currentDoc.documentDetails.stampText}
                    </span>
                </div>
            )}

            <div className="flex flex-col sm:flex-row justify-between items-start mb-8">
                <div className="flex flex-col items-start max-w-sm mb-4 sm:mb-0">
                    <h2 className="text-4xl font-extrabold mb-4 uppercase text-gray-900">
                        {currentDoc.documentType}
                    </h2>
                </div>

                <div className="text-left sm:text-right space-y-2 text-sm w-full sm:w-70">
                    <div className="flex flex-col items-end">
                        <img
                            src={logoUrl}
                            alt="Company Logo"
                            className="w-auto max-w-[150px] max-h-[70px] rounded-lg object-contain"
                            onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='150' height='70'><rect width='150' height='70' fill='%23ccc'/><text x='75' y='40' font-size='12' text-anchor='middle' fill='%23666'>Logo Missing</text></svg>"; }}
                        />
                        <p className="text-xl font-bold text-gray-900 mt-2">{companyName}</p>
                        <p className="text-xs">{companyInfo.address}</p>
                        <p className="text-xs">Phone: {companyInfo.phone}</p>
                        <p className="text-xs">Email: {companyInfo.email}</p>
                        <p className="text-xs">Vat No. {companyInfo.vatNo}</p>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 border border-gray-900 bg-white rounded-lg mb-8">
                <div className='col-span-1'>
                    <p className="text-xs font-bold text-gray-700 uppercase">DOC NO</p>
                    <EditableDocInput variant="C" isEditable={isEditable} primaryColor={primaryColor}
                        value={currentDoc.documentDetails.docNo}
                        onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'docNo', e.target.value)}
                        className="font-bold text-sm mt-1"
                    />
                </div>
                <div className='col-span-1'>
                    <p className="text-xs font-bold text-gray-700 uppercase">CUSTOMER ID</p>
                    <EditableDocInput variant="C" isEditable={isEditable} primaryColor={primaryColor}
                        value={currentDoc.clientDetails.id}
                        className="font-bold text-sm mt-1"
                        readOnly={true}
                    />
                </div>
                <div className='col-span-1'>
                    <p className="text-xs font-bold text-gray-700 uppercase">DATE</p>
                    <EditableDocInput variant="C" isEditable={isEditable} primaryColor={primaryColor}
                        type="date"
                        value={currentDoc.documentDetails.date}
                        onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'date', e.target.value)}
                        className="font-bold text-sm mt-1"
                    />
                </div>
                <div className='col-span-1'>
                    <p className="text-xs font-bold text-gray-700 uppercase">TERMS</p>
                    <EditableDocInput variant="C" isEditable={isEditable} primaryColor={primaryColor}
                        value={currentDoc.documentDetails.terms}
                        onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'terms', e.target.value)}
                        className="font-bold text-sm mt-1"
                    />
                </div>
            </div>

            <ClientDetailsBlock
                details={currentDoc.clientDetails}
                isEditable={isEditable}
                onDetailChange={handleTemplateDetailChange}
                customers={customerList}
                onSelectCustomer={handleSelectCustomer}
                brandingSettings={brandingSettings}
                style="monotone"
            />

            <LineItemsTable
                items={currentDoc.lineItems}
                isEditable={isEditable}
                onItemChange={handleLineItemChange}
                onDeleteItem={handleDeleteItem}
                onAddItem={handleAddItem}
                brandingSettings={brandingSettings}
                style="monotone"
            />

            <div className='max-w-full mx-auto'>
                <TotalsSummary
                    totals={currentDoc.totals}
                    isEditable={isEditable}
                    onTotalChange={(key, value) => handleTemplateDetailChange('totals', key, value)}
                    brandingSettings={brandingSettings}
                    style="monotone"
                />
            </div>

            <hr className="my-6 border-gray-900" />

            <div className="flex flex-col sm:flex-row justify-between items-start text-xs space-y-4 sm:space-y-0">
                <div>
                    <h3 className="text-sm font-bold mb-2 uppercase text-gray-900">Payment Details</h3>
                    <EditableFooterInput label="Account Holder" section="brandingSettings.paymentDetails" fieldKey="accountHolder" value={paymentDetails.accountHolder} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                    <EditableFooterInput label="Bank" section="brandingSettings.paymentDetails" fieldKey="bankName" value={paymentDetails.bankName} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                    <EditableFooterInput label="Account Number" section="brandingSettings.paymentDetails" fieldKey="accountNumber" value={paymentDetails.accountNumber} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                    <EditableFooterInput label="Note" section="brandingSettings.paymentDetails" fieldKey="paymentNote" value={paymentDetails.paymentNote} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                </div>

                <div className="text-left sm:text-right">
                    <h3 className="text-sm font-bold mb-2 uppercase text-gray-900">Contact Person Details</h3>
                    <EditableFooterInput label="Contact" section="brandingSettings.contactDetails" fieldKey="contactName" value={contactDetails.contactName} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                    <EditableFooterInput label="Phone" section="brandingSettings.contactDetails" fieldKey="contactPhone" value={contactDetails.contactPhone} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                    <EditableFooterInput label="Email" section="brandingSettings.contactDetails" fieldKey="contactEmail" value={contactDetails.contactEmail} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />

                    <div className='mt-4'>
                        <h3 className="text-sm font-bold mb-2 uppercase text-gray-900">Thank You Note</h3>
                        <EditableFooterInput label="Note" section="brandingSettings.contactDetails" fieldKey="thankYouNote" value={contactDetails.thankYouNote} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} primaryColor={'#000'} />
                    </div>
                </div>
            </div>

            <div className='h-4 print:h-0'></div>
        </div>
    );
};


// -------------------------------------------------------------
// Template Component 4: TemplateStyleD (Vibrant Left Bar)
// -------------------------------------------------------------
const TemplateStyleD = ({ currentDoc, isEditable, handleTemplateDetailChange, customerList, handleSelectCustomer, handleLineItemChange, handleDeleteItem, handleAddItem, brandingSettings }) => {
    const { primaryColor, accentColor, logoUrl, companyName, companyInfo, paymentDetails, contactDetails } = brandingSettings;

    return (
        <div id="document-template" className="relative bg-white max-w-4xl mx-auto shadow-2xl rounded-lg overflow-hidden print:max-w-full print:mx-0 print:shadow-none print:border-none">

            {currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <span className="text-8xl font-black text-green-500 opacity-20 transform -rotate-12 select-none border-4 border-green-500 p-8 rounded-xl shadow-2xl">
                        {currentDoc.documentDetails.stampText}
                    </span>
                </div>
            )}

            <div className="flex">
                <div className="w-48 p-4 text-white flex flex-col justify-start space-y-4" style={{ backgroundColor: primaryColor, minHeight: '800px' }}>
                    <h2 className="text-xl font-extrabold uppercase mb-2">{companyName}</h2>

                    <div className="text-sm space-y-1">
                        <p className="font-semibold">{companyInfo.address}</p>
                        <p>Phone: {companyInfo.phone}</p>
                        <p>Email: {companyInfo.email}</p>
                        <p>VAT No: {companyInfo.vatNo}</p>
                    </div>

                    <div className="mt-8 pt-4 border-t border-white/50 text-sm space-y-1">
                        <p className="font-semibold uppercase">Details:</p>
                        <p>Doc No: {currentDoc.documentDetails.docNo}</p>
                        <p>Date: {currentDoc.documentDetails.date}</p>
                        <p>Terms: {currentDoc.documentDetails.terms}</p>
                    </div>

                    <img
                        src={logoUrl}
                        alt="Company Logo"
                        className="w-auto max-w-[120px] max-h-[60px] object-contain rounded-lg mt-auto mb-4"
                        onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='60'><rect width='120' height='60' fill='%23aaa'/><text x='60' y='35' font-size='10' text-anchor='middle' fill='%23666'>Logo</text></svg>"; }}
                    />
                </div>

                <div className="flex-1 p-4 sm:p-10">
                    <div className="flex justify-between items-start mb-8 border-b-2 pb-4" style={{ borderBottomColor: accentColor }}>
                        <h1 className="text-4xl font-extrabold uppercase" style={{ color: primaryColor }}>
                            {currentDoc.documentType}
                        </h1>
                        <div className="text-right text-sm">
                            <p className="font-bold">Customer ID: {currentDoc.clientDetails.id}</p>
                            <p className="font-bold">Total Due: <span className='text-xl' style={{ color: primaryColor }}>{formatCurrency(currentDoc.totals.totalDue)}</span></p>
                        </div>
                    </div>

                    <ClientDetailsBlock
                        details={currentDoc.clientDetails}
                        isEditable={isEditable}
                        onDetailChange={handleTemplateDetailChange}
                        customers={customerList}
                        onSelectCustomer={handleSelectCustomer}
                        brandingSettings={brandingSettings}
                    />

                    <LineItemsTable
                        items={currentDoc.lineItems}
                        isEditable={isEditable}
                        onItemChange={handleLineItemChange}
                        onDeleteItem={handleDeleteItem}
                        onAddItem={handleAddItem}
                        brandingSettings={brandingSettings}
                        style="modern"
                    />

                    <div className='max-w-full mx-auto'>
                        <TotalsSummary
                            totals={currentDoc.totals}
                            isEditable={isEditable}
                            onTotalChange={(key, value) => handleTemplateDetailChange('totals', key, value)}
                            brandingSettings={brandingSettings}
                        />
                    </div>

                    <hr className="my-6 border-gray-300" />
                    <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />

                    <div className='h-4 print:h-0'></div>
                </div>
            </div>
        </div>
    );
};


// -------------------------------------------------------------
// Template Component 5: TemplateStyleE (Solid Header Block)
// -------------------------------------------------------------
const TemplateStyleE = ({ currentDoc, isEditable, handleTemplateDetailChange, customerList, handleSelectCustomer, handleLineItemChange, handleDeleteItem, handleAddItem, brandingSettings }) => {
    const { primaryColor, logoUrl, companyName, companyInfo, paymentDetails, contactDetails } = brandingSettings;

    return (
        <div id="document-template" className="relative bg-white max-w-4xl mx-auto shadow-2xl border border-gray-200 rounded-lg overflow-hidden print:max-w-full print:mx-0 print:shadow-none print:border-none">

            {currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <span className="text-8xl font-black text-green-500 opacity-20 transform -rotate-12 select-none border-4 border-green-500 p-8 rounded-xl shadow-2xl">
                        {currentDoc.documentDetails.stampText}
                    </span>
                </div>
            )}

            <div className="p-6 sm:p-8 text-white flex justify-between items-center" style={{ backgroundColor: primaryColor }}>
                <div className="flex items-center space-x-6">
                    <img
                        src={logoUrl}
                        alt="Company Logo"
                        className="w-auto max-w-[100px] max-h-[50px] object-contain rounded-lg"
                        onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='50'><rect width='100' height='50' fill='%23aaa'/><text x='50' y='30' font-size='10' text-anchor='middle' fill='%23fff'>Logo</text></svg>"; }}
                    />
                    <div>
                        <h1 className="text-3xl font-extrabold uppercase">{currentDoc.documentType}</h1>
                        <p className='text-sm font-semibold'>{companyName}</p>
                    </div>
                </div>

                <div className="text-right">
                    <p className='text-sm font-bold uppercase'>Doc No:</p>
                    <EditableDocInput variant="E" isEditable={isEditable} primaryColor={primaryColor}
                        value={currentDoc.documentDetails.docNo}
                        onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'docNo', e.target.value)}
                        className="inline w-auto ml-1 font-bold text-lg text-white"
                        style={{ borderBottomColor: 'white' }}
                    />
                </div>
            </div>

            <div className="p-4 sm:p-8">
                <div className="flex flex-col sm:flex-row justify-between mb-8 space-y-6 sm:space-y-0">
                    <div className="text-xs space-y-1 p-3 border border-gray-300 rounded-lg">
                        <h3 className="font-bold text-gray-700 uppercase mb-1">Our Details</h3>
                        <p>{companyInfo.address}</p>
                        <p>Tel: {companyInfo.phone} | Email: {companyInfo.email}</p>
                        <p>VAT No: {companyInfo.vatNo}</p>
                    </div>

                    <div className='sm:w-1/2'>
                        <ClientDetailsBlock
                            details={currentDoc.clientDetails}
                            isEditable={isEditable}
                            onDetailChange={handleTemplateDetailChange}
                            customers={customerList}
                            onSelectCustomer={handleSelectCustomer}
                            brandingSettings={brandingSettings}
                            style="minimal"
                        />
                    </div>
                </div>

                <div className="flex justify-end mb-8">
                    <div className='flex space-x-4 text-xs font-semibold p-3 border border-gray-300 rounded-lg'>
                        <p>Date:
                            <EditableDocInput variant="E" isEditable={isEditable} primaryColor={primaryColor}
                                type="date"
                                value={currentDoc.documentDetails.date}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'date', e.target.value)}
                                className="inline w-auto ml-1"
                            />
                        </p>
                        <p>Terms:
                            <EditableDocInput variant="E" isEditable={isEditable} primaryColor={primaryColor}
                                value={currentDoc.documentDetails.terms}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'terms', e.target.value)}
                                className="inline w-auto ml-1"
                            />
                        </p>
                    </div>
                </div>

                <LineItemsTable
                    items={currentDoc.lineItems}
                    isEditable={isEditable}
                    onItemChange={handleLineItemChange}
                    onDeleteItem={handleDeleteItem}
                    onAddItem={handleAddItem}
                    brandingSettings={brandingSettings}
                    style="modern"
                />

                <div className='max-w-full mx-auto mt-8'>
                    <TotalsSummary
                        totals={currentDoc.totals}
                        isEditable={isEditable}
                        onTotalChange={(key, value) => handleTemplateDetailChange('totals', key, value)}
                        brandingSettings={brandingSettings}
                    />
                </div>

                <hr className="my-6 border-gray-300" />
                <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />

                <div className='h-4 print:h-0'></div>
            </div>
        </div>
    );
};


// -------------------------------------------------------------
// Branding Settings Modal Component
// -------------------------------------------------------------
// -------------------------------------------------------------
// Shared helpers for Templates F - J
// -------------------------------------------------------------
const DocInput = ({ value, onChange, isEditable, color, className = '', type = 'text', readOnly = false }) => (
    <input
        type={type}
        value={value}
        onChange={onChange}
        className={`w-full p-0.5 text-xs bg-transparent ${className} ${isEditable && !readOnly ? 'border-b border-gray-300 focus:outline-none' : 'border-none'} print:border-none print:shadow-none`}
        style={{ borderBottomColor: isEditable ? color : undefined }}
        readOnly={!isEditable || readOnly}
    />
);

const LogoImg = ({ logoUrl, className = '' }) => (
    <img
        src={logoUrl}
        alt="Company Logo"
        className={`w-auto object-contain rounded-lg ${className}`}
        onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='60'><rect width='120' height='60' fill='%23ccc'/><text x='60' y='35' font-size='10' text-anchor='middle' fill='%23666'>Logo</text></svg>"; }}
    />
);

const MetaFields = ({ currentDoc, isEditable, handleTemplateDetailChange, color, labelClass = 'text-gray-500' }) => (
    <>
        {[
            { label: 'Doc No', section: 'documentDetails', key: 'docNo', value: currentDoc.documentDetails.docNo },
            { label: 'Date', section: 'documentDetails', key: 'date', value: currentDoc.documentDetails.date, type: 'date' },
            { label: 'Terms', section: 'documentDetails', key: 'terms', value: currentDoc.documentDetails.terms },
            { label: 'Customer ID', section: 'clientDetails', key: 'id', value: currentDoc.clientDetails.id, readOnly: true },
        ].map(f => (
            <div key={f.label}>
                <p className={`text-xs font-bold uppercase ${labelClass}`}>{f.label}</p>
                <DocInput
                    type={f.type || 'text'}
                    value={f.value}
                    readOnly={f.readOnly}
                    isEditable={isEditable}
                    color={color}
                    className="font-bold text-gray-800"
                    onChange={(e) => isEditable && handleTemplateDetailChange(f.section, f.key, e.target.value)}
                />
            </div>
        ))}
    </>
);

const ItemsAndTotals = ({ p, tableStyle, totalsStyle }) => (
    <>
        <LineItemsTable
            items={p.currentDoc.lineItems}
            isEditable={p.isEditable}
            onItemChange={p.handleLineItemChange}
            onDeleteItem={p.handleDeleteItem}
            onAddItem={p.handleAddItem}
            brandingSettings={p.brandingSettings}
            style={tableStyle}
        />
        <TotalsSummary
            totals={p.currentDoc.totals}
            isEditable={p.isEditable}
            onTotalChange={(key, value) => p.handleTemplateDetailChange('totals', key, value)}
            brandingSettings={p.brandingSettings}
            style={totalsStyle}
        />
    </>
);

const ClientBlock = ({ p, style }) => (
    <ClientDetailsBlock
        details={p.currentDoc.clientDetails}
        isEditable={p.isEditable}
        onDetailChange={p.handleTemplateDetailChange}
        customers={p.customerList}
        onSelectCustomer={p.handleSelectCustomer}
        brandingSettings={p.brandingSettings}
        style={style}
    />
);

// -------------------------------------------------------------
// Template Component 6: TemplateStyleF (Compact)
// -------------------------------------------------------------
const TemplateStyleF = (p) => {
    const { currentDoc, isEditable, handleTemplateDetailChange, brandingSettings } = p;
    const { primaryColor, logoUrl, companyName, companyInfo } = brandingSettings;
    return (
        <div id="document-template" className="relative bg-white p-4 sm:p-6 max-w-3xl mx-auto shadow-lg border border-gray-200 rounded-lg print:p-4 print:max-w-full print:mx-0 print:shadow-none print:border-none">
            <PaidStamp currentDoc={currentDoc} />
            <div className="flex justify-between items-center mb-3 pb-3 border-b-2" style={{ borderBottomColor: primaryColor }}>
                <div className="flex items-center space-x-3">
                    <LogoImg logoUrl={logoUrl} className="max-w-[80px] max-h-[40px]" />
                    <div className="text-xs">
                        <p className="text-sm font-bold" style={{ color: primaryColor }}>{companyName}</p>
                        <p>{companyInfo.address} | {companyInfo.phone}</p>
                        <p>{companyInfo.email} | VAT {companyInfo.vatNo}</p>
                    </div>
                </div>
                <h2 className="text-xl font-extrabold uppercase" style={{ color: primaryColor }}>{currentDoc.documentType}</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                <MetaFields currentDoc={currentDoc} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
            </div>
            <ClientBlock p={p} style="minimal" />
            <ItemsAndTotals p={p} tableStyle="simple" totalsStyle="modern" />
            <hr className="my-4 border-gray-300" />
            <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
        </div>
    );
};

// -------------------------------------------------------------
// Template Component 7: TemplateStyleG (Corporate)
// -------------------------------------------------------------
const TemplateStyleG = (p) => {
    const { currentDoc, isEditable, handleTemplateDetailChange, brandingSettings } = p;
    const { logoUrl, companyName, companyInfo } = brandingSettings;
    return (
        <div id="document-template" className="relative bg-white max-w-4xl mx-auto shadow-xl border border-gray-900 rounded-lg overflow-hidden print:max-w-full print:mx-0 print:shadow-none">
            <PaidStamp currentDoc={currentDoc} colorClass="text-gray-900 border-gray-900" />
            <div className="bg-gray-900 text-white px-8 py-4 flex justify-between items-center">
                <h2 className="text-3xl font-extrabold uppercase tracking-widest">{currentDoc.documentType}</h2>
                <LogoImg logoUrl={logoUrl} className="max-w-[110px] max-h-[50px] bg-white p-1" />
            </div>
            <div className="p-4 sm:p-8">
                <div className="flex flex-col sm:flex-row justify-between mb-6 text-xs">
                    <div>
                        <p className="text-base font-bold text-gray-900">{companyName}</p>
                        <p>{companyInfo.address}</p>
                        <p>Phone: {companyInfo.phone}</p>
                        <p>Email: {companyInfo.email}</p>
                        <p>VAT No: {companyInfo.vatNo}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-2 mt-4 sm:mt-0 p-3 border border-gray-900">
                        <MetaFields currentDoc={currentDoc} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color="#000" labelClass="text-gray-700" />
                    </div>
                </div>
                <ClientBlock p={p} style="monotone" />
                <ItemsAndTotals p={p} tableStyle="monotone" totalsStyle="monotone" />
                <hr className="my-6 border-gray-900" />
                <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color="#000" />
            </div>
        </div>
    );
};

// -------------------------------------------------------------
// Template Component 8: TemplateStyleH (Elegant / Centered)
// -------------------------------------------------------------
const TemplateStyleH = (p) => {
    const { currentDoc, isEditable, handleTemplateDetailChange, brandingSettings } = p;
    const { primaryColor, accentColor, logoUrl, companyName, companyInfo } = brandingSettings;
    return (
        <div id="document-template" className="relative bg-white p-6 sm:p-12 max-w-4xl mx-auto shadow-lg border border-gray-100 rounded-lg font-serif print:p-6 print:max-w-full print:mx-0 print:shadow-none print:border-none">
            <PaidStamp currentDoc={currentDoc} />
            <div className="text-center mb-6">
                <div className="flex justify-center mb-2"><LogoImg logoUrl={logoUrl} className="max-w-[110px] max-h-[55px]" /></div>
                <p className="text-2xl font-bold tracking-widest uppercase" style={{ color: primaryColor }}>{companyName}</p>
                <p className="text-xs text-gray-600">{companyInfo.address} &bull; {companyInfo.phone} &bull; {companyInfo.email}</p>
                <p className="text-xs text-gray-600">VAT No: {companyInfo.vatNo}</p>
                <div className="flex items-center justify-center mt-4">
                    <div className="flex-1 h-px" style={{ backgroundColor: accentColor }}></div>
                    <h2 className="mx-4 text-xl uppercase tracking-[0.4em]" style={{ color: primaryColor }}>{currentDoc.documentType}</h2>
                    <div className="flex-1 h-px" style={{ backgroundColor: accentColor }}></div>
                </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center mb-6">
                <MetaFields currentDoc={currentDoc} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
            </div>
            <ClientBlock p={p} style="minimal" />
            <ItemsAndTotals p={p} tableStyle="simple" totalsStyle="monotone" />
            <div className="my-6 h-px" style={{ backgroundColor: accentColor }}></div>
            <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
        </div>
    );
};

// -------------------------------------------------------------
// Template Component 9: TemplateStyleI (Dark Header)
// -------------------------------------------------------------
const TemplateStyleI = (p) => {
    const { currentDoc, isEditable, handleTemplateDetailChange, brandingSettings } = p;
    const { primaryColor, accentColor, logoUrl, companyName, companyInfo } = brandingSettings;
    return (
        <div id="document-template" className="relative bg-white max-w-4xl mx-auto shadow-2xl rounded-lg overflow-hidden print:max-w-full print:mx-0 print:shadow-none">
            <PaidStamp currentDoc={currentDoc} />
            <div className="p-6 sm:p-8 text-white flex flex-col sm:flex-row justify-between items-start" style={{ backgroundColor: '#1f2937' }}>
                <div>
                    <LogoImg logoUrl={logoUrl} className="max-w-[120px] max-h-[55px] mb-2" />
                    <p className="text-lg font-bold">{companyName}</p>
                    <p className="text-xs text-gray-300">{companyInfo.address}</p>
                    <p className="text-xs text-gray-300">{companyInfo.phone} | {companyInfo.email}</p>
                    <p className="text-xs text-gray-300">VAT No: {companyInfo.vatNo}</p>
                </div>
                <div className="mt-4 sm:mt-0 sm:text-right">
                    <h2 className="text-4xl font-extrabold uppercase" style={{ color: accentColor }}>{currentDoc.documentType}</h2>
                    <p className="text-sm text-gray-300 mt-1">{currentDoc.documentDetails.docNo}</p>
                </div>
            </div>
            <div className="h-1" style={{ backgroundColor: accentColor }}></div>
            <div className="p-4 sm:p-8">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-3 mb-6 rounded-lg bg-gray-50 border border-gray-200">
                    <MetaFields currentDoc={currentDoc} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
                </div>
                <ClientBlock p={p} />
                <ItemsAndTotals p={p} tableStyle="modern" totalsStyle="modern" />
                <hr className="my-6 border-gray-300" />
                <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
            </div>
        </div>
    );
};

// -------------------------------------------------------------
// Template Component 10: TemplateStyleJ (Accent Strip)
// -------------------------------------------------------------
const TemplateStyleJ = (p) => {
    const { currentDoc, isEditable, handleTemplateDetailChange, brandingSettings } = p;
    const { primaryColor, accentColor, logoUrl, companyName, companyInfo } = brandingSettings;
    return (
        <div id="document-template" className="relative bg-white max-w-4xl mx-auto shadow-xl border border-gray-100 rounded-lg overflow-hidden print:max-w-full print:mx-0 print:shadow-none print:border-none">
            <PaidStamp currentDoc={currentDoc} />
            <div className="h-4" style={{ backgroundColor: primaryColor }}></div>
            <div className="h-1" style={{ backgroundColor: accentColor }}></div>
            <div className="p-4 sm:p-10">
                <div className="flex flex-col sm:flex-row justify-between items-start mb-8">
                    <div>
                        <h2 className="text-5xl font-black uppercase mb-3" style={{ color: primaryColor }}>{currentDoc.documentType}</h2>
                        <LogoImg logoUrl={logoUrl} className="max-w-[130px] max-h-[60px] mb-2" />
                        <p className="text-sm font-bold text-gray-800">{companyName}</p>
                        <p className="text-xs">{companyInfo.address}</p>
                        <p className="text-xs">{companyInfo.phone} | {companyInfo.email}</p>
                        <p className="text-xs">VAT No: {companyInfo.vatNo}</p>
                    </div>
                    <div className="mt-4 sm:mt-0 grid grid-cols-2 gap-3 p-4 rounded-lg w-full sm:w-80" style={{ backgroundColor: `${primaryColor}10`, border: `1px solid ${primaryColor}` }}>
                        <MetaFields currentDoc={currentDoc} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
                    </div>
                </div>
                <ClientBlock p={p} />
                <ItemsAndTotals p={p} tableStyle="modern" totalsStyle="modern" />
                <div className="my-6 h-px bg-gray-300"></div>
                <EditableFooter brandingSettings={brandingSettings} isEditable={isEditable} handleTemplateDetailChange={handleTemplateDetailChange} color={primaryColor} />
            </div>
        </div>
    );
};

// -------------------------------------------------------------
// Document / Customer list page (shown when a sidebar section is opened)
// -------------------------------------------------------------
const statusBadgeClass = (status) =>
    status === 'Paid' ? 'bg-green-100 text-green-800'
    : status === 'Outstanding' ? 'bg-red-100 text-red-800'
    : status === 'Pending' ? 'bg-yellow-100 text-yellow-800'
    : 'bg-gray-100 text-gray-700';

const DocumentListView = ({ sectionTitle, docs, customers, onOpenDoc, onOpenCustomer, onDeleteCustomer, onNew, onOpenMenu, brandingSettings }) => {
    const { primaryColor, accentColor } = brandingSettings;
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('All');
    const [sortBy, setSortBy] = useState('newest');

    const isCustomers = sectionTitle === 'Customers';
    const singular = { Invoices: 'Invoice', Quotations: 'Quotation', Receipts: 'Receipt' }[sectionTitle];
    const q = search.trim().toLowerCase();

    const statuses = ['All', ...Array.from(new Set(docs.map(d => d.status).filter(Boolean)))];

    const visibleDocs = docs
        .filter(d => statusFilter === 'All' || d.status === statusFilter)
        .filter(d => !q || [d.documentDetails.docNo, d.clientDetails.name, d.clientDetails.company, d.status]
            .some(v => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => {
            if (sortBy === 'oldest') return a.documentDetails.date.localeCompare(b.documentDetails.date);
            if (sortBy === 'highest') return b.totals.totalDue - a.totals.totalDue;
            if (sortBy === 'client') return (a.clientDetails.company || a.clientDetails.name).localeCompare(b.clientDetails.company || b.clientDetails.name);
            return b.documentDetails.date.localeCompare(a.documentDetails.date) || b.documentDetails.docNo.localeCompare(a.documentDetails.docNo);
        });

    const visibleCustomers = customers.filter(c => !q || [c.id, c.name, c.company, c.email, c.phone]
        .some(v => String(v || '').toLowerCase().includes(q)));

    const totalValue = visibleDocs.reduce((sum, d) => sum + (d.totals.totalDue || 0), 0);
    const outstandingValue = visibleDocs.filter(d => d.status === 'Outstanding').reduce((sum, d) => sum + (d.totals.totalDue || 0), 0);

    return (
        <div className="flex-1 overflow-y-auto">
            <header className="bg-white shadow-md p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <button onClick={onOpenMenu} className="p-2 lg:hidden text-gray-600 hover:text-gray-800"><Menu size={24} /></button>
                    <h1 className="text-xl font-bold text-gray-800">{isCustomers ? 'Customers' : sectionTitle}</h1>
                </div>
                {!isCustomers && (
                    <button
                        onClick={() => onNew(singular)}
                        className="flex items-center text-white py-2 px-4 rounded-lg font-semibold text-sm shadow-md hover:opacity-90 transition"
                        style={{ backgroundColor: primaryColor }}
                    >
                        <Plus size={16} className="mr-2" /> New {singular}
                    </button>
                )}
            </header>

            <div className="p-4 sm:p-8 space-y-4">
                {!isCustomers && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-white rounded-xl shadow p-4 border-l-4" style={{ borderLeftColor: primaryColor }}>
                            <p className="text-xs font-bold uppercase text-gray-500">Documents</p>
                            <p className="text-2xl font-bold text-gray-800">{visibleDocs.length}</p>
                        </div>
                        <div className="bg-white rounded-xl shadow p-4 border-l-4" style={{ borderLeftColor: accentColor }}>
                            <p className="text-xs font-bold uppercase text-gray-500">Total value</p>
                            <p className="text-2xl font-bold text-gray-800">{formatCurrency(totalValue)}</p>
                        </div>
                        <div className="bg-white rounded-xl shadow p-4 border-l-4 border-red-500">
                            <p className="text-xs font-bold uppercase text-gray-500">Outstanding</p>
                            <p className="text-2xl font-bold text-gray-800">{formatCurrency(outstandingValue)}</p>
                        </div>
                    </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={isCustomers ? 'Search customers...' : 'Search by number, client or status...'}
                            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-1"
                        />
                    </div>
                    {!isCustomers && (
                        <>
                            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="p-2 border border-gray-300 rounded-lg text-sm bg-white">
                                {statuses.map(st => <option key={st} value={st}>{st === 'All' ? 'All statuses' : st}</option>)}
                            </select>
                            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="p-2 border border-gray-300 rounded-lg text-sm bg-white">
                                <option value="newest">Newest first</option>
                                <option value="oldest">Oldest first</option>
                                <option value="highest">Highest value</option>
                                <option value="client">Client A-Z</option>
                            </select>
                        </>
                    )}
                </div>

                <div className="bg-white rounded-xl shadow overflow-x-auto">
                    {isCustomers ? (
                        <table className="min-w-full text-sm">
                            <thead className="text-xs uppercase text-gray-500 bg-gray-50">
                                <tr>
                                    <th className="px-4 py-3 text-left">ID</th>
                                    <th className="px-4 py-3 text-left">Name</th>
                                    <th className="px-4 py-3 text-left">Company</th>
                                    <th className="px-4 py-3 text-left">Phone</th>
                                    <th className="px-4 py-3 text-left">Email</th>
                                    <th className="px-4 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {visibleCustomers.map(c => (
                                    <tr key={c.id} onClick={() => onOpenCustomer(c.id)} className="cursor-pointer hover:bg-gray-50" title="Start a new invoice for this customer">
                                        <td className="px-4 py-3 font-semibold" style={{ color: primaryColor }}>{c.id}</td>
                                        <td className="px-4 py-3">{c.name}</td>
                                        <td className="px-4 py-3">{c.company}</td>
                                        <td className="px-4 py-3">{c.phone}</td>
                                        <td className="px-4 py-3">{c.email}</td>
                                        <td className="px-4 py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    onDeleteCustomer(c.id);
                                                }}
                                                className="inline-flex items-center justify-center rounded-md p-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                                                title={`Delete ${c.company || c.name || c.id}`}
                                                aria-label={`Delete customer ${c.company || c.name || c.id}`}
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {visibleCustomers.length === 0 && (
                                    <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No customers found.</td></tr>
                                )}
                            </tbody>
                        </table>
                    ) : (
                        <table className="min-w-full text-sm">
                            <thead className="text-xs uppercase text-gray-500 bg-gray-50">
                                <tr>
                                    <th className="px-4 py-3 text-left">Number</th>
                                    <th className="px-4 py-3 text-left">Client</th>
                                    <th className="px-4 py-3 text-left">Date</th>
                                    <th className="px-4 py-3 text-left">Status</th>
                                    <th className="px-4 py-3 text-right">Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {visibleDocs.map(d => (
                                    <tr key={d.id} onClick={() => onOpenDoc(d.id)} className="cursor-pointer hover:bg-gray-50">
                                        <td className="px-4 py-3 font-semibold whitespace-nowrap" style={{ color: primaryColor }}>{d.documentDetails.docNo}</td>
                                        <td className="px-4 py-3">
                                            <p className="font-medium text-gray-800">{d.clientDetails.company && d.clientDetails.company !== initialClient.company ? d.clientDetails.company : d.clientDetails.name}</p>
                                            {d.clientDetails.company && d.clientDetails.company !== initialClient.company && <p className="text-xs text-gray-500">{d.clientDetails.name}</p>}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap">{d.documentDetails.date}</td>
                                        <td className="px-4 py-3"><span className={`py-0.5 px-2 rounded-full text-xs font-medium ${statusBadgeClass(d.status)}`}>{d.status}</span></td>
                                        <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatCurrency(d.totals.totalDue)}</td>
                                    </tr>
                                ))}
                                {visibleDocs.length === 0 && (
                                    <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">
                                        {docs.length === 0 ? `No ${sectionTitle.toLowerCase()} yet. Use "New ${singular}" to create one.` : 'Nothing matches your search or filter.'}
                                    </td></tr>
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
};

const BrandingSettingsModal = ({ isOpen, onClose, brandingSettings, handleBrandingChange, handleTemplateDetailChange, handleLogoFileUpload, logoInputRef }) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-75 flex items-start justify-center p-4 sm:p-8 z-50 overflow-y-auto">
            <div className="bg-white p-6 sm:p-8 rounded-xl shadow-2xl w-full max-w-2xl mt-8 mb-8">
                <div className="flex justify-between items-center mb-6 border-b pb-4">
                    <h2 className="text-2xl font-bold" style={{ color: brandingSettings.primaryColor }}>
                        <Settings size={24} className="inline mr-2" /> Branding Settings
                    </h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                        <X size={24} />
                    </button>
                </div>

                <div className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">Company Name:</label>
                            <input
                                type="text"
                                value={brandingSettings.companyName}
                                onChange={(e) => handleBrandingChange('companyName', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Office Address</label>
                                <input
                                    type="text"
                                    value={brandingSettings.companyInfo.address}
                                    onChange={(e) => handleTemplateDetailChange('brandingSettings.companyInfo', 'address', e.target.value)}
                                    className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Phone Number</label>
                                <input
                                    type="text"
                                    value={brandingSettings.companyInfo.phone}
                                    onChange={(e) => handleTemplateDetailChange('brandingSettings.companyInfo', 'phone', e.target.value)}
                                    className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Company Email</label>
                                <input
                                    type="email"
                                    value={brandingSettings.companyInfo.email}
                                    onChange={(e) => handleTemplateDetailChange('brandingSettings.companyInfo', 'email', e.target.value)}
                                    className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">VAT Number</label>
                                <input
                                    type="text"
                                    value={brandingSettings.companyInfo.vatNo}
                                    onChange={(e) => handleTemplateDetailChange('brandingSettings.companyInfo', 'vatNo', e.target.value)}
                                    className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="mb-4 border-t pt-4">
                        <h5 className="text-xs font-bold text-gray-700 mb-2">Company Logo</h5>
                        <div className='flex items-end justify-between'>
                            <button
                                onClick={() => logoInputRef.current.click()}
                                className='flex items-center text-white py-2 px-3 rounded-lg text-sm hover:opacity-80 transition'
                                style={{ backgroundColor: brandingSettings.primaryColor }}
                            >
                                Upload File
                            </button>
                            <img src={brandingSettings.logoUrl} alt="Current Logo" className='w-12 h-12 object-contain border rounded' />
                        </div>
                        <input type="file" ref={logoInputRef} onChange={handleLogoFileUpload} className="hidden" accept="image/*" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t pt-4">
                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center">
                                <span className='mr-2'>Primary Theme Color:</span>
                                <span className='text-gray-400'>({brandingSettings.primaryColor})</span>
                            </label>
                            <input
                                type="color"
                                value={brandingSettings.primaryColor}
                                onChange={(e) => handleBrandingChange('primaryColor', e.target.value)}
                                className="w-full h-10 p-1 border border-gray-300 rounded-lg cursor-pointer"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center">
                                <span className='mr-2'>Accent Theme Color:</span>
                                <span className='text-gray-400'>({brandingSettings.accentColor})</span>
                            </label>
                            <input
                                type="color"
                                value={brandingSettings.accentColor}
                                onChange={(e) => handleBrandingChange('accentColor', e.target.value)}
                                className="w-full h-10 p-1 border border-gray-300 rounded-lg cursor-pointer"
                            />
                        </div>
                    </div>

                    <div className="border-t pt-4">
                        <h5 className="text-xs font-bold text-gray-700 mb-2">Default Document Template</h5>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">Select Default Template:</label>
                        <div className="relative">
                            <select
                                value={brandingSettings.defaultTemplateStyle}
                                onChange={(e) => handleBrandingChange('defaultTemplateStyle', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm appearance-none pr-8 focus:ring-1 focus:border-1 cursor-pointer"
                            >
                                {TemplateOptions.map(option => (
                                    <option key={option.id} value={option.id}>
                                        {option.name}: {option.description}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown size={16} className="absolute right-3 top-1/2 transform -translate-y-1/2 pointer-events-none text-gray-400" />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border-t pt-4">
                        <div>
                            <h5 className="text-sm font-bold" style={{ color: brandingSettings.primaryColor }}>Default Payment Details</h5>
                            <label className="block text-xs font-semibold text-gray-700 mb-1 mt-2">Account Holder:</label>
                            <input
                                type="text"
                                value={brandingSettings.paymentDetails.accountHolder}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.paymentDetails', 'accountHolder', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                            <label className="block text-xs font-semibold text-gray-700 mb-1 mt-2">Bank Name:</label>
                            <input
                                type="text"
                                value={brandingSettings.paymentDetails.bankName}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.paymentDetails', 'bankName', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                            <label className="block text-xs font-semibold text-gray-700 mb-1 mt-2">Account Number:</label>
                            <input
                                type="text"
                                value={brandingSettings.paymentDetails.accountNumber}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.paymentDetails', 'accountNumber', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                            <label className="block text-xs font-semibold text-gray-700 mb-1 mt-2">Payment Note:</label>
                            <input
                                type="text"
                                value={brandingSettings.paymentDetails.paymentNote}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.paymentDetails', 'paymentNote', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                        </div>

                        <div>
                            <h5 className="text-sm font-bold" style={{ color: brandingSettings.primaryColor }}>Default Contact Details</h5>
                            <label className="block text-xs font-semibold text-gray-700 mb-1 mt-2">Contact Name (for doc):</label>
                            <input
                                type="text"
                                value={brandingSettings.contactDetails.contactName}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.contactDetails', 'contactName', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                            <label className="block text-xs font-semibold text-gray-700 mb-1 mt-2">Thank You Note (Modern Style Footer):</label>
                            <input
                                type="text"
                                value={brandingSettings.contactDetails.thankYouNote}
                                onChange={(e) => handleTemplateDetailChange('brandingSettings.contactDetails', 'thankYouNote', e.target.value)}
                                className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                            />
                            <div className='mt-4'>
                                <h5 className="text-sm font-bold" style={{ color: brandingSettings.primaryColor }}>Simple Style: Thank You Note</h5>
                                <label className="block text-xs font-semibold text-gray-700 mb-1">Note (Simple Style Footer):</label>
                                <input
                                    type="text"
                                    value={brandingSettings.templateBThankYou}
                                    onChange={(e) => handleBrandingChange('templateBThankYou', e.target.value)}
                                    className="w-full p-2 border border-gray-300 rounded-lg text-sm focus:ring-1 focus:border-1"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-8 flex justify-end">
                    <button
                        onClick={onClose}
                        className="text-white py-2 px-6 rounded-lg font-semibold hover:opacity-90 transition"
                        style={{ backgroundColor: brandingSettings.primaryColor }}
                    >
                        Close & Apply
                    </button>
                </div>
            </div>
        </div>
    );
};


// -------------------------------------------------------------
// Main App Component
// -------------------------------------------------------------
const App = () => {
    // --- STATE MANAGEMENT ---
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [userId, setUserId] = useState('UNAUTHENTICATED');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loginError, setLoginError] = useState('');

    // Document & Ledger State (using local storage for persistence)
    const [brandingSettings, setBrandingSettings] = useState(() =>
        getInitialState('brandingSettings', defaultBrandingSettings)
    );
    const [currentDoc, setCurrentDoc] = useState(() =>
        getInitialState('currentDoc', initialData('Invoice', null, brandingSettings.defaultTemplateStyle, getCompanyPrefix(brandingSettings.companyName)))
    );
    const [documentLedger, setDocumentLedger] = useState(() =>
        getInitialState('documentLedger', sampleLedger)
    );
    const [customerList, setCustomerList] = useState(() =>
        getInitialState('customerList', tempSampleCustomers)
    );
    const [jarvisExportPending, setJarvisExportPending] = useState(null);
    const jarvisImportHandledRef = useRef(false);
    const jarvisExportStartedRef = useRef(new Set());

    // UI State
    const [sectionTitle, setSectionTitle] = useState('Invoices');
    const [isEditable, setIsEditable] = useState(true);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [isBrandingSettingsOpen, setIsBrandingSettingsOpen] = useState(false);
    const [modal, setModal] = useState({ isVisible: false, message: '' });
    const [isEditButtonHovered, setIsEditButtonHovered] = useState(false);
    const [view, setView] = useState('list'); // 'list' | 'editor'

    // Refs for file inputs
    const logoInputRef = useRef(null);
    const fileInputRef = useRef(null);

    const showModal = useCallback((message) => {
        setModal({ isVisible: true, message });
    }, []);


    // --- UTILITIES / CALCULATIONS ---

    const recalculateTotals = (items, taxRate) => {
        const subtotal = items.reduce((sum, item) => sum + (item.qty * item.unitPrice), 0);
        const tax = subtotal * (taxRate / 100);
        const totalDue = subtotal + tax;
        return { subtotal, taxRate, tax, totalDue };
    };


    // --- HANDLERS ---

    const handleBrandingChange = (key, value) => {
        setBrandingSettings(prevSettings => {
            let newSettings = { ...prevSettings };
            if (key.includes('.')) {
                const parts = key.split('.');
                const rootKey = parts[0];
                const subKey = parts[1];
                newSettings[rootKey] = {
                    ...newSettings[rootKey],
                    [subKey]: value,
                };
            } else {
                newSettings[key] = value;
            }
            return newSettings;
        });

        if (key === 'defaultTemplateStyle') {
            setCurrentDoc(prevDoc => ({
                ...prevDoc,
                templateStyle: value,
            }));
        }
    };

    const handleTemplateDetailChange = (section, key, value) => {
        if (section.startsWith('brandingSettings')) {
            if (section.split('.').length > 1) {
                const parts = section.split('.');
                const keyPath = `${parts[1]}.${key}`;
                handleBrandingChange(keyPath, value);
            } else {
                handleBrandingChange(key, value);
            }
            return;
        }

        setCurrentDoc(prevDoc => {
            const newDoc = { ...prevDoc };
            newDoc[section] = { ...newDoc[section], [key]: value };

            if (section === 'totals') {
                if (key === 'taxRate') {
                    return { ...newDoc, totals: recalculateTotals(newDoc.lineItems, parseFloat(value) || 0) };
                }
            }

            return newDoc;
        });
    };

    const handleTemplateStyleChange = (value) => {
        setCurrentDoc(prevDoc => ({
            ...prevDoc,
            templateStyle: value
        }));
        handleBrandingChange('defaultTemplateStyle', value);
    };

    const handleLineItemChange = (index, key, value) => {
        setCurrentDoc(prevDoc => {
            const newItems = [...prevDoc.lineItems];
            const updatedValue = key === 'qty' || key === 'unitPrice' ? parseFloat(value) || 0 : value;

            newItems[index] = { ...newItems[index], [key]: updatedValue };

            if (key === 'qty' || key === 'unitPrice') {
                newItems[index].amount = newItems[index].qty * newItems[index].unitPrice;
            }

            const newTotals = recalculateTotals(newItems, prevDoc.totals.taxRate);

            return { ...prevDoc, lineItems: newItems, totals: newTotals };
        });
    };

    const handleDeleteItem = (index) => {
        setCurrentDoc(prevDoc => {
            const newItems = prevDoc.lineItems.filter((_, i) => i !== index);
            const newTotals = recalculateTotals(newItems, prevDoc.totals.taxRate);
            return { ...prevDoc, lineItems: newItems, totals: newTotals };
        });
    };

    const handleAddItem = () => {
        setCurrentDoc(prevDoc => {
            const newItems = [...prevDoc.lineItems, { description: '', qty: 1, unitPrice: 0.00, amount: 0.00 }];
            return { ...prevDoc, lineItems: newItems };
        });
    };

    const handleSaveDocument = () => {
        if (!currentDoc.documentDetails.docNo || !currentDoc.clientDetails.name || currentDoc.lineItems.length === 0) {
            showModal('Error: Document Number, Client Name, and at least one Line Item are required to save.');
            return;
        }

        const isExisting = documentLedger.some(doc => doc.id === currentDoc.id);

        setDocumentLedger(prevLedger => {
            const filteredLedger = prevLedger.filter(doc => doc.id !== currentDoc.id);
            const finalizedDoc = {
                ...currentDoc,
                totals: recalculateTotals(currentDoc.lineItems, currentDoc.totals.taxRate)
            };
            return [...filteredLedger, finalizedDoc].sort((a, b) =>
                a.documentDetails.docNo.localeCompare(b.documentDetails.docNo)
            );
        });

        const customerExists = customerList.some(c => c.id === currentDoc.clientDetails.id && c.id !== 'NEW-CLIENT');

        if (currentDoc.clientDetails.id === 'NEW-CLIENT') {
            const newCustomerId = generateDateBasedID('CUST', customerList.length + 1);
            setCurrentDoc(prevDoc => ({
                ...prevDoc,
                clientDetails: {
                    ...prevDoc.clientDetails,
                    id: newCustomerId
                }
            }));
            setCustomerList(prevList => [...prevList, { ...currentDoc.clientDetails, id: newCustomerId }]);
        } else if (customerExists) {
            setCustomerList(prevList => prevList.map(c =>
                c.id === currentDoc.clientDetails.id ? currentDoc.clientDetails : c
            ));
        }

        showModal(isExisting ? 'Document updated successfully!' : 'New document saved to ledger!');
        setIsEditable(false);
    };

    // Prefix follows the company name; numbering continues across name changes
    const docPrefix = getCompanyPrefix(brandingSettings.companyName);

    // Highest trailing sequence number across all documents (any prefix), plus one
    const getNextSequence = () => {
        const max = documentLedger.reduce((m, doc) => Math.max(m, getSequenceFromDocNo(doc?.documentDetails?.docNo)), 0);
        return max + 1;
    };

    // If the company name changes, an unsaved draft picks up the new prefix (saved documents keep their numbers)
    useEffect(() => {
        const isSaved = documentLedger.some(d => d.id === currentDoc.id);
        if (isSaved) return;
        const docNo = currentDoc.documentDetails.docNo || '';
        const updated = docNo.replace(/^[A-Z0-9]+(?=-\d{4}-)/, docPrefix);
        if (updated !== docNo) {
            setCurrentDoc(prev => ({ ...prev, documentDetails: { ...prev.documentDetails, docNo: updated } }));
        }
    }, [docPrefix]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleNewDocument = (docType) => {
        const sequenceNum = getNextSequence();

        const newDocId = generateDateBasedID(docPrefix, sequenceNum);
        const defaultTemplate = brandingSettings.defaultTemplateStyle || 'StyleA';

        const newDoc = initialData(docType, newDocId, defaultTemplate, docPrefix);
        newDoc.documentDetails.docNo = newDocId;

        setCurrentDoc(newDoc);
        setSectionTitle(docType + 's');
        setIsEditable(true);
        setIsDropdownOpen(false);
        setIsSidebarOpen(false);
        setView('editor');
        showModal(`New ${docType} started.`);
    };

    const loadDocumentFromLedger = (docId) => {
        const docToLoad = documentLedger.find(doc => doc.id === docId);
        if (docToLoad) {
            const safeDocToLoad = {
                ...docToLoad,
                templateStyle: docToLoad.templateStyle || brandingSettings.defaultTemplateStyle || 'StyleA',
            };
            setCurrentDoc(safeDocToLoad);
            setIsEditable(false);
            setIsSidebarOpen(false);
            setView('editor');
        }
    };

    const loadCustomerFromList = (customerId) => {
        const customerToLoad = customerList.find(c => c.id === customerId);
        if (customerToLoad) {
            const defaultTemplate = brandingSettings.defaultTemplateStyle || 'StyleA';
            const newDoc = initialData('Invoice', null, defaultTemplate, docPrefix);
            const newNo = generateDateBasedID(docPrefix, getNextSequence());
            newDoc.id = newNo;
            newDoc.documentDetails.docNo = newNo;
            newDoc.clientDetails = customerToLoad;
            setCurrentDoc(newDoc);
            setSectionTitle('Invoices');
            setIsEditable(true);
            setIsSidebarOpen(false);
            setView('editor');
            showModal(`New Invoice started for client ${customerToLoad.name}.`);
        }
    };

    const markAsPaid = () => {
        if (currentDoc.documentType === 'Receipt') return;

        setCurrentDoc(prevDoc => {
            const updatedDoc = {
                ...prevDoc,
                documentType: 'Receipt',
                status: 'Paid',
                documentDetails: {
                    ...prevDoc.documentDetails,
                    isPaid: true,
                    stampText: 'RECEIPT - PAID',
                },
            };
            setDocumentLedger(prevLedger => {
                const filteredLedger = prevLedger.filter(doc => doc.id !== prevDoc.id);
                return [...filteredLedger, updatedDoc].sort((a, b) =>
                    a.documentDetails.docNo.localeCompare(b.documentDetails.docNo)
                );
            });
            showModal(`Document ${prevDoc.documentDetails.docNo} marked as Paid and converted to Receipt.`);
            return updatedDoc;
        });

        setIsEditable(false);
    };

    // Approving a quotation converts it into an outstanding invoice with a fresh document number
    const approveQuotation = () => {
        if (currentDoc.documentType !== 'Quotation') return;

        const oldDocNo = currentDoc.documentDetails.docNo;
        const newDocNo = generateDateBasedID(docPrefix, getNextSequence());

        const invoice = {
            ...currentDoc,
            documentType: 'Invoice',
            status: 'Outstanding',
            convertedFromQuotation: oldDocNo,
            documentDetails: {
                ...currentDoc.documentDetails,
                docNo: newDocNo,
                date: new Date().toISOString().split('T')[0],
                isPaid: false,
                stampText: '',
            },
            totals: recalculateTotals(currentDoc.lineItems, currentDoc.totals.taxRate),
        };

        // Same id => the quotation entry is replaced, so it leaves Quotations and appears under Invoices
        setDocumentLedger(prevLedger => {
            const withoutOld = prevLedger.filter(doc => doc.id !== currentDoc.id);
            return [...withoutOld, invoice].sort((a, b) =>
                a.documentDetails.docNo.localeCompare(b.documentDetails.docNo)
            );
        });
        setCurrentDoc(invoice);
        setSectionTitle('Invoices');
        setIsEditable(false);
        setView('editor');
        showModal(`Quotation ${oldDocNo} approved and converted to Invoice ${newDocNo}.`);
    };

    const handleDeleteDocument = () => {
        if (window.confirm(`Are you sure you want to permanently delete document ${currentDoc.documentDetails.docNo}? This cannot be undone.`)) {
            setDocumentLedger(prevLedger => prevLedger.filter(doc => doc.id !== currentDoc.id));
            setCurrentDoc(initialData('Invoice', null, brandingSettings.defaultTemplateStyle, docPrefix));
            setIsEditable(true);
            setView('list');
            showModal(`Document ${currentDoc.documentDetails.docNo} deleted.`);
        }
    };

    const handleDeleteCustomer = (customerId) => {
        const customer = customerList.find((entry) => entry.id === customerId);
        if (!customer) {
            showModal('Customer could not be found. Refresh the customer list and try again.');
            return;
        }

        const customerName = customer.company || customer.name || customer.id;
        const confirmed = window.confirm(
            `Remove ${customerName} from the customer list? Saved invoices, quotations, and receipts will not be deleted.`,
        );
        if (!confirmed) return;

        setCustomerList((previousCustomers) => previousCustomers.filter((entry) => entry.id !== customerId));
        showModal(`${customerName} was removed from the customer list. Saved documents were kept.`);
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoginError('');
        try {
            await signInWithEmailAndPassword(auth, email, password);
            showModal('Login successful!');
            setEmail('');
            setPassword('');
        } catch (error) {
            console.error("Firebase Login Error:", error);
            const errorMessage = error.code === 'auth/invalid-credential' ?
                'Invalid email or password. Please try again.' : error.message;
            setLoginError(errorMessage);
        }
    };

    const handleLogout = async () => {
        try {
            await signOut(auth);
            showModal('Logged out successfully.');
        } catch (error) {
            console.error("Firebase Logout Error:", error.message);
            showModal('Error logging out.');
        }
    };

    // Firebase Auth Listener
    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user) {
                setIsLoggedIn(true);
                setUserId(user.uid);
            } else {
                setIsLoggedIn(false);
                setUserId('UNAUTHENTICATED');
            }
        });

        return () => unsubscribe();
    }, []);

    // Browser uses the page title as the default file name for Print / Save as PDF
    useEffect(() => {
        document.title = getDocumentFileName(currentDoc);
    }, [currentDoc.documentType, currentDoc.documentDetails.docNo, currentDoc.clientDetails.company, currentDoc.clientDetails.name]);

    const handlePrint = () => {
        document.title = getDocumentFileName(currentDoc);
        const restore = () => {
            document.title = getDocumentFileName(currentDoc);
            window.removeEventListener('afterprint', restore);
        };
        window.addEventListener('afterprint', restore);
        window.print();
    };

    // Local Storage Persistence Hooks
    useEffect(() => {
        localStorage.setItem('documentLedger', JSON.stringify(documentLedger));
        localStorage.setItem('customerList', JSON.stringify(customerList));
    }, [documentLedger, customerList]);

    useEffect(() => {
        localStorage.setItem('brandingSettings', JSON.stringify(brandingSettings));
    }, [brandingSettings]);

    useEffect(() => {
        localStorage.setItem('currentDoc', JSON.stringify(currentDoc));
    }, [currentDoc]);

    // URL Hash Import Hook (#import=<encoded-json> from jarvis-interface-2.0)
    useEffect(() => {
        if (!isLoggedIn || jarvisImportHandledRef.current) return;
        const hash = window.location.hash || '';
        if (!hash.startsWith('#import=')) return;
        jarvisImportHandledRef.current = true;

        let callback = null;
        const reportImportFailure = (message) => {
            showModal(message);
            if (callback) {
                sendJarvisCallback(callback, { error: message, savedInLedger: false, document: {} })
                    .catch((error) => console.error('Failed to report Ledger import error to Jarvis:', error));
            }
        };

        try {
            const rawPayload = decodeURIComponent(hash.slice('#import='.length));
            const incoming = JSON.parse(rawPayload);
            if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
                reportImportFailure('Ledger App received an invalid document request.');
                return;
            }
            callback = incoming.jarvisCallback || null;

            const validTypes = ['Invoice', 'Quotation', 'Receipt'];
            const docType = incoming.documentType;
            if (!validTypes.includes(docType)) {
                reportImportFailure('Ledger App received an unsupported document type.');
                return;
            }

            const requiresExistingClient = incoming.requireExistingClient === true;
            const allowNewClient = incoming.allowNewClient === true;
            const clientResolution = resolveLedgerCustomer(
                incoming.clientDetails || {},
                customerList,
                {
                    requireExistingClient: requiresExistingClient,
                    allowNewClient,
                    documentType: docType,
                },
            );
            if (clientResolution.error) {
                reportImportFailure(clientResolution.error);
                return;
            }
            let clientDetails = { ...clientResolution.customer };
            let receiptSource = null;
            if (docType === 'Receipt') {
                if (incoming.paymentConfirmed !== true) {
                    reportImportFailure('A receipt requires explicit full-payment confirmation. No document was created.');
                    return;
                }
                const invoiceResult = resolveUnpaidInvoice(
                    incoming.sourceDocumentNo,
                    clientDetails,
                    documentLedger,
                );
                if (invoiceResult.error) {
                    reportImportFailure(`${invoiceResult.error} No receipt was created.`);
                    return;
                }
                receiptSource = invoiceResult.invoice;
            }

            const rawItems =
                docType === 'Receipt'
                    ? receiptSource?.lineItems || []
                    : Array.isArray(incoming.lineItems)
                      ? incoming.lineItems
                      : [];
            if (rawItems.length === 0) {
                reportImportFailure(`${docType} needs at least one Ledger line item. No document was created.`);
                return;
            }
            const normalizedItems = rawItems.map((item) => {
                const qty = Number(item?.qty ?? 1);
                const unitPrice = Number(item?.unitPrice ?? 0);
                const description = String(item?.description || '').trim();
                if (!description || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
                    throw new Error('Ledger App received an invalid line item.');
                }
                return { description, qty, unitPrice, amount: qty * unitPrice };
            });
            const taxRate = Number(receiptSource?.totals?.taxRate ?? incoming.totals?.taxRate ?? 15);
            if (!Number.isFinite(taxRate) || taxRate < 0) {
                reportImportFailure('Ledger App received an invalid tax rate. No document was created.');
                return;
            }
            const computedTotals = recalculateTotals(normalizedItems, taxRate);
            if (!Number.isFinite(computedTotals.totalDue) || computedTotals.totalDue <= 0) {
                reportImportFailure(`${docType} must have a positive total. No document was created.`);
                return;
            }

            const existingDocs = Array.isArray(documentLedger) ? documentLedger : [];
            const nextSeq =
                existingDocs.reduce((max, document) => Math.max(max, getSequenceFromDocNo(document?.documentDetails?.docNo)), 0) + 1;
            const generatedDocNo =
                String(incoming.documentDetails?.docNo || '').trim() ||
                generateDateBasedID(getCompanyPrefix(brandingSettings?.companyName), nextSeq);
            if (existingDocs.some((document) => document?.documentDetails?.docNo === generatedDocNo)) {
                reportImportFailure(`Ledger document number ${generatedDocNo} already exists. No document was created.`);
                return;
            }

            if (clientResolution.isNew) {
                let customerSequence = customerList.length + 1;
                let newCustomerId = generateDateBasedID('CUST', customerSequence);
                while (customerList.some((customer) => String(customer?.id || '') === newCustomerId)) {
                    customerSequence += 1;
                    newCustomerId = generateDateBasedID('CUST', customerSequence);
                }
                clientDetails = { ...clientDetails, id: newCustomerId };
                setCustomerList((previous) => [...(Array.isArray(previous) ? previous : []), clientDetails]);
            }

            const today = new Date().toISOString().split('T')[0];
            const defaultTemplate = brandingSettings?.defaultTemplateStyle || 'StyleA';
            const invoiceNo = receiptSource?.documentDetails?.docNo || '';
            const baseDoc = initialData(
                docType,
                generatedDocNo,
                incoming.templateStyle || defaultTemplate,
                getCompanyPrefix(brandingSettings?.companyName),
            );
            const importedDoc = {
                ...baseDoc,
                id: generatedDocNo,
                documentType: docType,
                status: docType === 'Receipt' ? 'Paid' : docType === 'Quotation' ? 'Pending' : 'Outstanding',
                templateStyle: incoming.templateStyle || defaultTemplate,
                documentDetails: {
                    ...baseDoc.documentDetails,
                    ...(incoming.documentDetails || {}),
                    docNo: generatedDocNo,
                    date: incoming.documentDetails?.date || today,
                    terms: docType === 'Receipt' ? `Paid in full against ${invoiceNo}` : incoming.documentDetails?.terms || 'Due Upon Receipt',
                    isPaid: docType === 'Receipt',
                    stampText: docType === 'Receipt' ? 'RECEIPT - PAID' : '',
                },
                clientDetails,
                lineItems: normalizedItems,
                totals: computedTotals,
                ...(docType === 'Receipt' ? { sourceDocumentNo: invoiceNo } : {}),
            };

            setDocumentLedger((previous) => {
                const safePrevious = Array.isArray(previous) ? previous : [];
                const updated = safePrevious.map((document) =>
                    receiptSource && document?.id === receiptSource.id
                        ? {
                              ...document,
                              status: 'Paid',
                              documentDetails: {
                                  ...document.documentDetails,
                                  isPaid: true,
                                  stampText: 'PAID',
                              },
                          }
                        : document,
                );
                return [...updated, importedDoc].sort((a, b) =>
                    (a?.documentDetails?.docNo || '').localeCompare(b?.documentDetails?.docNo || ''),
                );
            });

            setCurrentDoc(importedDoc);
            setSectionTitle(docType === 'Quotation' ? 'Quotations' : `${docType}s`);
            setIsEditable(!callback);
            setView('editor');
            window.history.replaceState(null, '', window.location.pathname + window.location.search);

            if (callback) {
                setJarvisExportPending({ callback, document: importedDoc, requestId: generatedDocNo });
            }
            showModal(`${callback ? 'Saved' : 'Imported'} ${docType} ${generatedDocNo} in Ledger App.`);
        } catch (err) {
            reportImportFailure(`Ledger App could not save the requested document: ${err.message || err}`);
        }
    }, [isLoggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const pending = jarvisExportPending;
        if (!pending || currentDoc.id !== pending.document.id) return;
        if (jarvisExportStartedRef.current.has(pending.requestId)) return;
        jarvisExportStartedRef.current.add(pending.requestId);

        const exportPdf = async () => {
            let pdfBase64;
            try {
                pdfBase64 = await createLedgerPdfBase64();
                if (!pdfBase64) throw new Error('Ledger App produced an empty PDF.');
            } catch (error) {
                const message = `Ledger App saved document ${pending.document.documentDetails.docNo}, but its PDF export failed: ${error.message || error}`;
                try {
                    await sendJarvisCallback(pending.callback, {
                        error: message,
                        savedInLedger: true,
                        document: pending.document,
                    });
                } catch (callbackError) {
                    console.error('Failed to report Ledger PDF export error to Jarvis:', callbackError);
                }
                showModal(message);
                setJarvisExportPending(null);
                return;
            }

            try {
                await sendJarvisCallback(pending.callback, {
                    document: pending.document,
                    pdfBase64,
                });
                showModal(`Ledger App saved and exported ${pending.document.documentDetails.docNo} for Jarvis.`);
            } catch (error) {
                console.error('Ledger App saved the document but could not return it to Jarvis:', error);
                showModal(`Document ${pending.document.documentDetails.docNo} is saved in Ledger App, but Jarvis did not receive the PDF.`);
            } finally {
                setJarvisExportPending(null);
            }
        };

        void exportPdf();
    }, [jarvisExportPending, currentDoc.id, brandingSettings, showModal]);


    // File Handlers for Backup/Restore
    const handleLogoFileUpload = (event) => {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            handleBrandingChange('logoUrl', reader.result);
        };
        reader.readAsDataURL(file);
        showModal('Logo uploaded successfully!');
    };

    const handleDownloadData = () => {
        const backupData = {
            documentLedger: documentLedger,
            customerList: customerList,
            userId: userId,
            brandingSettings: brandingSettings,
        };
        const jsonString = JSON.stringify(backupData, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `rsfinance_backup_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showModal('Data backup downloaded successfully!');
    };

    const handleRestoreData = (event) => {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const uploadedData = JSON.parse(e.target.result);
                if (uploadedData.documentLedger && uploadedData.customerList) {
                    setDocumentLedger(uploadedData.documentLedger);
                    setCustomerList(uploadedData.customerList);
                    setBrandingSettings(getInitialState('brandingSettings', uploadedData.brandingSettings));
                    showModal('Data restored successfully!');
                } else {
                    showModal('Error: Uploaded file is not a valid RS Finance backup.');
                }
            } catch (error) {
                console.error("Data Restore Error:", error);
                showModal('Error parsing uploaded file. Please ensure it is a valid JSON backup file.');
            }
        };
        reader.readAsText(file);
    };


    // --- FILTERED DATA FOR SIDEBAR NAVIGATION ---

    const filteredLedger = (type) => documentLedger.filter(doc =>
        (type === 'Invoices' && doc.documentType === 'Invoice') ||
        (type === 'Quotations' && doc.documentType === 'Quotation') ||
        (type === 'Receipts' && doc.documentType === 'Receipt')
    ).sort((a, b) => b.documentDetails.docNo.localeCompare(a.documentDetails.docNo));

    const sidebarNavigation = [
        { id: 1, title: 'Invoices', icon: FileText, count: filteredLedger('Invoices').length },
        { id: 2, title: 'Quotations', icon: FileText, count: filteredLedger('Quotations').length },
        { id: 3, title: 'Receipts', icon: FileText, count: filteredLedger('Receipts').length },
        { id: 4, title: 'Customers', icon: Users, count: customerList.length },
    ];


    // --- COMPONENT RENDERING LOGIC ---

    const templateProps = {
        currentDoc,
        isEditable,
        handleTemplateDetailChange,
        customerList,
        handleSelectCustomer: loadCustomerFromList,
        handleLineItemChange,
        handleDeleteItem,
        handleAddItem,
        brandingSettings,
    };

    if (!isLoggedIn) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-100">
                <div className="w-full max-w-md p-8 space-y-6 bg-white rounded-xl shadow-2xl">
                    <div className="text-center">
                        <h1 className="text-3xl font-extrabold" style={{ color: brandingSettings.primaryColor }}>
                            RS Finance App
                        </h1>
                        <p className="mt-2 text-sm text-gray-500">Sign in to manage your documents</p>
                    </div>

                    <form className="space-y-4" onSubmit={handleLogin}>
                        {loginError && (
                            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative text-xs" role="alert">
                                {loginError}
                            </div>
                        )}
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Email Address</label>
                            <input
                                type="email"
                                placeholder="you@example.com"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="mt-1 block w-full p-3 border border-gray-300 rounded-lg focus:ring-1 focus:border-1"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700">Password</label>
                            <input
                                type="password"
                                placeholder="Enter password"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="mt-1 block w-full p-3 border border-gray-300 rounded-lg focus:ring-1 focus:border-1"
                            />
                        </div>
                        <button
                            type="submit"
                            className="w-full text-white py-3 px-4 rounded-lg font-semibold hover:opacity-90 transition shadow-lg"
                            style={{ backgroundColor: brandingSettings.primaryColor }}
                        >
                            <LogIn size={20} className="inline mr-2" /> Log In
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-screen bg-gray-100 overflow-hidden">
            <ModalMessage
                message={modal.message}
                isVisible={modal.isVisible}
                onClose={() => setModal({ isVisible: false, message: '' })}
                primaryColor={brandingSettings.primaryColor}
            />

            <BrandingSettingsModal
                isOpen={isBrandingSettingsOpen}
                onClose={() => setIsBrandingSettingsOpen(false)}
                brandingSettings={brandingSettings}
                handleBrandingChange={handleBrandingChange}
                handleTemplateDetailChange={handleTemplateDetailChange}
                handleLogoFileUpload={handleLogoFileUpload}
                logoInputRef={logoInputRef}
            />

            <div
                className={`fixed inset-0 bg-black bg-opacity-50 z-30 transition-opacity ${isSidebarOpen ? 'opacity-100 visible' : 'opacity-0 invisible'} lg:hidden`}
                onClick={() => setIsSidebarOpen(false)}
            ></div>

            <nav
                className={`fixed inset-y-0 left-0 transform w-64 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:relative lg:translate-x-0 transition-transform duration-300 ease-in-out p-4 flex-shrink-0 z-40 print:hidden flex flex-col h-full`}
                style={{ backgroundColor: brandingSettings.primaryColor }}
            >
                <div className="text-2xl font-bold text-white mb-6 flex items-center justify-between">
                    <span>{brandingSettings.companyName.split(' ')[0]} <span style={{ color: brandingSettings.accentColor }}>{brandingSettings.companyName.split(' ').slice(1).join(' ')}</span></span>
                    <button onClick={() => setIsSidebarOpen(false)} className="text-white lg:hidden">
                        <X size={24} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto pb-4">
                    <div className="flex flex-col space-y-2">
                        {sidebarNavigation.map(item => (
                            <div
                                key={item.id}
                                className={`flex items-center text-white py-2 px-3 rounded-lg font-semibold cursor-pointer transition ${sectionTitle === item.title ? 'bg-white/20' : 'hover:bg-white/10'}`}
                                onClick={() => {
                                    setSectionTitle(item.title);
                                    setView('list');
                                    setIsSidebarOpen(false);
                                }}
                            >
                                <item.icon size={20} className="mr-3" style={{ color: brandingSettings.accentColor }} />
                                <span className="flex-1"> {item.title} </span>
                                <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${sectionTitle === item.title ? 'bg-gray-200 text-gray-700' : 'bg-white/20 text-white'}`}>
                                    {item.count}
                                </span>
                            </div>
                        ))}
                    </div>

                    <div className="mt-6 border-t border-white/20 pt-4 relative">
                        <button
                            onClick={() => setIsDropdownOpen(prev => !prev)}
                            className="w-full flex items-center justify-center text-white py-2 px-4 rounded-lg font-bold hover:opacity-90 transition shadow-md bg-white/30"
                        >
                            <Plus size={18} className="mr-2" /> Create New <ChevronDown size={18} className="ml-2" />
                        </button>
                        {isDropdownOpen && (
                            <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-lg shadow-xl overflow-hidden z-50">
                                {['Invoice', 'Quotation', 'Receipt'].map(type => (
                                    <button
                                        key={type}
                                        onClick={() => handleNewDocument(type)}
                                        className="w-full text-left px-4 py-2 text-sm hover:bg-gray-100"
                                        style={{ color: brandingSettings.primaryColor }}
                                    >
                                        New {type}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="mt-auto pt-4 border-t border-white/20 space-y-2">
                    <div className="text-white/70 text-xs p-2 break-all bg-white/10 rounded-lg">
                        <span className="font-semibold block mb-1">Current User ID:</span> {userId}
                    </div>
                    <button
                        onClick={() => setIsEditable(prev => !prev)}
                        onMouseEnter={() => setIsEditButtonHovered(true)}
                        onMouseLeave={() => setIsEditButtonHovered(false)}
                        className={`w-full flex items-center justify-center py-2 px-4 rounded-lg font-semibold transition duration-200 shadow-md text-sm ${isEditable ? 'bg-red-500 hover:bg-red-600 text-white' : 'text-white hover:bg-white/10'}`}
                        style={!isEditable ? {
                            backgroundColor: isEditButtonHovered ? brandingSettings.accentColor : 'transparent',
                            borderWidth: '1px',
                            borderColor: 'white'
                        } : {}}
                    >
                        {isEditable ? (
                            <> <X size={16} className="mr-2 hidden sm:block" /> Exit Edit Mode </>
                        ) : (
                            <> <Edit size={16} className="mr-2 hidden sm:block" /> Enter Edit Mode </>
                        )}
                    </button>
                    <button
                        onClick={() => setIsBrandingSettingsOpen(true)}
                        className="w-full flex items-center justify-center py-2 px-4 rounded-lg font-semibold transition text-white hover:bg-white/10 border border-white"
                        style={{ backgroundColor: 'transparent' }}
                    >
                        <Settings size={16} className="mr-2 hidden sm:block" /> Branding
                    </button>
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center justify-center py-2 px-4 rounded-lg font-semibold transition text-white bg-red-600 hover:bg-red-700"
                    >
                        <LogIn size={16} className="mr-2 hidden sm:block" /> Log Out
                    </button>
                </div>
            </nav>

            <main className="flex-1 flex flex-col overflow-y-auto">
                {view === 'list' ? (
                    <DocumentListView
                        sectionTitle={sectionTitle}
                        docs={sectionTitle === 'Customers' ? [] : filteredLedger(sectionTitle)}
                        customers={customerList}
                        onOpenDoc={loadDocumentFromLedger}
                        onOpenCustomer={loadCustomerFromList}
                        onDeleteCustomer={handleDeleteCustomer}
                        onNew={handleNewDocument}
                        onOpenMenu={() => setIsSidebarOpen(true)}
                        brandingSettings={brandingSettings}
                    />
                ) : (
                <>
                <header className="flex-shrink-0 bg-white shadow-md p-4 flex flex-col md:flex-row justify-between items-center print:hidden space-y-2 md:space-y-0 md:space-x-4">
                    <button onClick={() => setIsSidebarOpen(true)} className="p-2 mr-auto lg:hidden text-gray-600 hover:text-gray-800">
                        <Menu size={24} />
                    </button>

                    <div className='flex items-center w-full md:w-auto'>
                        <button
                            onClick={() => setView('list')}
                            className="mr-3 flex items-center text-sm font-semibold text-gray-600 hover:text-gray-900"
                            title="Back to list"
                        >
                            &larr; <span className="ml-1 hidden sm:inline">{sectionTitle}</span>
                        </button>
                        <h1 className="text-xl font-bold text-gray-800">
                            {`${currentDoc.documentType} Editor`}
                        </h1>
                        <span className="ml-3 text-sm text-gray-500 font-medium hidden sm:inline-block">
                            ({currentDoc.documentDetails.docNo})
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end w-full md:w-auto gap-2 md:gap-3">
                        {currentDoc.documentType === 'Quotation' && sectionTitle === 'Quotations' && (
                            <button
                                onClick={approveQuotation}
                                className="flex items-center text-white py-2 px-4 rounded-lg font-semibold transition shadow-md text-sm hover:opacity-90"
                                style={{ backgroundColor: brandingSettings.accentColor, color: '#111' }}
                            >
                                <CheckCircle size={16} className="mr-2 hidden sm:block" /> Approve to Invoice
                            </button>
                        )}
                        {isEditable && currentDoc.documentType !== 'Receipt' && (
                            <button
                                onClick={markAsPaid}
                                className="flex items-center text-white py-2 px-4 rounded-lg font-semibold transition shadow-md text-sm bg-green-500 hover:bg-green-600"
                            >
                                <DollarSign size={16} className="mr-2 hidden sm:block" /> Mark Paid
                            </button>
                        )}
                        {isEditable && (
                            <button
                                onClick={handleDeleteDocument}
                                className="flex items-center text-white py-2 px-4 rounded-lg font-semibold transition shadow-md text-sm bg-red-500 hover:bg-red-600"
                            >
                                <Trash2 size={16} className="mr-2 hidden sm:block" /> Delete
                            </button>
                        )}

                        {isEditable && (
                            <button
                                onClick={handleSaveDocument}
                                className="flex items-center text-white py-2 px-4 rounded-lg font-semibold transition shadow-md text-sm hover:opacity-90"
                                style={{ backgroundColor: brandingSettings.primaryColor }}
                            >
                                <Save size={16} className="mr-2 hidden sm:block" /> Save Document
                            </button>
                        )}

                        <button
                            onClick={handlePrint}
                            className="flex items-center text-gray-700 bg-gray-100 py-2 px-4 rounded-lg font-semibold hover:bg-gray-200 transition shadow-md text-sm"
                        >
                            <Download size={16} className="mr-2 hidden sm:block" /> Print / PDF
                        </button>

                        <div className="relative text-sm">
                            <select
                                value={currentDoc.templateStyle}
                                onChange={(e) => handleTemplateStyleChange(e.target.value)}
                                className="p-2 border border-gray-300 rounded-lg text-sm bg-white shadow-inner focus:ring-1 focus:border-1 appearance-none pr-8 cursor-pointer"
                            >
                                {TemplateOptions.map(option => (
                                    <option key={option.id} value={option.id}>
                                        Template: {option.name}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown size={16} className="absolute right-2 top-1/2 transform -translate-y-1/2 pointer-events-none text-gray-400" />
                        </div>
                    </div>
                </header>

                <div className="flex-shrink-0 bg-white border-b border-gray-200 p-3 flex justify-between items-center text-xs text-gray-600 print:hidden">
                    <p>Current Document: <span className="font-semibold" style={{ color: brandingSettings.primaryColor }}>{currentDoc.documentType} - {currentDoc.documentDetails.docNo}</span></p>
                    <div className="flex items-center space-x-4">
                        <div className="flex items-center space-x-2">
                            <button
                                title="Download Data Backup"
                                onClick={handleDownloadData}
                                className="flex items-center text-gray-700 bg-gray-100 py-1 px-2 rounded-md hover:bg-gray-200 transition"
                            >
                                <Download size={14} className="mr-1" /> Backup
                            </button>
                            <button
                                title="Restore Data from Backup File"
                                onClick={() => fileInputRef.current.click()}
                                className="flex items-center text-gray-700 bg-gray-100 py-1 px-2 rounded-md hover:bg-gray-200 transition"
                            >
                                <Upload size={14} className="mr-1" /> Restore
                            </button>
                            <input type="file" ref={fileInputRef} onChange={handleRestoreData} className="hidden" accept="application/json" />
                        </div>
                    </div>
                </div>

                <div className="flex-1 p-4 sm:p-8 overflow-y-auto print:p-0 print:overflow-visible print:bg-white">
                    {(() => {
                        switch (currentDoc.templateStyle) {
                            case 'StyleF':
                                return <TemplateStyleF {...templateProps} />;
                            case 'StyleG':
                                return <TemplateStyleG {...templateProps} />;
                            case 'StyleH':
                                return <TemplateStyleH {...templateProps} />;
                            case 'StyleI':
                                return <TemplateStyleI {...templateProps} />;
                            case 'StyleJ':
                                return <TemplateStyleJ {...templateProps} />;
                            case 'StyleA':
                            default:
                                return (
                                    <TemplateStyleA
                                        currentDoc={currentDoc}
                                        isEditable={isEditable}
                                        handleTemplateDetailChange={handleTemplateDetailChange}
                                        customerList={customerList}
                                        handleSelectCustomer={loadCustomerFromList}
                                        handleLineItemChange={handleLineItemChange}
                                        handleDeleteItem={handleDeleteItem}
                                        handleAddItem={handleAddItem}
                                        brandingSettings={brandingSettings}
                                    />
                                );
                            case 'StyleB':
                                return (
                                    <TemplateStyleB
                                        currentDoc={currentDoc}
                                        isEditable={isEditable}
                                        handleTemplateDetailChange={handleTemplateDetailChange}
                                        customerList={customerList}
                                        handleSelectCustomer={loadCustomerFromList}
                                        handleLineItemChange={handleLineItemChange}
                                        handleDeleteItem={handleDeleteItem}
                                        handleAddItem={handleAddItem}
                                        brandingSettings={brandingSettings}
                                    />
                                );
                            case 'StyleC':
                                return (
                                    <TemplateStyleC
                                        currentDoc={currentDoc}
                                        isEditable={isEditable}
                                        handleTemplateDetailChange={handleTemplateDetailChange}
                                        customerList={customerList}
                                        handleSelectCustomer={loadCustomerFromList}
                                        handleLineItemChange={handleLineItemChange}
                                        handleDeleteItem={handleDeleteItem}
                                        handleAddItem={handleAddItem}
                                        brandingSettings={brandingSettings}
                                    />
                                );
                            case 'StyleD':
                                return (
                                    <TemplateStyleD
                                        currentDoc={currentDoc}
                                        isEditable={isEditable}
                                        handleTemplateDetailChange={handleTemplateDetailChange}
                                        customerList={customerList}
                                        handleSelectCustomer={loadCustomerFromList}
                                        handleLineItemChange={handleLineItemChange}
                                        handleDeleteItem={handleDeleteItem}
                                        handleAddItem={handleAddItem}
                                        brandingSettings={brandingSettings}
                                    />
                                );
                            case 'StyleE':
                                return (
                                    <TemplateStyleE
                                        currentDoc={currentDoc}
                                        isEditable={isEditable}
                                        handleTemplateDetailChange={handleTemplateDetailChange}
                                        customerList={customerList}
                                        handleSelectCustomer={loadCustomerFromList}
                                        handleLineItemChange={handleLineItemChange}
                                        handleDeleteItem={handleDeleteItem}
                                        handleAddItem={handleAddItem}
                                        brandingSettings={brandingSettings}
                                    />
                                );
                        }
                    })()}
                </div>
                </>
                )}
            </main>
        </div>
    );
};

export default App;
