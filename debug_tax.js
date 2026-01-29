
const text = `
Amount Chargeable (in words) E. & O.E
Indian Rupees Eighty Five Thousand Four Hundred Ninety Seven Only
HSN/SAC Taxable IGST Total
Value Rate Amount Tax Amount
4819 64,000.00 5% 3,200.00 3,200.00
82073000 5,000.00 18% 900.00 900.00
Total 69,000.00 4,100.00 4,100.00
Tax Amount (in words) : Indian Rupees Four Thousand One Hundred Only
`;

function extractTaxSummary(text) {
    const taxSummary = [];
    
    console.log("Full Text length:", text.length);
    
    // Locate Tax Summary section
    const taxSectionStart = text.search(/HSN\/SAC\s+Taxable|Taxable\s+Value/i);
    console.log("Tax Section Start:", taxSectionStart);
    
    if (taxSectionStart === -1) return taxSummary;
    
    const taxSection = text.substring(taxSectionStart);
    console.log("Tax Section Content:\n", taxSection);
    
    // Find all lines that look like tax rows
    // Pattern: HSN TaxableValue Rate% Amount Total
    const taxRowPattern = /(\d{4,8})\s+([\d,]+\.?\d*)\s+(\d+\.?\d*)%\s+([\d,]+\.?\d*)\s+([\d,]+\.?\d*)/g;
    
    let match;
    while ((match = taxRowPattern.exec(taxSection)) !== null) {
        console.log("Match found:", match[0]);
        taxSummary.push({
            hsn: match[1],
            taxAbleValue: parseFloat(match[2].replace(/,/g, '')),
            gstRate: match[3] + '%',
            gstAmount: parseFloat(match[4].replace(/,/g, '')),
            totalTaxAmount: parseFloat(match[5].replace(/,/g, ''))
        });
    }
    
    return taxSummary;
}

const result = extractTaxSummary(text);
console.log("Result:", JSON.stringify(result, null, 2));
