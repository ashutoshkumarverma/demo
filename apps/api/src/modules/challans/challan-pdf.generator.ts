import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLibDocument } from 'pdf-lib';

export interface ChallanPdfPayload {
  challanNumber: string;
  verificationCode: string;
  challanDateIso: string;
  documentType: string;
  purpose: string;
  status: string;
  purchaseReference?: string | null;
  shipmentReference?: string | null;
  dispatchingPartyName: string;
  fromLocation: string;
  receivingPartyName: string;
  toLocation: string;
  transportMode: string;
  courierName?: string | null;
  trackingReference?: string | null;
  handlerName: string;
  handlerPhone?: string | null;
  vehicleNumber?: string | null;
  authorisedSignatoryName?: string | null;
  authorisedSignatoryTitle?: string | null;
  signatureMode: string;
  remarks?: string | null;
  customFields: Array<{ label: string; value: string }>;
  template: {
    companyName: string;
    tagline: string | null;
    addressLine: string;
    taxNumber: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    footerText: string | null;
    complianceNotice: string | null;
    fieldConfig: {
      showPurchaseRef: boolean;
      showShipmentRef: boolean;
      showCourierTracking: boolean;
      showDeclaredValue: boolean;
      showTaxNotice: boolean;
      showImeiSerial: boolean;
      showColor: boolean;
    };
    logoBuffer?: Buffer | null;
    stampBuffer?: Buffer | null;
    signatureBuffer?: Buffer | null;
    letterheadBuffer?: Buffer | null;
    letterheadMimeType?: string | null;
  };
  devices: Array<{
    index: number;
    brandName: string;
    modelName: string;
    storageSpec: string;
    color: string | null;
    serialNumber: string | null;
    imei1: string;
    imei2: string | null;
    quantity: number;
    declaredValue?: string | null;
    notes?: string | null;
  }>;
  createdBy: {
    fullName: string;
    employeeCode: string;
  };
}

function formatDateReadable(iso: string): string {
  return iso.replace('T', ' ').slice(0, 19) + ' UTC';
}

function formatDocTypeHeading(documentType: string): string {
  switch (documentType) {
    case 'INTER_STATE_INWARD_COURIER':
      return 'DELIVERY CHALLAN — INTER-STATE CONSIGNMENT';
    case 'INTRA_STATE_PICKUP':
      return 'DELIVERY CHALLAN — LOCAL PICKUP';
    case 'BRANCH_TRANSFER':
      return 'DELIVERY CHALLAN — BRANCH STOCK TRANSFER';
    case 'JOB_WORK_REPAIR':
      return 'DELIVERY CHALLAN — REPAIR / JOB WORK TRANSIT';
    case 'RETURN_DISPATCH':
      return 'DELIVERY CHALLAN — RETURN CONSIGNMENT';
    default:
      return `DELIVERY CHALLAN — ${documentType.replace(/_/g, ' ')}`;
  }
}

async function overlayOnPdfLetterhead(contentPdf: Buffer, letterheadPdf: Buffer): Promise<Buffer> {
  const [contentDoc, letterheadDoc] = await Promise.all([
    PdfLibDocument.load(contentPdf),
    PdfLibDocument.load(letterheadPdf),
  ]);

  if (letterheadDoc.getPageCount() === 0) {
    return contentPdf;
  }

  const outDoc = await PdfLibDocument.create();
  const contentPages = contentDoc.getPages();

  for (let i = 0; i < contentPages.length; i += 1) {
    const [copiedBg] = await outDoc.copyPages(letterheadDoc, [0]);
    outDoc.addPage(copiedBg);
    const targetPage = outDoc.getPage(i);
    const { width, height } = targetPage.getSize();
    const embeddedOverlay = await outDoc.embedPage(contentPages[i]);
    targetPage.drawPage(embeddedOverlay, { x: 0, y: 0, width, height });
  }

  const bytes = await outDoc.save();
  return Buffer.from(bytes);
}

