pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

async function parsePDFInvoice(arrayBuffer) {
    try {
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const numPages = pdf.numPages;
        
        let fullText = '';
        
        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            
            let lastY = null;
            let textBuffer = '';

            textContent.items.forEach((item) => {
                const currentY = item.transform[5]; // y-coordinate
                
                if (lastY !== null && Math.abs(currentY - lastY) > 5) {
                    textBuffer += '\n';
                } else if (textBuffer.length > 0 && !textBuffer.endsWith('\n') && !textBuffer.endsWith(' ')) {
                    textBuffer += ' ';
                }
                
                textBuffer += item.str;
                lastY = currentY;
            });
            
            fullText += textBuffer + '\n';
        }
        const invoiceData = extractInvoiceData(fullText);
        
        return invoiceData;
    } catch (error) {
        console.error('Error parsing PDF:', error);
        throw error;
    }
}

function extractInvoiceData(text) {
    const result = {
        seller: extractSellerInfo(text),
        customer: extractCustomerInfo(text),
        invoice: extractInvoiceInfo(text),
        items: extractItems(text),
        charges: extractCharges(text),
        taxSummary: extractTaxSummary(text),
    };
    
    return result;
}

function extractSellerInfo(text) {
    const seller = {
        name: null,
        phone: null,
        StateName: null,
        code: null
    };

    const buyerMatch = text.match(/Buyer\s*\(Bill\s+to\)\s*([^\r\n]+)/i);
    if (buyerMatch) {
        seller.name = buyerMatch[1].trim();
    }

    const buyerIndex = text.indexOf('Buyer (Bill to)');
    if (buyerIndex !== -1) {
        const buyerSection = text.substring(buyerIndex, buyerIndex + 600);
        
        // Extract Phone
        const phoneMatch = buyerSection.match(/PH\s*:\s*(\d+)/i);
        if (phoneMatch) {
            seller.phone = phoneMatch[1].trim();
        }

        // Extract State Name and Code
        // Pattern: State Name : New Jersey
        const stateMatch = buyerSection.match(/State\s+Name\s*:\s*([^\r\n,]+)/i);
        if (stateMatch) {
            seller.StateName = stateMatch[1].trim();
        }
        
        // Code might be with State Name or separate, but for US states usually no numeric code like GST state code
        // If there is a "Code : 29" pattern in this section
        const codeMatch = buyerSection.match(/Code\s*:\s*(\d+)/i);
        if (codeMatch) {
            seller.code = codeMatch[1].trim();
        }
    }

    return seller;
}

function extractCustomerInfo(text) {
    const customer = {
        name: null,
        phone: null,
        StateName: null,
        code: null
    };

    // Extract Consignee (Ship to) name
    const consigneeMatch = text.match(/Consignee\s*\(Ship\s+to\)\s*([^\r\n]+)/i);
    if (consigneeMatch) {
        customer.name = consigneeMatch[1].trim();
    }

    // Extract Consignee details from section
    const consigneeIndex = text.indexOf('Consignee (Ship to)');
    if (consigneeIndex !== -1) {
        const consigneeSection = text.substring(consigneeIndex, consigneeIndex + 800);
        
        // Extract Phone
        const phoneMatch = consigneeSection.match(/PH\s*:\s*(\d+)/i);
        if (phoneMatch) {
            customer.phone = phoneMatch[1].trim();
        }

        // Extract State Name and Code
        // Pattern: State Name : Karnataka, Code : 29
        const stateMatch = consigneeSection.match(/State\s+Name\s*:\s*([^,]+)/i);
        if (stateMatch) {
            customer.StateName = stateMatch[1].trim();
        }

        const codeMatch = consigneeSection.match(/Code\s*:\s*(\d+)/i);
        if (codeMatch) {
            customer.code = codeMatch[1].trim();
        }
    }

    return customer;
}

