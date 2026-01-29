
const text = `1   Carton Boxes   6,982.50 nos 6.65 1,050 nos 4819  Ghee Roast Masala  2   Carton Boxes   6,982.50 nos 6.65 1,050 nos 4819  Kundapura Chicken Masala  3   Carton Boxes   6,982.50 nos 6.65 1,050 nos 4819  Chicken Kabab Fry  4   Carton Boxes   6,982.50 nos 6.65 1,050 nos 4819  Fish Fry Masala  5   Carton Boxes   700 nos 4819  Outer Carton  27,930.00`;

function extractItems(text) {
    const items = [];
    
    // Find all SI numbers (1, 2, 3, etc.)
    const siPattern = /\b(\d+)\s+[A-Za-z]/g;
    const siMatches = [];
    let siMatch;
    
    while ((siMatch = siPattern.exec(text)) !== null) {
        const siNum = parseInt(siMatch[1]);
        if (siNum >= 1 && siNum <= 20) {
            siMatches.push({
                siNum: siNum,
                index: siMatch.index
            });
        }
    }
    
    console.log("Found SI matches:", siMatches.length);

    siMatches.forEach((siData, idx) => {
        const startPos = siData.index;
        const endPos = idx < siMatches.length - 1 ? siMatches[idx + 1].index : Math.min(text.length, startPos + 500);
        const itemBlock = text.substring(startPos, endPos);
        
        console.log(`\nProcessing Item ${siData.siNum}: "${itemBlock}"`);

        // New Regex for the observed pattern: Amount nos Rate Quantity nos HSN
        // 6,982.50 nos 6.65 1,050 nos 4819
        const fullMatch = itemBlock.match(/([\d,]+\.?\d{2})\s+nos\s+([\d.]+)\s+([\d,]+)\s+nos\s+(\d{4,8})/);
        
        if (fullMatch) {
            console.log("  Matched Pattern 1");
            const amount = fullMatch[1].replace(/,/g, '');
            const rate = fullMatch[2];
            const quantity = fullMatch[3].replace(/,/g, '');
            const hsn = fullMatch[4];
            
            // Description is before the numbers
            // The numbers start at fullMatch.index
            const descText = itemBlock.substring(0, fullMatch.index).trim();
            // Remove SI number
            let description = descText.replace(/^\d+\s+/, '').trim();
            
            // Also check for description AFTER the HSN?
            // "4819  Ghee Roast Masala"
            const afterMatch = itemBlock.substring(fullMatch.index + fullMatch[0].length).trim();
            if (afterMatch) {
                description += " " + afterMatch;
            }

            console.log("  HSN:", hsn);
            console.log("  Quantity:", quantity);
            console.log("  Rate:", rate);
            console.log("  Amount:", amount);
            console.log("  Description:", description);
            
            items.push({
                siNum: siData.siNum,
                description,
                hsn,
                quantity,
                rate,
                amount
            });
        } else {
            console.log("  No match for Pattern 1");
            // Try Item 5 pattern: Quantity nos HSN ... Amount
            // 700 nos 4819 ... 27,930.00
            const match2 = itemBlock.match(/([\d,]+)\s+nos\s+(\d{4,8})[^]*?([\d,]+\.?\d{2})/);
            if (match2) {
                console.log("  Matched Pattern 2");
                const quantity = match2[1].replace(/,/g, '');
                const hsn = match2[2];
                const amount = match2[3].replace(/,/g, '');
                
                const descText = itemBlock.substring(0, match2.index).trim();
                let description = descText.replace(/^\d+\s+/, '').trim();
                 // Check for text between HSN and Amount
                 // "4819  Outer Carton  27,930.00"
                 // match2[0] covers from Quantity to Amount.
                 // We need to extract text inside match2[0] but after HSN?
                 // match2[0] is "700 nos 4819  Outer Carton  27,930.00"
                 const innerText = match2[0];
                 const hsnIndex = innerText.indexOf(hsn);
                 const amountIndex = innerText.lastIndexOf(match2[3]); // 27,930.00
                 if (hsnIndex !== -1 && amountIndex !== -1) {
                     const midText = innerText.substring(hsnIndex + hsn.length, amountIndex).trim();
                     if (midText) description += " " + midText;
                 }

                console.log("  HSN:", hsn);
                console.log("  Quantity:", quantity);
                console.log("  Amount:", amount);
                console.log("  Description:", description);
                
                 items.push({
                    siNum: siData.siNum,
                    description,
                    hsn,
                    quantity,
                    amount
                });
            }
        }
    });
    
    return items;
}

extractItems(text);
