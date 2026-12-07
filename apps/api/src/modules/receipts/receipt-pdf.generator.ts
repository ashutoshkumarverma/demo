import PDFDocument from 'pdfkit';

export interface ReceiptPdfPayload {
  receiptNumber: string;
  verificationCode: string;
  version: number;
  issueType: 'ORIGINAL' | 'CORRECTION_REISSUE';
  reissueOfReceiptNumber?: string | null;
  reissueOfTransactionNumber?: string | null;
  generatedAtIso: string;
  template: {
    companyName: string;
    tagline: string | null;
    addressLine: string;
    taxNumber: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    footerText: string | null;
    logoBuffer?: Buffer | null;
    stampBuffer?: Buffer | null;
  };
  purchase: {
    transactionNumber: string;
    purchasedAtIso: string;
    branchName: string;
    currencyCode: string;
    subtotalAmount: string;
    adjustmentAmount: string;
    adjustmentReason: string | null;
    totalAmount: string;
    paymentMethod: string;
    paymentReference: string | null;
    declarationConfirmed: boolean;
    remarks: string | null;
  };
  seller: {
    sellerCode: string;
    fullName: string;
    businessName: string | null;
    sellerType: string;
    phone: string;
    addressSummary: string;
    kycStatus: string;
    kycReference: string | null;
    kycMaskedId: string | null;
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
    conditionGrade: string;
    agreedUnitPrice: string;
  }>;
  terms: {
    versionCode: string;
    title: string;
    acceptedByName: string;
    acceptanceMode: string;
    acceptedAtIso: string;
    snapshotHash: string;
    employeeConfirmedName: string | null;
    employeeConfirmedCode: string | null;
    employeeConfirmedAtIso: string | null;
  } | null;
  authorisedRepresentative: {
    buyerName: string;
    buyerCode: string;
    approverName: string | null;
    approverCode: string | null;
  };
  sellerSignatureBuffer?: Buffer | null;
  sellerSignatureName?: string | null;
  sellerSignedAtIso?: string | null;
  employeeSignatureBuffer?: Buffer | null;
  employeeSignatureName?: string | null;
}

function formatDateReadable(iso: string): string {
  return iso.replace('T', ' ').slice(0, 19) + ' UTC';
}