function extractInvoiceInfo(text) {
    const invoice = {
        invoiceNumber: null,
        invoiceDate: null,
        // invoiceType: null,
        // currency: "INR"
    };

    // Extract invoice number
    const invoiceNoMatch = text.match(/Invoice\s+No\.\s*([^\r\n]+)/i);
    if (invoiceNoMatch) {
        invoice.invoiceNumber = invoiceNoMatch[1].trim().split(/\s+/)[0]; // Get first part before date
    }

    // Extract invoice date and convert to YYYY-MM-DD format
    const dateMatch = text.match(/Dated\s+(\d{1,2})[\/\-](\w{3})[\/\-](\d{2,4})/i) ||
                     text.match(/(\d{1,2})[\/\-](\w{3})[\/\-](\d{2,4})/i);
    if (dateMatch) {
        const day = dateMatch[1].padStart(2, '0');
        const month = getMonthNumber(dateMatch[2]);
        const year = dateMatch[3].length === 2 ? '20' + dateMatch[3] : dateMatch[3];
        invoice.invoiceDate = `${year}-${month}-${day}`;
    }

    // Extract invoice type
    // if (text.match(/SUPPLY\s+MEANT\s+FOR\s+EXPORT/i)) {
    //     invoice.invoiceType = "Export with IGST";
    // }

    return invoice;
}

