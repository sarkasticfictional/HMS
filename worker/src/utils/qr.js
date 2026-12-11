import QRCode from 'qrcode';
import { bytesToBase64 } from './crypto.js';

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

  const svg = await QRCode.toString(payload, { type: 'svg', width: 220, margin: 1 });
  const encoded = bytesToBase64(new TextEncoder().encode(svg));
  return `data:image/svg+xml;base64,${encoded}`;
}