export async function buildDeliveryChallanPdfBuffer(data: ChallanPdfPayload): Promise<Buffer> {
  const hasImageLetterhead = Boolean(
    data.template.letterheadBuffer &&
      (data.template.letterheadMimeType === 'image/png' || data.template.letterheadMimeType === 'image/jpeg'),
  );
  const hasPdfLetterhead = Boolean(
    data.template.letterheadBuffer && data.template.letterheadMimeType === 'application/pdf',
  );

  const contentPdf = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      info: {
        Title: `Delivery Challan ${data.challanNumber}`,
        Author: data.template.companyName,
        Subject: `Delivery Challan (${data.documentType})`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 72;
    const leftX = 36;
    const rightX = leftX + pageWidth;

    const applyPageBackgroundIfImage = () => {
      if (hasImageLetterhead && data.template.letterheadBuffer) {
        try {
          doc.image(data.template.letterheadBuffer, 0, 0, {
            width: doc.page.width,
            height: doc.page.height,
          });
        } catch {
          // fallback cleanly if letterhead image fails to decode
        }
      }
    };

    applyPageBackgroundIfImage();
    doc.on('pageAdded', applyPageBackgroundIfImage);

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > doc.page.height - 64) {
        doc.addPage();
      }
    };

    // Reserve top space if a preloaded PDF/image letterhead banner is applied, while still printing clean letterhead info
    const headerTop = hasPdfLetterhead || hasImageLetterhead ? 52 : doc.y;
    let logoOffset = 0;
    if (data.template.logoBuffer) {
      try {
        doc.image(data.template.logoBuffer, leftX, headerTop, { fit: [48, 48] });
        logoOffset = 58;
      } catch {
        logoOffset = 0;
      }
    }
    if (logoOffset === 0 && !hasPdfLetterhead && !hasImageLetterhead) {
      doc.roundedRect(leftX, headerTop, 42, 42, 6).fill('#0f172a');
      doc
        .fillColor('#fbbf24')
        .font('Helvetica-Bold')
        .fontSize(12)
        .text('MQT', leftX, headerTop + 14, { width: 42, align: 'center' });
      logoOffset = 52;
    }

    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(data.template.companyName, leftX + logoOffset, headerTop, { width: 265 });
    if (data.template.tagline) {
      doc
        .fillColor('#475569')
        .font('Helvetica')
        .fontSize(8)
        .text(data.template.tagline, leftX + logoOffset, doc.y + 1, { width: 265 });
    }
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(data.template.addressLine, leftX + logoOffset, doc.y + 2, { width: 265 });
    const contactLine = [
      data.template.contactPhone ? `Tel: ${data.template.contactPhone}` : null,
      data.template.contactEmail || null,
      data.template.taxNumber ? `GSTIN/Tax ID: ${data.template.taxNumber}` : null,
    ]
      .filter(Boolean)
      .join('  |  ');
    if (contactLine) {
      doc.text(contactLine, leftX + logoOffset, doc.y + 1, { width: 265 });
    }

    // Challan Identity Box
    const metaBoxX = leftX + 325;
    const metaBoxW = pageWidth - 325;
    doc.roundedRect(metaBoxX, headerTop, metaBoxW, 74, 4).fill('#f8fafc').stroke('#94a3b8');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(formatDocTypeHeading(data.documentType), metaBoxX + 8, headerTop + 6, { width: metaBoxW - 16 });
    doc
      .font('Courier-Bold')
      .fontSize(8.5)
      .fillColor('#1e293b')
      .text(`Challan #: ${data.challanNumber}`, metaBoxX + 8, headerTop + 26, { width: metaBoxW - 16 })
      .font('Courier')
      .fontSize(7.5)
      .text(`Date:      ${formatDateReadable(data.challanDateIso)}`, metaBoxX + 8, headerTop + 37, { width: metaBoxW - 16 })
      .text(`Status:    ${data.status}  (${data.purpose})`, metaBoxX + 8, headerTop + 47, { width: metaBoxW - 16 })
      .fillColor('#047857')
      .font('Courier-Bold')
      .text(`Verify:    ${data.verificationCode}`, metaBoxX + 8, headerTop + 58, { width: metaBoxW - 16 });

    doc.y = Math.max(doc.y, headerTop + 82);
    doc.moveTo(leftX, doc.y).lineTo(rightX, doc.y).lineWidth(1).stroke('#cbd5e1');
    doc.y += 10;

    // Statutory Non-Tax-Invoice Banner
    if (data.template.fieldConfig.showTaxNotice) {
      doc.roundedRect(leftX, doc.y, pageWidth, 24, 4).fill('#fffbeb').stroke('#f59e0b');
      doc
        .fillColor('#92400e')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(
          'CONSIGNMENT / STOCK MOVEMENT DOCUMENT ONLY — NOT A GST TAX INVOICE. Accompanies used mobile consignment transit.',
          leftX + 8,
          doc.y + 7,
          { width: pageWidth - 16, align: 'center' },
        );
      doc.y += 32;
    }

    // Dispatching Party & Receiving Party Two-Column Cards
    const partyTop = doc.y;
    const halfW = (pageWidth - 10) / 2;

    doc.roundedRect(leftX, partyTop, halfW, 74, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('DISPATCHING PARTY (CONSIGNOR / ORIGIN)', leftX + 8, partyTop + 6);
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(data.dispatchingPartyName || 'Consignor', leftX + 8, partyTop + 18, { width: halfW - 16 });
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(`Dispatch Address:\n${data.fromLocation}`, leftX + 8, partyTop + 32, { width: halfW - 16 });

    const rightBoxX = leftX + halfW + 10;
    doc.roundedRect(rightBoxX, partyTop, halfW, 74, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('RECEIVING PARTY (CONSIGNEE / DESTINATION)', rightBoxX + 8, partyTop + 6);
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(data.receivingPartyName, rightBoxX + 8, partyTop + 18, { width: halfW - 16 });
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(`Destination Address:\n${data.toLocation}`, rightBoxX + 8, partyTop + 32, { width: halfW - 16 });

    doc.y = partyTop + 82;

    // Transport, References & Configurable Custom Fields Box
    const metaRows: string[] = [];
    if (data.template.fieldConfig.showPurchaseRef) {
      metaRows.push(`Purchase Reference: ${data.purchaseReference || 'Standalone / Multi-Lot'}`);
    }
    if (data.template.fieldConfig.showShipmentRef) {
      metaRows.push(`Shipment Reference: ${data.shipmentReference || '—'}`);
    }
    metaRows.push(`Transport Mode: ${data.transportMode}`);
    if (data.template.fieldConfig.showCourierTracking) {
      metaRows.push(`Courier / Carrier: ${data.courierName || '—'}`);
      metaRows.push(`Tracking / AWB Ref: ${data.trackingReference || '—'}`);
    }
    metaRows.push(
      `Handler / Carrier Contact: ${data.handlerName}${data.handlerPhone ? ` (${data.handlerPhone})` : ''}${data.vehicleNumber ? ` · Vehicle: ${data.vehicleNumber}` : ''}`,
    );
    for (const cf of data.customFields) {
      if (cf.value.trim()) {
        metaRows.push(`${cf.label}: ${cf.value}`);
      }
    }

    const transportBoxH = 22 + Math.ceil(metaRows.length / 2) * 14 + (data.remarks ? 14 : 0);
    ensureSpace(transportBoxH + 10);
    const tBoxTop = doc.y;
    doc.roundedRect(leftX, tBoxTop, pageWidth, transportBoxH, 4).fill('#f8fafc').stroke('#cbd5e1');
    doc
      .fillColor('#475569')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('LOGISTICS, COURIER & CONSIGNMENT REFERENCES', leftX + 8, tBoxTop + 6);

    const colW = (pageWidth - 24) / 2;
    metaRows.forEach((line, idx) => {
      const colIdx = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      doc
        .fillColor('#0f172a')
        .font('Helvetica')
        .fontSize(8)
        .text(line, leftX + 8 + colIdx * (colW + 8), tBoxTop + 19 + rowIdx * 14, { width: colW });
    });
    if (data.remarks) {
      doc
        .fillColor('#334155')
        .font('Helvetica-Oblique')
        .fontSize(7.5)
        .text(`Remarks: ${data.remarks}`, leftX + 8, tBoxTop + transportBoxH - 14, { width: pageWidth - 16 });
    }

    doc.y = tBoxTop + transportBoxH + 10;

    // Devices Table
    const totalUnits = data.devices.reduce((sum, d) => sum + d.quantity, 0);
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(`CONSIGNMENT DEVICE MANIFEST (${data.devices.length} Line Items · ${totalUnits} Total Units)`, leftX, doc.y);
    doc.y += 6;

    const showVal = data.template.fieldConfig.showDeclaredValue;
    const cols = showVal
      ? [
          { label: '#', x: leftX + 4, w: 18, align: 'left' as const },
          { label: 'Brand / Model / Specs', x: leftX + 24, w: 140, align: 'left' as const },
          { label: 'Colour', x: leftX + 166, w: 60, align: 'left' as const },
          { label: 'IMEI / Serial No.', x: leftX + 228, w: 170, align: 'left' as const },
          { label: 'Qty', x: leftX + 402, w: 32, align: 'center' as const },
          { label: 'Decl. Value', x: leftX + 436, w: 83, align: 'right' as const },
        ]
      : [
          { label: '#', x: leftX + 4, w: 20, align: 'left' as const },
          { label: 'Brand / Model / Specs', x: leftX + 26, w: 165, align: 'left' as const },
          { label: 'Colour', x: leftX + 195, w: 72, align: 'left' as const },
          { label: 'IMEI 1 / IMEI 2 / Serial No.', x: leftX + 270, w: 205, align: 'left' as const },
          { label: 'Qty', x: leftX + 480, w: 39, align: 'center' as const },
        ];

    const drawHeader = () => {
      const thY = doc.y;
      doc.rect(leftX, thY, pageWidth, 18).fill('#0f172a');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
      for (const c of cols) {
        doc.text(c.label, c.x, thY + 5, { width: c.w, align: c.align });
      }
      doc.y = thY + 20;
    };

    drawHeader();

    for (const dev of data.devices) {
      ensureSpace(34);
      if (doc.y < 60) drawHeader();
      const rowY = doc.y;
      if (dev.index % 2 === 0) {
        doc.rect(leftX, rowY - 1, pageWidth, 28).fill('#f8fafc');
      }

      const modelText = `${dev.brandName} ${dev.modelName} (${dev.storageSpec})`;
      const colorText = data.template.fieldConfig.showColor ? dev.color || '—' : 'N/A';
      const idParts: string[] = [];
      if (data.template.fieldConfig.showImeiSerial) {
        idParts.push(`IMEI1: ${dev.imei1}`);
        if (dev.imei2) idParts.push(`IMEI2: ${dev.imei2}`);
        if (dev.serialNumber) idParts.push(`SN: ${dev.serialNumber}`);
      } else {
        idParts.push('On sealed manifest');
      }

      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8).text(String(dev.index), cols[0].x, rowY + 3, { width: cols[0].w });
      doc.font('Helvetica-Bold').fontSize(8).text(modelText, cols[1].x, rowY + 3, { width: cols[1].w });
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(colorText, cols[2].x, rowY + 3, { width: cols[2].w });
      doc.font('Courier').fontSize(7.2).fillColor('#0f172a').text(idParts.join(' | '), cols[3].x, rowY + 3, { width: cols[3].w });
      doc
        .font('Courier-Bold')
        .fontSize(8.5)
        .text(String(dev.quantity), cols[4].x, rowY + 3, { width: cols[4].w, align: 'center' });

      if (showVal && cols[5]) {
        doc
          .font('Courier-Bold')
          .fontSize(8)
          .text(dev.declaredValue ? `INR ${dev.declaredValue}` : '—', cols[5].x, rowY + 3, {
            width: cols[5].w,
            align: 'right',
          });
      }

      doc.y = rowY + 28;
      doc.moveTo(leftX, doc.y).lineTo(rightX, doc.y).lineWidth(0.5).stroke('#e2e8f0');
      doc.y += 2;
    }

    doc.y += 8;

    // Signatures Section
    ensureSpace(105);
    const sigY = doc.y;

    doc.roundedRect(leftX, sigY, halfW, 84, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('DISPATCH / RECEIVING ACKNOWLEDGEMENT', leftX + 8, sigY + 6);
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `Prepared By: ${data.createdBy.fullName} (${data.createdBy.employeeCode})\nReceiver Signature & Date upon delivery at ${data.receivingPartyName}:`,
        leftX + 8,
        sigY + 20,
        { width: halfW - 16 },
      );
    doc.moveTo(leftX + 12, sigY + 70).lineTo(leftX + halfW - 12, sigY + 70).lineWidth(0.5).stroke('#94a3b8');

    doc.roundedRect(rightBoxX, sigY, halfW, 84, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(`FOR ${data.template.companyName.toUpperCase()} — AUTHORISED SIGNATORY`, rightBoxX + 8, sigY + 6);

    if (data.template.signatureBuffer) {
      try {
        doc.image(data.template.signatureBuffer, rightBoxX + 12, sigY + 18, { fit: [130, 34] });
      } catch {
        // ignore unparseable image
      }
    }
    if (data.template.stampBuffer) {
      try {
        doc.image(data.template.stampBuffer, rightBoxX + halfW - 58, sigY + 15, { fit: [46, 42] });
      } catch {
        // ignore stamp decode error
      }
    }

    const signatoryLabel = data.authorisedSignatoryName || data.createdBy.fullName;
    const titleLabel = data.authorisedSignatoryTitle ? ` · ${data.authorisedSignatoryTitle}` : '';
    const sigLegalNote =
      data.signatureMode === 'APPROVED_DSC_PROVIDER'
        ? 'Approved DSC / eSign Reference Active'
        : 'Visual Authorised Signatory Specimen (Static Image — Not a Certified DSC)';

    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(`${signatoryLabel}${titleLabel}`, rightBoxX + 8, sigY + 56, { width: halfW - 16 })
      .fillColor('#64748b')
      .font('Helvetica-Oblique')
      .fontSize(6.5)
      .text(sigLegalNote, rightBoxX + 8, sigY + 68, { width: halfW - 16 });

    doc.y = sigY + 94;

    // Footer & Statutory CA / Tax Disclaimer
    ensureSpace(45);
    doc.moveTo(leftX, doc.y).lineTo(rightX, doc.y).lineWidth(0.5).stroke('#cbd5e1');
    doc.y += 5;
    if (data.template.footerText) {
      doc.fillColor('#334155').font('Helvetica').fontSize(7.2).text(data.template.footerText, leftX, doc.y, {
        width: pageWidth,
        align: 'center',
      });
      doc.y += 2;
    }
    if (data.template.complianceNotice) {
      doc.fillColor('#78350f').font('Helvetica-Oblique').fontSize(6.8).text(data.template.complianceNotice, leftX, doc.y, {
        width: pageWidth,
        align: 'center',
      });
      doc.y += 3;
    }
    doc
      .fillColor('#0f172a')
      .font('Courier')
      .fontSize(7.2)
      .text(
        `Challan: ${data.challanNumber}  |  Verify Ref: ${data.verificationCode}  |  ${data.template.companyName}`,
        leftX,
        doc.y,
        { width: pageWidth, align: 'center' },
      );

    doc.end();
  });

  if (hasPdfLetterhead && data.template.letterheadBuffer) {
    try {
      return await overlayOnPdfLetterhead(contentPdf, data.template.letterheadBuffer);
    } catch {
      return contentPdf;
    }
  }

  return contentPdf;
}