function extractItems(text) {
    const items = [];
    
    // Find items section
    const itemsStartIndex = text.search(/Sl\s*No\.|Description\s+of\s+Goods/i);
    if (itemsStartIndex === -1) return items;
    
    const itemsSection = text.substring(itemsStartIndex, itemsStartIndex + 5000);
    
    // Find all SI numbers (1, 2, 3, etc.) - look for pattern: number followed by space and letter
    const siPattern = /\b(\d+)\s+[A-Za-z]/g;
    const siMatches = [];
    let siMatch;
    
    while ((siMatch = siPattern.exec(itemsSection)) !== null) {
        const siNum = parseInt(siMatch[1]);
        // Only process SI numbers 1-20
        if (siNum >= 1 && siNum <= 20) {
            siMatches.push({
                siNum: siNum,
                index: siMatch.index
            });
        }
    }
    
    // For each SI number, extract the item details
    siMatches.forEach((siData, idx) => {
        const startPos = siData.index;
        // Find end of this item (next SI number or end of section)
        const endPos = idx < siMatches.length - 1 ? siMatches[idx + 1].index : Math.min(itemsSection.length, startPos + 500);
        const itemBlock = itemsSection.substring(startPos, endPos);
        
        // Pattern 1: Amount nos Rate Quantity nos HSN
        // Example: 6,982.50 nos 6.65 1,050 nos 4819
        const fullMatch = itemBlock.match(/([\d,]+\.?\d{2})\s+nos\s+([\d.]+)\s+([\d,]+)\s+nos\s+(\d{4,8})/);

        // Pattern 3: HSN Quantity nos Rate nos Amount (Standard format in new PDF)
        // Example: 4819 4,000 nos 16.00 nos 64,000.00
        const stdMatch = itemBlock.match(/(\d{4,8})\s+([\d,]+)\s+nos\s+([\d,]+\.?\d*)\s+nos\s+([\d,]+\.?\d{2})/);
        
        // Pattern 4: HSN Quantity nos (Partial - missing rate/amount)
        // Example: 4819 700 nos
        const partialMatch = itemBlock.match(/(\d{4,8})\s+([\d,]+)\s+nos/);

        if (fullMatch) {
            const amount = fullMatch[1].replace(/,/g, '');
            const rate = fullMatch[2];
            const quantity = fullMatch[3].replace(/,/g, '');
            const hsn = fullMatch[4];
            
            // Description is before the numbers
            const descText = itemBlock.substring(0, fullMatch.index).trim();
            let description = descText.replace(/^\d+\s+/, '').trim();
            
            const afterMatch = itemBlock.substring(fullMatch.index + fullMatch[0].length).trim();
            if (afterMatch) {
                description += " " + afterMatch;
            }
            
            description = cleanDescription(description);
            
            // Extract GST
            const gst = extractItemGST(hsn, text);
            
            const item = {
                itemKey: generateItemKey(description),
                description: description || `Item ${siData.siNum}`,
                hsn: hsn,
                quantity: parseInt(quantity),
                unit: "nos",
                rate: parseFloat(rate),
                amount: parseFloat(amount),
                // gst: gst,
            };
            
            items.push(item);
        } else if (stdMatch) {
            const hsn = stdMatch[1];
            const quantity = stdMatch[2].replace(/,/g, '');
            const rate = stdMatch[3].replace(/,/g, '');
            const amount = stdMatch[4].replace(/,/g, '');
            
            // Description is before the HSN
            const descText = itemBlock.substring(0, stdMatch.index).trim();
            let description = descText.replace(/^\d+\s+/, '').trim();
            
            description = cleanDescription(description);
            const gst = extractItemGST(hsn, text);
            
            items.push({
                itemKey: generateItemKey(description),
                description: description || `Item ${siData.siNum}`,
                hsn: hsn,
                quantity: parseInt(quantity),
                unit: "nos",
                rate: parseFloat(rate),
                amount: parseFloat(amount),
            });
        } else if (partialMatch) {
            // Handle case where Rate and Amount are missing
            const hsn = partialMatch[1];
            const quantity = partialMatch[2].replace(/,/g, '');
            
            // Description is before the HSN
            const descText = itemBlock.substring(0, partialMatch.index).trim();
            let description = descText.replace(/^\d+\s+/, '').trim();
            
            description = cleanDescription(description);
            const gst = extractItemGST(hsn, text);
            
            items.push({
                itemKey: generateItemKey(description),
                description: description || `Item ${siData.siNum}`,
                hsn: hsn,
                quantity: parseInt(quantity),
                unit: "nos",
                rate: null,
                amount: null, // No amount found
            });
        } else {
            // Pattern 2: Quantity nos HSN ... Amount (for Item 5)
            // Example: 700 nos 4819 ... 27,930.00
            const match2 = itemBlock.match(/([\d,]+)\s+nos\s+(\d{4,8})[^]*?([\d,]+\.?\d{2})/);
            if (match2) {
                const quantity = match2[1].replace(/,/g, '');
                const hsn = match2[2];
                const amount = match2[3].replace(/,/g, '');
                
                const descText = itemBlock.substring(0, match2.index).trim();
                let description = descText.replace(/^\d+\s+/, '').trim();
                
                // Extract text between HSN and Amount
                const innerText = match2[0];
                const hsnIndex = innerText.indexOf(hsn);
                const amountIndex = innerText.lastIndexOf(match2[3]);
                if (hsnIndex !== -1 && amountIndex !== -1) {
                    const midText = innerText.substring(hsnIndex + hsn.length, amountIndex).trim();
                    if (midText) description += " " + midText;
                }
                
                description = cleanDescription(description);
                
                const gst = extractItemGST(hsn, text);
                
                const item = {
                    itemKey: generateItemKey(description),
                    description: description || `Item ${siData.siNum}`,
                    hsn: hsn,
                    quantity: parseInt(quantity),
                    unit: "nos",
                    rate: null, // Rate not found in this pattern
                    amount: parseFloat(amount),
                    // gst: gst,
                };
                
                items.push(item);
            }
        }
    });
    
    return items;
}

