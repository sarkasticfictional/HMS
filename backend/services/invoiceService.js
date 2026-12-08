import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import db from '../config/db.js';

export async function generateBookingQrDataUrl(booking) {
  const payload = JSON.stringify({
    ref: booking.booking_reference,
    id: booking.id,
    guest: booking.guest_name,
    room_id: booking.room_id,
    check_in: booking.check_in_date,
    check_out: booking.check_out_date,
    status: booking.booking_status,
  });
  return QRCode.toDataURL(payload, { width: 220, margin: 1 });
}

export function streamBookingInvoicePdf(res, bookingId) {
  const booking = db
    .prepare(`
      SELECT b.*, r.room_name, r.category, r.price_per_night
      FROM bookings b
      JOIN rooms r ON b.room_id = r.id
      WHERE b.id = ?
    `)
    .get(bookingId);

  if (!booking) {
    return res.status(404).json({ error: 'Booking not found' });
  }

  const settings = db.prepare('SELECT * FROM hotel_settings WHERE id = 1').get() || {};
  const payment = db
    .prepare("SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1")
    .get(bookingId);

  const currency = settings.currency || 'NPR';
  const doc = new PDFDocument({ margin: 50, size: 'A4' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="Invoice-${booking.booking_reference || booking.id}.pdf"`
  );

  doc.pipe(res);

  // Header
  doc.fontSize(20).fillColor('#1e3a5f').text(settings.hotel_name || 'Grand Horizon Hotel');
  doc.fontSize(10).fillColor('#4b5563');
  if (settings.address) doc.text(settings.address);
  if (settings.phone || settings.email) {
    doc.text(`${settings.phone || ''}  |  ${settings.email || ''}`);
  }

  doc.moveDown(1.5);
  doc.fontSize(16).fillColor('#111827').text('OFFICIAL BOOKING INVOICE');
  doc.fontSize(10).fillColor('#4b5563');
  doc.text(`Invoice Reference: ${booking.booking_reference || `#${booking.id}`}`);
  doc.text(`Issued Date: ${new Date().toISOString().split('T')[0]}`);
  doc.text(`Booking Status: ${booking.booking_status}   |   Payment Status: ${booking.payment_status || 'Pending'}`);
  if (payment?.transaction_id) {
    doc.text(`Transaction ID: ${payment.transaction_id} (${String(payment.provider || '').toUpperCase()})`);
  }

  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#d1d5db').stroke();
  doc.moveDown(1);

  // Guest & Stay Details
  doc.fontSize(12).fillColor('#111827').text('Guest Information');
  doc.fontSize(10).fillColor('#374151');
  doc.text(`Name: ${booking.guest_name}`);
  doc.text(`Email: ${booking.email}`);
  doc.text(`Phone: ${booking.phone}`);

  doc.moveDown(1);
  doc.fontSize(12).fillColor('#111827').text('Reservation Details');
  doc.fontSize(10).fillColor('#374151');
  doc.text(`Room: ${booking.room_name} (${booking.category || 'Standard'})`);
  doc.text(`Check-In: ${booking.check_in_date} (from ${settings.check_in_time || '14:00'})`);
  doc.text(`Check-Out: ${booking.check_out_date} (until ${settings.check_out_time || '11:00'})`);
  doc.text(`Duration: ${booking.number_of_nights} night(s)   |   Guests: ${booking.number_of_guests}`);

  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#d1d5db').stroke();
  doc.moveDown(1);

  // Financial Breakdown
  const subtotal = Number(booking.subtotal || booking.price_per_night * booking.number_of_nights);
  const tax = Number(booking.tax_amount || 0);
  const couponDisc = Number(booking.discount_amount || 0);
  const loyaltyDisc = Number(booking.loyalty_discount || 0);

  doc.fontSize(12).fillColor('#111827').text('Charges Summary');
  doc.fontSize(10).fillColor('#374151');
  doc.text(`Room Rate (${booking.number_of_nights} x ${currency} ${booking.price_per_night}): ${currency} ${subtotal.toFixed(2)}`);
  doc.text(`Taxes & Fees: ${currency} ${tax.toFixed(2)}`);
  if (couponDisc > 0) {
    doc.text(`Coupon Discount (${booking.coupon_code || 'PROMO'}): -${currency} ${couponDisc.toFixed(2)}`);
  }
  if (loyaltyDisc > 0) {
    doc.text(`Loyalty Credits Redeemed (${booking.loyalty_points_used || 0} pts): -${currency} ${loyaltyDisc.toFixed(2)}`);
  }

  doc.moveDown(0.5);
  doc.fontSize(13).fillColor('#1e3a5f').text(`Total Paid / Payable: ${currency} ${Number(booking.total_price).toFixed(2)}`);

  doc.moveDown(2);
  doc.fontSize(9).fillColor('#6b7280').text(
    `Thank you for choosing ${settings.hotel_name || 'Grand Horizon Hotel'}. Please present this invoice or your QR booking pass at the front desk upon arrival.`,
    { align: 'center' }
  );

  doc.end();
}
