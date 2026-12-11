// Pure-JS PDF 1.4 generator using standard Type1 Helvetica fonts (zero fs / native deps for Cloudflare Workers)

function sanitizePdfText(input) {
  return String(input ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/[→]/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class SimplePdfBuilder {
  constructor() {
    this.pages = [];
    this.currentOps = [];
    this.pageWidth = 595; // A4 pt
    this.pageHeight = 842;
    this.marginX = 50;
    this.y = this.pageHeight - 55;
  }

  newPage() {
    if (this.currentOps.length > 0) {
      this.pages.push(this.currentOps.join('\n'));
    }
    this.currentOps = [];
    this.y = this.pageHeight - 55;
  }

  ensureSpace(neededHeight) {
    if (this.y - neededHeight < 55) {
      this.newPage();
    }
  }

  addText(text, { size = 10, bold = false, color = [0.2, 0.22, 0.25], gapAfter = 4 } = {}) {
    const maxChars = Math.max(30, Math.floor((this.pageWidth - this.marginX * 2) / (size * 0.52)));
    const lines = wrapText(text, maxChars);
    const lineHeight = size + 4;
    const fontRef = bold ? 'F2' : 'F1';
    const [r, g, b] = color;

    for (const line of lines) {
      this.ensureSpace(lineHeight);
      this.currentOps.push(
        `BT /${fontRef} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${this.marginX} ${this.y.toFixed(2)} Tm (${sanitizePdfText(line)}) Tj ET`
      );
      this.y -= lineHeight;
    }
    this.y -= gapAfter;
  }

  addDivider() {
    this.ensureSpace(16);
    this.y -= 4;
    this.currentOps.push(
      `0.82 0.84 0.86 RG 0.75 w ${this.marginX} ${this.y.toFixed(2)} m ${this.pageWidth - this.marginX} ${this.y.toFixed(2)} l S`
    );
    this.y -= 12;
  }

  moveDown(px = 10) {
    this.y -= px;
  }

  build() {
    if (this.currentOps.length > 0 || this.pages.length === 0) {
      this.pages.push(this.currentOps.join('\n'));
    }

    const objects = [];
    const addObject = (body) => {
      objects.push(body);
      return objects.length;
    };

    // 1: Catalog, 2: Pages (placeholders updated after page creation)
    const catalogId = addObject('');
    const pagesId = addObject('');
    const fontRegularId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const fontBoldId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

    const pageIds = [];
    for (const content of this.pages) {
      const contentBytes = new TextEncoder().encode(content);
      const streamId = addObject(`<< /Length ${contentBytes.length} >>\nstream\n${content}\nendstream`);
      const pageId = addObject(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${streamId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

    const chunks = ['%PDF-1.4\n'];
    const offsets = [0];
    let byteOffset = chunks[0].length;

    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(byteOffset);
      const entry = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
      chunks.push(entry);
      byteOffset += new TextEncoder().encode(entry).length;
    }

    const xrefOffset = byteOffset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i += 1) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    chunks.push(xref);

    return new TextEncoder().encode(chunks.join(''));
  }
}

export function buildBookingInvoicePdf({ booking, settings, payment }) {
  const currency = settings?.currency || 'NPR';
  const pdf = new SimplePdfBuilder();

  pdf.addText(settings?.hotel_name || 'Grand Horizon Hotel', {
    size: 20,
    bold: true,
    color: [0.118, 0.227, 0.373],
    gapAfter: 2,
  });
  if (settings?.address) {
    pdf.addText(settings.address, { size: 10, color: [0.294, 0.333, 0.388], gapAfter: 1 });
  }
  if (settings?.phone || settings?.email) {
    pdf.addText(`${settings.phone || ''}  |  ${settings.email || ''}`, {
      size: 10,
      color: [0.294, 0.333, 0.388],
      gapAfter: 12,
    });
  }

  pdf.addText('OFFICIAL BOOKING INVOICE', { size: 15, bold: true, color: [0.067, 0.094, 0.153], gapAfter: 6 });
  pdf.addText(`Invoice Reference: ${booking.booking_reference || `#${booking.id}`}`, { size: 10, gapAfter: 2 });
  pdf.addText(`Issued Date: ${new Date().toISOString().split('T')[0]}`, { size: 10, gapAfter: 2 });
  pdf.addText(
    `Booking Status: ${booking.booking_status}   |   Payment Status: ${booking.payment_status || 'Pending'}`,
    { size: 10, gapAfter: 2 }
  );
  if (payment?.transaction_id) {
    pdf.addText(
      `Transaction ID: ${payment.transaction_id} (${String(payment.provider || '').toUpperCase()})`,
      { size: 10, gapAfter: 4 }
    );
  }

  pdf.addDivider();

  pdf.addText('Guest Information', { size: 12, bold: true, color: [0.067, 0.094, 0.153], gapAfter: 3 });
  pdf.addText(`Name: ${booking.guest_name}`, { size: 10, gapAfter: 2 });
  pdf.addText(`Email: ${booking.email}`, { size: 10, gapAfter: 2 });
  pdf.addText(`Phone: ${booking.phone}`, { size: 10, gapAfter: 8 });

  pdf.addText('Reservation Details', { size: 12, bold: true, color: [0.067, 0.094, 0.153], gapAfter: 3 });
  pdf.addText(`Room: ${booking.room_name} (${booking.category || 'Standard'})`, { size: 10, gapAfter: 2 });
  pdf.addText(`Check-In: ${booking.check_in_date} (from ${settings?.check_in_time || '14:00'})`, { size: 10, gapAfter: 2 });
  pdf.addText(`Check-Out: ${booking.check_out_date} (until ${settings?.check_out_time || '11:00'})`, { size: 10, gapAfter: 2 });
  pdf.addText(`Duration: ${booking.number_of_nights} night(s)   |   Guests: ${booking.number_of_guests}`, {
    size: 10,
    gapAfter: 6,
  });

  pdf.addDivider();

  const subtotal = Number(booking.subtotal || booking.price_per_night * booking.number_of_nights);
  const tax = Number(booking.tax_amount || 0);
  const couponDisc = Number(booking.discount_amount || 0);
  const loyaltyDisc = Number(booking.loyalty_discount || 0);

  pdf.addText('Charges Summary', { size: 12, bold: true, color: [0.067, 0.094, 0.153], gapAfter: 3 });
  pdf.addText(
    `Room Rate (${booking.number_of_nights} x ${currency} ${booking.price_per_night}): ${currency} ${subtotal.toFixed(2)}`,
    { size: 10, gapAfter: 2 }
  );
  pdf.addText(`Taxes & Fees: ${currency} ${tax.toFixed(2)}`, { size: 10, gapAfter: 2 });
  if (couponDisc > 0) {
    pdf.addText(`Coupon Discount (${booking.coupon_code || 'PROMO'}): -${currency} ${couponDisc.toFixed(2)}`, {
      size: 10,
      gapAfter: 2,
    });
  }
  if (loyaltyDisc > 0) {
    pdf.addText(
      `Loyalty Credits Redeemed (${booking.loyalty_points_used || 0} pts): -${currency} ${loyaltyDisc.toFixed(2)}`,
      { size: 10, gapAfter: 2 }
    );
  }

  pdf.moveDown(6);
  pdf.addText(`Total Paid / Payable: ${currency} ${Number(booking.total_price).toFixed(2)}`, {
    size: 13,
    bold: true,
    color: [0.118, 0.227, 0.373],
    gapAfter: 18,
  });

  pdf.addText(
    `Thank you for choosing ${settings?.hotel_name || 'Grand Horizon Hotel'}. Please present this invoice or your QR booking pass at the front desk upon arrival.`,
    { size: 9, color: [0.42, 0.447, 0.502], gapAfter: 4 }
  );

  return pdf.build();
}

export function buildOperationsReportPdf({ settings, bookings, totalRevenue }) {
  const currency = settings?.currency || 'NPR';
  const pdf = new SimplePdfBuilder();

  pdf.addText(`${settings?.hotel_name || 'Grand Horizon Hotel'} - Operations Report`, {
    size: 18,
    bold: true,
    color: [0.118, 0.227, 0.373],
    gapAfter: 4,
  });
  pdf.addText(`Generated: ${new Date().toISOString()}`, { size: 10, color: [0.294, 0.333, 0.388], gapAfter: 2 });
  pdf.addText(`Total Verified Revenue: ${currency} ${Number(totalRevenue || 0).toFixed(2)}`, {
    size: 11,
    bold: true,
    color: [0.067, 0.094, 0.153],
    gapAfter: 10,
  });

  pdf.addDivider();
  pdf.addText('Recent Reservations', { size: 12, bold: true, color: [0.067, 0.094, 0.153], gapAfter: 6 });

  for (const b of bookings) {
    pdf.addText(
      `${b.booking_reference || `#${b.id}`} | ${b.guest_name} | ${b.room_name} | ${b.check_in_date} -> ${b.check_out_date} | ${currency} ${b.total_price} | ${b.booking_status}`,
      { size: 9, gapAfter: 2 }
    );
  }

  return pdf.build();
}
