// taxRate retains the existing per-component rate: 9 means 18% total GST.
export function invoiceTaxRows(invoice) {
    const rate = Number(invoice.taxRate ?? (Number(invoice.taxGstAmount ?? invoice.taxAmount) > 0 ? 9 : 0));
    const taxable = Math.max(0, Number(invoice.subtotal ?? invoice.subTotal ?? 0) - Number(invoice.discount || 0));
    const amount = Number(invoice.taxGstAmount ?? invoice.taxAmount ?? (taxable * rate * 2 / 100));
    if (!amount) return [];
    return invoice.taxType === 'IGST'
        ? [{ label: `IGST ${rate * 2}%`, amount }]
        : [{ label: `CGST ${rate}%`, amount: amount / 2 }, { label: `SGST ${rate}%`, amount: amount / 2 }];
}