function extractItemGST(hsn, text) {
    const gst = {
        type: "IGST",
        rate: null,
        amount: null,
        totalTax: null
    };
    
    // Find tax summary table - look for HSN/SAC column with this HSN
    // Pattern: HSN | Taxable Value | IGST Rate | IGST Amount | Total Tax Amount
    // Example: "4819 64,000.00 5% 3,200.00 3,200.00"
    // Adjusted regex to match: HSN Space TaxableValue Space Rate% Space Amount Space Total
    const taxTableMatch = text.match(new RegExp(`${hsn}\\s+([\\d,]+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)%\\s+([\\d,]+(?:\\.\\d+)?)\\s+([\\d,]+(?:\\.\\d+)?)`, 'i'));
    
    if (taxTableMatch) {
        gst.rate = parseFloat(taxTableMatch[2]);
        gst.amount = parseFloat(taxTableMatch[3].replace(/,/g, ''));
        gst.totalTax = parseFloat(taxTableMatch[4].replace(/,/g, ''));
    } else {
        // Try alternative pattern - HSN followed by values in different order
        const altPattern = new RegExp(`${hsn}[^\\d]*([\\d,]+(?:\\.\\d+)?)[^%]*(\\d+)%[^\\d]*([\\d,]+(?:\\.\\d+)?)`, 'i');
        const altMatch = text.match(altPattern);
        if (altMatch && altMatch[2]) {
            gst.rate = parseFloat(altMatch[2]);
            gst.amount = parseFloat(altMatch[3]?.replace(/,/g, '') || 0);
            gst.totalTax = gst.amount; // Assume total is same if not found
        }
    }
    
    return gst.rate ? gst : null;
}

function extractCharges(text) {
    const charges = {
        packingAndForwarding: null,
        igstOutput: null,
        roundOff: null
    };
    
    const packingMatch = text.match(/Packing\s*&\s*Forwarding[^\d]*([\d,]+\.?\d*)/i);
    if (packingMatch) {
        charges.packingAndForwarding = parseFloat(packingMatch[1].replace(/,/g, ''));
    }

    const igstMatch = text.match(/IGST\s+Out\s+Put[^\d]*([\d,]+\.?\d*)/i);
    if (igstMatch) {
        charges.igstOutput = parseFloat(igstMatch[1].replace(/,/g, ''));
    }

    const roundOffMatch = text.match(/Round\s+Off[^\d]*([\d,]+\.?\d*)/i);
    if (roundOffMatch) {
        charges.roundOff = parseFloat(roundOffMatch[1].replace(/,/g, ''));
    }
    
    return charges;
}

function extractTaxSummary(text) {
    const taxSummary = [];
    
    console.log("Extracting Tax Summary...");
    
    // Instead of relying on headers which might be scrambled, look for lines that:
    // 1. Start with an HSN (4-8 digits)
    // 2. Contain a percentage symbol (%)
    // 3. Contain multiple numbers
    
    // Capture the whole line first
    const potentialRowPattern = /(\d{4,8})\s+.*%/g;
    
    // We'll search in the whole text, but tax summary is usually at the end.
    // To be safe, we can check if the line looks like a tax row.
    
    let match;
    while ((match = potentialRowPattern.exec(text)) !== null) {
        const line = match[0] + text.substring(match.index + match[0].length).split('\n')[0];
        console.log("Analyzing potential tax line:", line);
        
        // Pattern A: Standard (HSN Taxable Rate% IGST Total)
        // 4819 64,000.00 5% 3,200.00 3,200.00
        const stdPattern = /(\d{4,8})\s+([\d,]+\.?\d*)\s+(\d+\.?\d*)\s*%\s+([\d,]+\.?\d*)\s+([\d,]+\.?\d*)/;
        
        // Pattern B: Reverse/Scrambled (HSN Total IGST Rate% Taxable)
        // 4819 3,200.00 3,200.00 5% 64,000.00
        const revPattern = /(\d{4,8})\s+([\d,]+\.?\d*)\s+([\d,]+\.?\d*)\s+(\d+\.?\d*)\s*%\s+([\d,]+\.?\d*)/;
        
        const stdMatch = line.match(stdPattern);
        const revMatch = line.match(revPattern);
        
        if (stdMatch) {
            console.log("Matched Standard Pattern");
            taxSummary.push({
                hsn: stdMatch[1],
                taxAbleValue: parseFloat(stdMatch[2].replace(/,/g, '')),
                gstRate: stdMatch[3] + '%',
                gstAmount: parseFloat(stdMatch[4].replace(/,/g, '')),
                totalTaxAmount: parseFloat(stdMatch[5].replace(/,/g, ''))
            });
        } else if (revMatch) {
            console.log("Matched Reverse Pattern");
            // In reverse pattern: HSN(1) Total(2) IGST(3) Rate(4) Taxable(5)
            taxSummary.push({
                hsn: revMatch[1],
                taxAbleValue: parseFloat(revMatch[5].replace(/,/g, '')),
                gstRate: revMatch[4] + '%',
                gstAmount: parseFloat(revMatch[3].replace(/,/g, '')),
                totalTaxAmount: parseFloat(revMatch[2].replace(/,/g, ''))
            });
        }
    }
    
    // Deduplicate based on HSN if needed (in case of overlap with other sections, though unlikely with % check)
    // For now, return all matches found
    
    return taxSummary;
}

