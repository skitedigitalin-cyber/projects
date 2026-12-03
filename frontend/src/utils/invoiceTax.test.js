import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoiceTaxRows } from './invoiceTax.js';

test('Alice Blue retains total GST when switching from split GST to IGST', () => {
    const invoice = { subtotal: 39200, taxRate: 9, taxGstAmount: 7056 };
    assert.deepEqual(invoiceTaxRows(invoice), [
        { label: 'CGST 9%', amount: 3528 }, { label: 'SGST 9%', amount: 3528 }
    ]);
    assert.deepEqual(invoiceTaxRows({ ...invoice, taxType: 'IGST' }), [{ label: 'IGST 18%', amount: 7056 }]);
});

test('tax-free invoices and discounted taxable values', () => {
    assert.deepEqual(invoiceTaxRows({ subtotal: 39200, taxRate: 0, taxType: 'IGST' }), []);
    assert.deepEqual(invoiceTaxRows({ subtotal: 1000, discount: 100, taxRate: 9, taxType: 'IGST' }), [{ label: 'IGST 18%', amount: 162 }]);
    assert.deepEqual(invoiceTaxRows({ subtotal: 1000, discount: 2000, taxRate: 9 }), []);
});

test('stored tax amounts survive reopening and custom rates', () => {
    const invoice = JSON.parse(JSON.stringify({ taxType: 'IGST', taxRate: 2.5, taxGstAmount: 50 }));
    assert.deepEqual(invoiceTaxRows(invoice), [{ label: 'IGST 5%', amount: 50 }]);
});