export async function buildPurchaseReceiptPdfBuffer(data: ReceiptPdfPayload): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      info: {
        Title: `Purchase Receipt ${data.receiptNumber}`,
        Author: data.template.companyName,
        Subject: `Used Mobile Purchase Receipt for ${data.purchase.transactionNumber}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 72; // 595 - 72 = 523
    const leftX = 36;
    const rightX = leftX + pageWidth;

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > doc.page.height - 60) {
        doc.addPage();
      }
    };

    // 1. Letterhead Banner
    const headerTop = doc.y;
    let logoOffset = 0;
    if (data.template.logoBuffer) {
      try {
        doc.image(data.template.logoBuffer, leftX, headerTop, { fit: [52, 52] });
        logoOffset = 62;
      } catch {
        logoOffset = 0;
      }
    }
    if (logoOffset === 0) {
      doc.roundedRect(leftX, headerTop, 44, 44, 6).fill('#0f172a');
      doc
        .fillColor('#fbbf24')
        .font('Helvetica-Bold')
        .fontSize(13)
        .text('MQT', leftX, headerTop + 15, { width: 44, align: 'center' });
      logoOffset = 54;
    }

    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text(data.template.companyName, leftX + logoOffset, headerTop, { width: 270 });
    if (data.template.tagline) {
      doc
        .fillColor('#475569')
        .font('Helvetica')
        .fontSize(8.5)
        .text(data.template.tagline, leftX + logoOffset, doc.y + 1, { width: 270 });
    }
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(data.template.addressLine, leftX + logoOffset, doc.y + 2, { width: 270 });
    const contactParts = [
      data.template.contactPhone ? `Tel: ${data.template.contactPhone}` : null,
      data.template.contactEmail ? data.template.contactEmail : null,
      data.template.taxNumber ? `Tax ID: ${data.template.taxNumber}` : null,
    ].filter(Boolean);
    if (contactParts.length > 0) {
      doc.text(contactParts.join('  |  '), leftX + logoOffset, doc.y + 1, { width: 270 });
    }

    // Right Receipt Metadata Box
    const metaBoxX = leftX + 338;
    const metaBoxW = pageWidth - 338;
    doc.roundedRect(metaBoxX, headerTop, metaBoxW, 66, 4).fill('#f8fafc').stroke('#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(
        data.issueType === 'CORRECTION_REISSUE' ? 'CORRECTED PURCHASE RECEIPT' : 'OFFICIAL PURCHASE RECEIPT',
        metaBoxX + 8,
        headerTop + 7,
        { width: metaBoxW - 16 },
      );
    doc
      .font('Courier-Bold')
      .fontSize(8.5)
      .fillColor('#1e293b')
      .text(`Receipt #: ${data.receiptNumber} (v${data.version})`, metaBoxX + 8, headerTop + 21, { width: metaBoxW - 16 })
      .font('Courier')
      .fontSize(8)
      .text(`Tx #:      ${data.purchase.transactionNumber}`, metaBoxX + 8, headerTop + 32, { width: metaBoxW - 16 })
      .text(`Date:      ${formatDateReadable(data.purchase.purchasedAtIso)}`, metaBoxX + 8, headerTop + 42, {
        width: metaBoxW - 16,
      })
      .fillColor('#047857')
      .font('Courier-Bold')
      .text(`Verify Ref: ${data.verificationCode}`, metaBoxX + 8, headerTop + 53, { width: metaBoxW - 16 });

    doc.y = Math.max(doc.y, headerTop + 74);

    if (data.issueType === 'CORRECTION_REISSUE') {
      doc.roundedRect(leftX, doc.y, pageWidth, 24, 4).fill('#fffbeb').stroke('#f59e0b');
      doc
        .fillColor('#92400e')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(
          `CONTROLLED REISSUE: Supersedes voided receipt ${data.reissueOfReceiptNumber ?? 'prior record'} (Original Tx: ${data.reissueOfTransactionNumber ?? 'voided'}).`,
          leftX + 8,
          doc.y + 7,
          { width: pageWidth - 16 },
        );
      doc.y += 30;
    }

    doc.moveTo(leftX, doc.y).lineTo(rightX, doc.y).lineWidth(1).stroke('#e2e8f0');
    doc.y += 10;

    // 2. Two-column Seller & Transaction Details
    const boxTop = doc.y;
    const halfW = (pageWidth - 10) / 2;

    doc.roundedRect(leftX, boxTop, halfW, 88, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('SELLER DETAILS & KYC VERIFICATION', leftX + 8, boxTop + 7);
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(data.seller.fullName, leftX + 8, boxTop + 18, { width: halfW - 16 });
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `${data.seller.sellerCode} · ${data.seller.sellerType}${data.seller.businessName ? ` · ${data.seller.businessName}` : ''}`,
        leftX + 8,
        boxTop + 31,
        { width: halfW - 16 },
      )
      .text(`Phone: ${data.seller.phone}`, leftX + 8, boxTop + 42, { width: halfW - 16 })
      .text(`Address: ${data.seller.addressSummary}`, leftX + 8, boxTop + 53, { width: halfW - 16 })
      .text(
        `KYC: ${data.seller.kycStatus}${data.seller.kycReference ? ` (${data.seller.kycReference})` : ''}${data.seller.kycMaskedId ? ` · ID ${data.seller.kycMaskedId}` : ''}`,
        leftX + 8,
        boxTop + 69,
        { width: halfW - 16 },
      );

    const rightBoxX = leftX + halfW + 10;
    doc.roundedRect(rightBoxX, boxTop, halfW, 88, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('BRANCH & AUTHORISED REPRESENTATIVE', rightBoxX + 8, boxTop + 7);
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(`Branch: ${data.purchase.branchName}`, rightBoxX + 8, boxTop + 18, { width: halfW - 16 });
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Buyer: ${data.authorisedRepresentative.buyerName} (${data.authorisedRepresentative.buyerCode})`,
        rightBoxX + 8,
        boxTop + 32,
        { width: halfW - 16 },
      )
      .text(
        data.authorisedRepresentative.approverName
          ? `Approved By: ${data.authorisedRepresentative.approverName} (${data.authorisedRepresentative.approverCode})`
          : 'Approved By: Within Buyer Limit / Authorised',
        rightBoxX + 8,
        boxTop + 44,
        { width: halfW - 16 },
      )
      .text(
        `Payment Method: ${data.purchase.paymentMethod}${data.purchase.paymentReference ? ` (Ref: ${data.purchase.paymentReference})` : ''}`,
        rightBoxX + 8,
        boxTop + 56,
        { width: halfW - 16 },
      )
      .text(`Generated At: ${formatDateReadable(data.generatedAtIso)}`, rightBoxX + 8, boxTop + 69, {
        width: halfW - 16,
      });

    doc.y = boxTop + 98;

    // 3. Devices Table
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text('PURCHASED MOBILE DEVICES', leftX, doc.y);
    doc.y += 6;

    const cols = [
      { label: '#', x: leftX + 4, w: 18, align: 'left' as const },
      { label: 'Brand / Model / Specs', x: leftX + 24, w: 145, align: 'left' as const },
      { label: 'Color / Serial No.', x: leftX + 172, w: 92, align: 'left' as const },
      { label: 'IMEI 1 & IMEI 2', x: leftX + 266, w: 120, align: 'left' as const },
      { label: 'Condition', x: leftX + 388, w: 68, align: 'left' as const },
      { label: 'Amount', x: leftX + 456, w: 63, align: 'right' as const },
    ];

    const drawTableHeader = () => {
      const thY = doc.y;
      doc.rect(leftX, thY, pageWidth, 18).fill('#0f172a');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
      for (const c of cols) {
        doc.text(c.label, c.x, thY + 5, { width: c.w, align: c.align });
      }
      doc.y = thY + 20;
    };

    drawTableHeader();

    for (const dev of data.devices) {
      ensureSpace(34);
      if (doc.y < 50) drawTableHeader();
      const rowY = doc.y;
      const imeiLines = dev.imei2 ? `1: ${dev.imei1}\n2: ${dev.imei2}` : `1: ${dev.imei1}`;
      const modelLine = `${dev.brandName} ${dev.modelName} (${dev.storageSpec})`;
      const colorSerial = `${dev.color || '—'}\nSN: ${dev.serialNumber || '—'}`;
      const condShort = dev.conditionGrade.replace('GRADE_', '').replace('_', ' ');

      if (dev.index % 2 === 0) {
        doc.rect(leftX, rowY - 1, pageWidth, 26).fill('#f8fafc');
      }

      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8).text(String(dev.index), cols[0].x, rowY + 2, { width: cols[0].w });
      doc.font('Helvetica-Bold').fontSize(8).text(modelLine, cols[1].x, rowY + 2, { width: cols[1].w });
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(colorSerial, cols[2].x, rowY + 2, { width: cols[2].w });
      doc.font('Courier').fontSize(7.5).fillColor('#0f172a').text(imeiLines, cols[3].x, rowY + 2, { width: cols[3].w });
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(condShort, cols[4].x, rowY + 2, { width: cols[4].w });
      doc
        .font('Courier-Bold')
        .fontSize(8)
        .fillColor('#0f172a')
        .text(`${data.purchase.currencyCode} ${dev.agreedUnitPrice}`, cols[5].x, rowY + 2, {
          width: cols[5].w,
          align: 'right',
        });

      doc.y = rowY + 26;
      doc.moveTo(leftX, doc.y).lineTo(rightX, doc.y).lineWidth(0.5).stroke('#e2e8f0');
      doc.y += 2;
    }

    // 4. Financial Totals Box
    ensureSpace(64);
    doc.y += 4;
    const totalsW = 225;
    const totalsX = rightX - totalsW;
    const totalsY = doc.y;
    doc.roundedRect(totalsX, totalsY, totalsW, 56, 4).fill('#f8fafc').stroke('#cbd5e1');
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(`Devices Subtotal (${data.devices.length}):`, totalsX + 10, totalsY + 8, { width: 115 })
      .font('Courier')
      .text(`${data.purchase.currencyCode} ${data.purchase.subtotalAmount}`, totalsX + 125, totalsY + 8, {
        width: 90,
        align: 'right',
      })
      .font('Helvetica')
      .text(
        `Adjustment${data.purchase.adjustmentReason ? ` (${data.purchase.adjustmentReason.slice(0, 18)})` : ''}:`,
        totalsX + 10,
        totalsY + 21,
        { width: 120 },
      )
      .font('Courier')
      .text(`${data.purchase.currencyCode} ${data.purchase.adjustmentAmount}`, totalsX + 125, totalsY + 21, {
        width: 90,
        align: 'right',
      });
    doc.moveTo(totalsX + 8, totalsY + 34).lineTo(totalsX + totalsW - 8, totalsY + 34).stroke('#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('TOTAL PAID / PAYABLE:', totalsX + 10, totalsY + 39, { width: 115 })
      .font('Courier-Bold')
      .text(`${data.purchase.currencyCode} ${data.purchase.totalAmount}`, totalsX + 125, totalsY + 39, {
        width: 90,
        align: 'right',
      });

    doc.y = totalsY + 66;

    // 5. Seller Declaration & Digital Terms Acceptance
    ensureSpace(100);
    const declY = doc.y;
    doc.roundedRect(leftX, declY, pageWidth, 74, 4).stroke('#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('SELLER OWNERSHIP DECLARATION & DIGITAL TERMS ACCEPTANCE', leftX + 8, declY + 7);
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `Declaration (${data.purchase.declarationConfirmed ? 'CONFIRMED' : 'PENDING'}): Seller declares lawful ownership of all listed device(s), confirms zero theft/lien/EMI lock encumbrances, and verifies all iCloud/Google FRP and screen locks are removed.`,
        leftX + 8,
        declY + 20,
        { width: pageWidth - 16 },
      );

    if (data.terms) {
      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(
          `Terms Reference: ${data.terms.versionCode} — ${data.terms.title}`,
          leftX + 8,
          declY + 42,
          { width: pageWidth - 16 },
        )
        .font('Helvetica')
        .fillColor('#334155')
        .text(
          `Seller Acceptance: ${data.terms.acceptedByName} (${data.terms.acceptanceMode}) on ${formatDateReadable(data.terms.acceptedAtIso)}`,
          leftX + 8,
          declY + 52,
          { width: pageWidth - 16 },
        )
        .font('Courier')
        .fontSize(7)
        .text(
          `Snapshot Hash: ${data.terms.snapshotHash.slice(0, 32)}...  |  Witnessed By: ${data.terms.employeeConfirmedName ?? data.authorisedRepresentative.buyerName} (${data.terms.employeeConfirmedCode ?? data.authorisedRepresentative.buyerCode})`,
          leftX + 8,
          declY + 62,
          { width: pageWidth - 16 },
        );
    }

    doc.y = declY + 84;

    // 6. Signature Section
    ensureSpace(95);
    const sigY = doc.y;
    doc.roundedRect(leftX, sigY, halfW, 76, 4).stroke('#cbd5e1');
    doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text('SELLER SIGNATURE', leftX + 8, sigY + 6);
    if (data.sellerSignatureBuffer) {
      try {
        doc.image(data.sellerSignatureBuffer, leftX + 14, sigY + 18, { fit: [140, 34] });
      } catch {
        doc.fillColor('#475569').font('Helvetica-Oblique').fontSize(8).text('[Digital Signature On File]', leftX + 14, sigY + 28);
      }
    } else {
      doc
        .fillColor('#64748b')
        .font('Helvetica-Oblique')
        .fontSize(7.5)
        .text('Personal seller attestation recorded electronically', leftX + 10, sigY + 30);
    }
    doc
      .fillColor('#0f172a')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `${data.sellerSignatureName || data.seller.fullName}${data.sellerSignedAtIso ? ` · ${formatDateReadable(data.sellerSignedAtIso)}` : ''}`,
        leftX + 8,
        sigY + 59,
        { width: halfW - 16 },
      );

    doc.roundedRect(rightBoxX, sigY, halfW, 76, 4).stroke('#cbd5e1');
    doc
      .fillColor('#64748b')
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text('AUTHORISED REPRESENTATIVE CONFIRMATION', rightBoxX + 8, sigY + 6);
    if (data.employeeSignatureBuffer) {
      try {
        doc.image(data.employeeSignatureBuffer, rightBoxX + 14, sigY + 18, { fit: [130, 34] });
      } catch {
        // ignore bad embedded signature
      }
    }
    if (data.template.stampBuffer) {
      try {
        doc.image(data.template.stampBuffer, rightBoxX + halfW - 60, sigY + 14, { fit: [48, 42] });
      } catch {
        // ignore stamp decode error
      }
    }
    doc
      .fillColor('#0f172a')
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `${data.employeeSignatureName || data.authorisedRepresentative.buyerName} (${data.authorisedRepresentative.buyerCode})`,
        rightBoxX + 8,
        sigY + 59,
        { width: halfW - 16 },
      );

    doc.y = sigY + 86;

    // 7. Footer & Verification Checksum
    doc.moveTo(leftX, doc.y).lineTo(rightX, doc.y).lineWidth(0.5).stroke('#cbd5e1');
    doc.y += 6;
    if (data.template.footerText) {
      doc.fillColor('#475569').font('Helvetica').fontSize(7.5).text(data.template.footerText, leftX, doc.y, {
        width: pageWidth,
        align: 'center',
      });
      doc.y += 3;
    }
    doc
      .fillColor('#0f172a')
      .font('Courier')
      .fontSize(7.5)
      .text(
        `Verification Code: ${data.verificationCode}  |  Purchase Ref: ${data.purchase.transactionNumber}  |  MAS Q TRADING Digital Vault`,
        leftX,
        doc.y,
        { width: pageWidth, align: 'center' },
      );

    doc.end();
  });
}
