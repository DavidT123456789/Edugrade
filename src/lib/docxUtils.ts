import JSZip from "jszip";

/**
 * Extracts raw header and footer text from a DOCX file (which is a ZIP container).
 * Word documents store headers as word/header1.xml, word/header2.xml, etc., 
 * and footers as word/footer1.xml, word/footer2.xml, etc.
 * Text elements inside these XMLs are stored in tags like <w:t>some text</w:t>.
 */
export async function extractHeadersAndFootersFromDocx(arrayBuffer: ArrayBuffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    let headerFooterText = "";

    // Filter files in the ZIP to locate Word headers and footers
    const files = Object.keys(zip.files).filter(
      (name) => name.startsWith("word/header") || name.startsWith("word/footer")
    );

    for (const fileName of files) {
      const xmlText = await zip.files[fileName].async("text");
      
      // Match text elements inside <w:t> tags using \b word boundary to avoid <w:tab>, <w:tbl>, etc.
      const matches = xmlText.matchAll(/<w:t\b[^>]*>(.*?)<\/w:t>/g);
      let fileText = "";
      
      for (const match of matches) {
        if (match[1]) {
          // Strip any residual XML tags nested inside just in case
          const cleanText = match[1].replace(/<[^>]+>/g, "");
          fileText += cleanText + " ";
        }
      }
      
      if (fileText.trim()) {
        // Decode common XML entities and collapse multiple whitespace
        const decoded = fileText
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/\s+/g, " ");
          
        // Only include if it contains meaningful text (at least one alphanumeric character)
        if (decoded.trim() && /[a-zA-Z0-9]/.test(decoded)) {
          headerFooterText += decoded.trim() + "\n";
        }
      }
    }

    return headerFooterText.trim();
  } catch (err) {
    console.error("Failed to extract headers/footers from DOCX:", err);
    return "";
  }
}
