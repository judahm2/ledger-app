import React, { useState, useRef, useEffect, useCallback } from 'react';
import { LogIn, FileText, Settings, Download, Upload, Plus, Search, Calendar, DollarSign, Users, Trash2, Edit, Save, User, Layout, ChevronDown, ImageIcon, User2, Menu, X } from 'lucide-react';

// 1. IMPORT FIREBASE FUNCTIONS
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';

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
    { id: 'StyleG', name: 'Style G (Corporate)', description: 'A simple, black-and-white professional look (Structured look).' },
];

const generateDateBasedID = (prefix, sequenceNum) => {
    const date = new Date();
    const YYYY = date.getFullYear();
    const MM = String(date.getMonth() + 1).padStart(2, '0');
    const DD = String(date.getDate()).padStart(2, '0');
    const num = String(sequenceNum).padStart(3, '0');
    return `${prefix}-${YYYY}-${MM}-${DD}-${num}`;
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

const initialData = (docType = 'Invoice', id = null, defaultTemplate = 'StyleA') => ({
  id: id || `TEMP-${Date.now()}`,
  documentType: docType, // 'Invoice', 'Quotation', 'Receipt'
  status: docType === 'Receipt' ? 'Paid' : 'Draft',
  templateStyle: defaultTemplate,
  documentDetails: {
    docNo: generateDateBasedID('RS', 999),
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


// -------------------------------------------------------------
// Template Component 1: TemplateStyleA (Structured/Modern)
// -------------------------------------------------------------
const TemplateStyleA = ({ currentDoc, isEditable, handleTemplateDetailChange, customerList, handleSelectCustomer, handleLineItemChange, handleDeleteItem, handleAddItem, brandingSettings }) => {
    const { primaryColor, accentColor, logoUrl, companyName, companyInfo, paymentDetails, contactDetails } = brandingSettings;

    const EditableDocInput = ({ value, onChange, className = '', readOnly, style = {}, type = 'text' }) => (
        <input
            type={type}
            value={value}
            onChange={onChange}
            className={`w-full font-bold p-0.5 text-xs text-gray-700 ${className} ${isEditable ? 'border-b border-gray-300 focus:outline-none bg-transparent' : 'border-none bg-transparent'} print:border-none print:bg-transparent print:shadow-none`}
            style={{ borderBottomColor: isEditable ? primaryColor : undefined, ...style }}
            readOnly={!isEditable || readOnly}
        />
    );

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
                            <EditableDocInput
                                value={currentDoc.documentDetails.docNo}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'docNo', e.target.value)}
                                style={{ color: accentColor }}
                            />
                        </div>
                        <div className="text-left p-2 rounded-lg print:border-none print:bg-transparent" style={{ backgroundColor: `${accentColor}20`, border: `1px solid ${accentColor}` }}>
                            <p className="text-xs font-bold text-gray-500 uppercase">CUSTOMER ID</p>
                            <EditableDocInput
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
                            <EditableDocInput
                                type="date"
                                value={currentDoc.documentDetails.date}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'date', e.target.value)}
                                className="font-bold p-0.5 text-gray-700 text-xs mt-1"
                                readOnly={!isEditable}
                            />
                        </div>
                        <div className="text-left p-2 rounded-lg print:border-none print:bg-transparent" style={{ backgroundColor: `${accentColor}20`, border: `1px solid ${accentColor}` }}>
                            <p className="text-xs font-bold text-gray-500 uppercase">TERMS</p>
                            <EditableDocInput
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

    const EditableDocInput = ({ value, onChange, className = '', readOnly, style = {}, type = 'text' }) => (
        <input
            type={type}
            value={value}
            onChange={onChange}
            className={`w-full font-normal p-0.5 text-xs text-gray-700 ${className} ${isEditable ? 'border-b border-gray-300 focus:outline-none bg-transparent' : 'border-none bg-transparent'} print:border-none print:bg-transparent print:shadow-none`}
            style={{ borderBottomColor: isEditable ? primaryColor : undefined, ...style }}
            readOnly={!isEditable || readOnly}
        />
    );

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
                            <EditableDocInput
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
                            <EditableDocInput
                                value={currentDoc.documentDetails.terms}
                                onChange={(e) => isEditable && handleTemplateDetailChange('documentDetails', 'terms', e.target.value)}
                                className="inline w-3/4 ml-1"
                            />
                        </p>
                        <p className="text-xs">
                            <span className="font-semibold">Prepared By:</span>
                            <EditableDocInput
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
                                <EditableDocInput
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
                <p className="text-xs text-gray-500 mt-2">
                    Please ensure payment is made to the following account details.
                </p>
                <p className="text-xs text-gray-500">
                    <span className='font-bold'>Account:</span> {brandingSettings.paymentDetails.accountHolder} ({brandingSettings.paymentDetails.bankName}) |
                    <span className='font-bold'> Acc No:</span> {brandingSettings.paymentDetails.accountNumber}
                </p>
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

    const EditableDocInput = ({ value, onChange, className = '', readOnly, style = {}, type = 'text' }) => (
        <input
            type={type}
            value={value}
            onChange={onChange}
            className={`w-full font-normal p-0.5 text-xs text-gray-900 ${className} ${isEditable ? 'border-b border-gray-400 focus:outline-none bg-transparent' : 'border-none bg-transparent'} print:border-none print:bg-transparent print:shadow-none`}
            style={{ borderBottomColor: isEditable ? primaryColor : undefined, ...style }}
            readOnly={!isEditable || readOnly}
        />
    );

    return (
        <div id="document-template" className="relative bg-white p-4 sm:p-10 max-w-4xl mx-auto shadow-2xl border border-gray-900 rounded-lg print:p-6 print:max-w-full print:mx-0 print:shadow-none print:border-none">

            {currentDoc.documentDetails.isPaid && currentDoc.documentType === 'Receipt' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none z
