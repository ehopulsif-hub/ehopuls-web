/* ==========================================================================
   ЕХО ПУЛЬС — Pure-JS Native .xlsx (OOXML) Workbook Builder
   Zero dependencies · Real column widths · Styled headers · Number formats ·
   Frozen panes · AutoFilter · Multi-sheet support · Zero Excel warnings
   ========================================================================== */

(function (global) {
  "use strict";

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function strToUtf8(str) {
    return new TextEncoder().encode(String(str));
  }

  function buildZip(entries) {
    // Uncompressed Store (method 0) ZIP — valid OOXML, instant, zero dependencies
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0xf) << 5) | (now.getDate() & 0x1f);

    for (const entry of entries) {
      const nameBytes = strToUtf8(entry.name);
      const dataBytes = typeof entry.data === "string" ? strToUtf8(entry.data) : entry.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true); // method: store
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central Directory Header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + size;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  function xmlEsc(v) {
    return String(v ?? "")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function colLetter(idx1) {
    let n = idx1;
    let s = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function sanitizeSheetName(name, fallbackIdx) {
    const cleaned = String(name || `Аркуш ${fallbackIdx}`)
      .replace(/[:\\/?*\[\]]/g, " ")
      .trim()
      .slice(0, 31);
    return cleaned || `Аркуш ${fallbackIdx}`;
  }

  /* Style indices in xl/styles.xml:
     0  = Default (Calibri 10pt, thin border)
     1  = Title Banner (13pt Bold White, Dark Teal #162320 fill, left/vcenter)
     2  = Subtitle Banner (10pt Italic #2F443E, Soft Sage #EDF3F0 fill, left/vcenter)
     3  = Table Header (10pt Bold White, Deep Slate-Teal #203631 fill, center/vcenter, wrap)
     4  = Data Text Left (10pt #1C2623, white fill, thin border, wrap)
     5  = Data Text Left Zebra (10pt #1C2623, #F7F9F8 fill, thin border, wrap)
     6  = Data Center (10pt #1C2623, white fill, thin border, center)
     7  = Data Center Zebra (10pt #1C2623, #F7F9F8 fill, thin border, center)
     8  = Money (10pt #1C2623, white fill, thin border, right, #,##0 "грн")
     9  = Money Zebra (10pt #1C2623, #F7F9F8 fill, thin border, right, #,##0 "грн")
     10 = Int (10pt #1C2623, white fill, thin border, center, #,##0)
     11 = Int Zebra (10pt #1C2623, #F7F9F8 fill, thin border, center, #,##0)
     12 = Status OK (10pt Bold #165B40, #E7F4EE fill, thin border, center)
     13 = Status Warn (10pt Bold #9A5B13, #FDF2E4 fill, thin border, center)
     14 = Status Danger (10pt Bold #9C2B3C, #FBEAEA fill, thin border, center)
     15 = Total Label (10pt Bold #162320, #E6F0EC fill, top+double bottom border, left)
     16 = Total Money (11pt Bold #162320, #E6F0EC fill, top+double bottom border, right, #,##0 "грн")
     17 = Total Int (10pt Bold #162320, #E6F0EC fill, top+double bottom border, center, #,##0)
     18 = Net Highlight Label (11pt Bold #165B40, #D9EFE6 fill, top+double bottom border, left)
     19 = Net Highlight Money (11pt Bold #165B40, #D9EFE6 fill, top+double bottom border, right, #,##0 "грн")
     20 = Section Subheader (11pt Bold #162320, #EDF3F0 fill, thin border, left)
     21 = Money Danger (10pt Bold #9C2B3C, white fill, thin border, right, #,##0 "грн")
     22 = Money OK (10pt Bold #165B40, white fill, thin border, right, #,##0 "грн")
  */

  const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0&quot; грн&quot;;-#,##0&quot; грн&quot;;0&quot; грн&quot;"/>
    <numFmt numFmtId="165" formatCode="#,##0"/>
  </numFmts>
  <fonts count="9">
    <font><sz val="10"/><color rgb="FF1C2623"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><i/><sz val="10"/><color rgb="FF2F443E"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF165B40"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF9A5B13"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF9C2B3C"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF162320"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF165B40"/><name val="Calibri"/></font>
  </fonts>
  <fills count="10">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF162320"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEDF3F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF203631"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF7F9F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE7F4EE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDF2E4"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFBEAEA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD9EFE6"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD5DDD9"/></left>
      <right style="thin"><color rgb="FFD5DDD9"/></right>
      <top style="thin"><color rgb="FFD5DDD9"/></top>
      <bottom style="thin"><color rgb="FFD5DDD9"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FFB8C7C1"/></left>
      <right style="thin"><color rgb="FFB8C7C1"/></right>
      <top style="medium"><color rgb="FF203631"/></top>
      <bottom style="double"><color rgb="FF203631"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FF203631"/></left>
      <right style="thin"><color rgb="FF203631"/></right>
      <top style="thin"><color rgb="FF203631"/></top>
      <bottom style="medium"><color rgb="FF162320"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="23">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="7" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="7" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="9" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="8" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <xf numFmtId="164" fontId="6" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  function renderCellXml(ref, cell) {
    if (cell === null || cell === undefined) return `<c r="${ref}"/>`;
    const isObj = typeof cell === "object" && cell !== null;
    const val = isObj ? cell.v : cell;
    const style = isObj && cell.s !== undefined ? cell.s : 0;
    const sAttr = style ? ` s="${style}"` : "";

    if (val === "" || val === null || val === undefined) {
      return `<c r="${ref}"${sAttr}/>`;
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return `<c r="${ref}"${sAttr} t="n"><v>${val}</v></c>`;
    }
    return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
  }

  function buildWorksheetXml(sheet, isFirstSheet) {
    const cols = sheet.cols || [];
    const rows = sheet.rows || [];
    const merges = sheet.merges || [];
    const freezeRow = sheet.freezeRow || 0;
    const autoFilter = sheet.autoFilter || "";
    const tabAttr = isFirstSheet ? ` tabSelected="1"` : "";

    const sheetViews = freezeRow > 0
      ? `<sheetViews><sheetView${tabAttr} workbookViewId="0"><pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView${tabAttr} workbookViewId="0"/></sheetViews>`;

    const colsXml = cols.length
      ? `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Number(w) || 14}" customWidth="1"/>`).join("")}</cols>`
      : "";

    const rowsXml = rows
      .map((row, idx) => {
        const rNum = idx + 1;
        const cells = Array.isArray(row) ? row : (row.cells || []);
        const ht = !Array.isArray(row) && row.h ? ` ht="${row.h}" customHeight="1"` : "";
        const cellsXml = cells
          .map((c, cIdx) => renderCellXml(`${colLetter(cIdx + 1)}${rNum}`, c))
          .join("");
        return `<row r="${rNum}"${ht}>${cellsXml}</row>`;
      })
      .join("");

    const afXml = autoFilter ? `<autoFilter ref="${autoFilter}"/>` : "";
    const mergesXml = merges.length
      ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "";

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${sheetViews}
  <sheetFormatPr defaultRowHeight="20"/>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${afXml}
  ${mergesXml}
  <pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  }

  function buildXlsxBytes(sheets) {
    const safeSheets = sheets.map((sh, i) => ({
      ...sh,
      safeName: sanitizeSheetName(sh.name, i + 1),
    }));

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${safeSheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("\n  ")}
</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${safeSheets.map((sh, i) => `<sheet name="${xmlEsc(sh.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("\n    ")}
  </sheets>
</workbook>`;

    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("\n  ")}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const entries = [
      { name: "[Content_Types].xml", data: contentTypes },
      { name: "_rels/.rels", data: rootRels },
      { name: "xl/workbook.xml", data: wbXml },
      { name: "xl/_rels/workbook.xml.rels", data: wbRels },
      { name: "xl/styles.xml", data: STYLES_XML },
    ];

    safeSheets.forEach((sh, i) => {
      entries.push({
        name: `xl/worksheets/sheet${i + 1}.xml`,
        data: buildWorksheetXml(sh, i === 0),
      });
    });

    return buildZip(entries);
  }

  function downloadXlsx(filename, sheets) {
    const bytes = buildXlsxBytes(sheets);
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // Helper to build standard clinic title + subtitle + blank row + header row
  function makeBanner(title, subtitle, colCount) {
    const lastCol = colLetter(colCount);
    const pad = (val, s) => {
      const arr = [{ v: val, s }];
      for (let i = 1; i < colCount; i++) arr.push({ v: "", s });
      return arr;
    };
    return {
      rows: [
        { h: 28, cells: pad(title, 1) },
        { h: 20, cells: pad(subtitle, 2) },
        { h: 8, cells: [] },
      ],
      merges: [`A1:${lastCol}1`, `A2:${lastCol}2`],
    };
  }

  global.EhoXlsx = {
    S: {
      DEFAULT: 0,
      TITLE: 1,
      SUBTITLE: 2,
      HEADER: 3,
      TEXT: 4,
      TEXT_Z: 5,
      CENTER: 6,
      CENTER_Z: 7,
      MONEY: 8,
      MONEY_Z: 9,
      INT: 10,
      INT_Z: 11,
      OK: 12,
      WARN: 13,
      DANGER: 14,
      TOTAL_LBL: 15,
      TOTAL_MONEY: 16,
      TOTAL_INT: 17,
      NET_LBL: 18,
      NET_MONEY: 19,
      SECTION: 20,
      MONEY_DANGER: 21,
      MONEY_OK: 22,
    },
    colLetter,
    makeBanner,
    buildXlsxBytes,
    downloadXlsx,
  };
})(typeof window !== "undefined" ? window : globalThis);