function extractTotals(text) {
    const totals = {
        totalQuantity: null,
        grossAmount: null,
        totalTaxAmount: null,
        netPayableAmount: null
    };
    
    const qtyMatch = text.match(/Total\s+([\d,]+)\s+nos/i) ||
                    text.match(/Total[^\d]*([\d,]+)\s+nos/i);
    if (qtyMatch) {
        totals.totalQuantity = parseInt(qtyMatch[1].replace(/,/g, ''));
    }
    
    const grossMatch = text.match(/HSN\/SAC[^]*?Total[^]*?Taxable[^]*?Value[^\d]*([\d,]+\.?\d*)/i) ||
                      text.match(/Total\s+Taxable[^]*?Value[^\d]*([\d,]+\.?\d*)/i);
    if (grossMatch) {
        totals.grossAmount = parseFloat(grossMatch[1].replace(/,/g, ''));
    }
    
    const taxMatch = text.match(/Total\s+Tax\s+Amount[^\d]*([\d,]+\.?\d*)/i) ||
                     text.match(/HSN\/SAC[^]*?Total[^]*?Tax\s+Amount[^\d]*([\d,]+\.?\d*)/i) ||
                     text.match(/Tax\s+Amount[^]*?₹[^\d]*([\d,]+\.?\d*)/i);
    if (taxMatch) {
        totals.totalTaxAmount = parseFloat(taxMatch[1].replace(/,/g, ''));
    }
    
    const netMatch = text.match(/Amount\s+Chargeable[^]*?₹\s*([\d,]+\.?\d*)/i) ||
                    text.match(/₹\s*([\d,]+\.?\d*)\s*E\.\s*&\s*O\.\s*E/i) ||
                    text.match(/₹\s*([\d,]+\.?\d*)\s*Indian\s+Rupees/i);
    if (netMatch) {
        totals.netPayableAmount = parseFloat(netMatch[1].replace(/,/g, ''));
    }
    
    return totals;
}

function generateKey(name) {
    if (!name) return null;
    return name.toUpperCase()
        .replace(/[^A-Z0-9\s]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 50);
}

function generateItemKey(description) {
    if (!description) return null;
    const key = description.toUpperCase()
        .replace(/[^A-Z0-9\s]/g, '')
        .replace(/\s+/g, '_')
        .substring(0, 30);
    return key || 'ITEM';
}

function cleanDescription(desc) {
    return desc.replace(/\s+/g, ' ')
        .replace(/^\s+|\s+$/g, '')
        .trim();
}

function getMonthNumber(monthStr) {
    const months = {
        'jan': '01', 'feb': '02', 'mar': '03', 'apr': '04',
        'may': '05', 'jun': '06', 'jul': '07', 'aug': '08',
        'sep': '09', 'oct': '10', 'nov': '11', 'dec': '12'
    };
    return months[monthStr.toLowerCase().substring(0, 3)] || '01';
}
