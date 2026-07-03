"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseJSON = parseJSON;
exports.parseEmail = parseEmail;
exports.parsePDF = parsePDF;
exports.parseRecord = parseRecord;
/**
 * Parses raw JSON string into standard RecordPayload.
 */
function parseJSON(raw) {
    const data = JSON.parse(raw);
    return {
        customer_id: String(data.customer_id || '').trim(),
        email: String(data.email || '').trim(),
        amount: typeof data.amount === 'number' ? data.amount : parseFloat(data.amount || '0'),
        currency: String(data.currency || 'USD').trim().toUpperCase(),
        timestamp: String(data.timestamp || new Date().toISOString()).trim(),
        notes: data.notes ? String(data.notes).trim() : undefined,
        ...data // preserve other extra fields
    };
}
/**
 * Parses simulated raw email content (RFC-822 headers + body key-values) into standard RecordPayload.
 */
function parseEmail(raw) {
    const lines = raw.split(/\r?\n/);
    let bodyStart = false;
    const headers = {};
    const bodyLines = [];
    for (const line of lines) {
        if (!bodyStart) {
            if (line.trim() === '') {
                bodyStart = true;
                continue;
            }
            const match = line.match(/^([A-Za-z0-9-]+):\s*(.*)$/);
            if (match) {
                headers[match[1].toLowerCase()] = match[2].trim();
            }
        }
        else {
            bodyLines.push(line);
        }
    }
    const bodyText = bodyLines.join('\n');
    // Extract fields using Regex from body
    const customerIdMatch = bodyText.match(/(?:Customer ID|Customer):\s*([A-Za-z0-9-]+)/i);
    const emailMatch = bodyText.match(/(?:Email|E-mail):\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
    const amountMatch = bodyText.match(/(?:Amount):\s*\$?([0-9]+(?:\.[0-9]+)?)/i);
    const currencyMatch = bodyText.match(/(?:Currency):\s*([A-Z]{3})/i);
    const notesMatch = bodyText.match(/(?:Notes):\s*(.*)$/im);
    return {
        customer_id: customerIdMatch ? customerIdMatch[1].trim() : '',
        email: emailMatch ? emailMatch[1].trim() : '',
        amount: amountMatch ? parseFloat(amountMatch[1]) : 0,
        currency: currencyMatch ? currencyMatch[1].toUpperCase() : 'USD',
        timestamp: headers['date'] ? new Date(headers['date']).toISOString() : new Date().toISOString(),
        notes: notesMatch ? notesMatch[1].trim() : undefined
    };
}
/**
 * Parses simulated PDF invoice text outputs into standard RecordPayload.
 */
function parsePDF(raw) {
    // Extract fields using regex patterns tailored for invoice layout
    const customerIdMatch = raw.match(/(?:Billed To|Customer ID|Client):\s*([A-Za-z0-9-]+)/i);
    const emailMatch = raw.match(/(?:Client Email|Email):\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
    const totalDueMatch = raw.match(/(?:Total Due|Total|Amount):\s*\$?([0-9]+(?:\.[0-9]+)?)\s*([A-Z]{3})?/i);
    const dateMatch = raw.match(/(?:Date):\s*([0-9T:\-Z]+|[A-Za-z0-9\s,]+)/i);
    const notesMatch = raw.match(/(?:Notes):\s*(.*)$/im);
    let amount = 0;
    let currency = 'USD';
    if (totalDueMatch) {
        amount = parseFloat(totalDueMatch[1]);
        if (totalDueMatch[2]) {
            currency = totalDueMatch[2].toUpperCase();
        }
    }
    let timestamp = new Date().toISOString();
    if (dateMatch) {
        const parsedDate = Date.parse(dateMatch[1].trim());
        if (!isNaN(parsedDate)) {
            timestamp = new Date(parsedDate).toISOString();
        }
    }
    return {
        customer_id: customerIdMatch ? customerIdMatch[1].trim() : '',
        email: emailMatch ? emailMatch[1].trim() : '',
        amount,
        currency,
        timestamp,
        notes: notesMatch ? notesMatch[1].trim() : undefined
    };
}
/**
 * Master parser router.
 */
function parseRecord(sourceType, raw) {
    switch (sourceType) {
        case 'json':
            return parseJSON(raw);
        case 'email':
            return parseEmail(raw);
        case 'pdf':
            return parsePDF(raw);
        default:
            throw new Error(`Unsupported source type: ${sourceType}`);
    }
}
//# sourceMappingURL=parsers.js.map