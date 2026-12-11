import { Hono } from 'hono';
import { requireAdminAuth } from '../middleware/auth.js';
import { isValidEmail, safeJsonParse } from '../utils/validators.js';

const settings = new Hono();

function formatSettings(row) {
  if (!row) return null;
  return {
    ...row,
    tax_percentage: Number(row.tax_percentage ?? 0),
    facilities: safeJsonParse(row.facilities, []),
    testimonials: safeJsonParse(row.testimonials, []),
    faqs: safeJsonParse(row.faqs, []),
    promotions: safeJsonParse(row.promotions, []),
    social_links: (() => {
      try {
        return typeof row.social_links === 'string' ? JSON.parse(row.social_links) : row.social_links || {};
      } catch {
        return {};
      }
    })(),
  };
}

settings.get('/', async (c) => {
  const row = await c.env.DB.prepare('SELECT * FROM hotel_settings WHERE id = 1').first();
  if (!row) return c.json({ error: 'Hotel settings not found' }, 404);
  return c.json(formatSettings(row));
});

settings.put('/', requireAdminAuth, async (c) => {
  const existing = await c.env.DB.prepare('SELECT * FROM hotel_settings WHERE id = 1').first();
  if (!existing) return c.json({ error: 'Hotel settings not found' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const hotelName = typeof body.hotel_name === 'string' ? body.hotel_name.trim() : existing.hotel_name;
  if (!hotelName) return c.json({ error: 'Hotel name is required' }, 400);

  const email = typeof body.email === 'string' ? body.email.trim() : existing.email;
  if (email && !isValidEmail(email)) {
    return c.json({ error: 'Please provide a valid hotel email address' }, 400);
  }

  const taxPercentage =
    body.tax_percentage !== undefined && body.tax_percentage !== ''
      ? Number(body.tax_percentage)
      : Number(existing.tax_percentage);

  if (Number.isNaN(taxPercentage) || taxPercentage < 0 || taxPercentage > 100) {
    return c.json({ error: 'Tax percentage must be between 0 and 100' }, 400);
  }

  let facilitiesJson = existing.facilities;
  if (body.facilities !== undefined) {
    if (Array.isArray(body.facilities)) {
      facilitiesJson = JSON.stringify(body.facilities);
    } else if (typeof body.facilities === 'string') {
      const parsed = safeJsonParse(body.facilities, null);
      if (!Array.isArray(parsed)) {
        return c.json({ error: 'Facilities must be a valid array' }, 400);
      }
      facilitiesJson = JSON.stringify(parsed);
    }
  }

  const updated = {
    hotel_name: hotelName,
    logo: typeof body.logo === 'string' ? body.logo.trim() : existing.logo,
    description: typeof body.description === 'string' ? body.description.trim() : existing.description,
    address: typeof body.address === 'string' ? body.address.trim() : existing.address,
    phone: typeof body.phone === 'string' ? body.phone.trim() : existing.phone,
    email,
    primary_color:
      typeof body.primary_color === 'string' && body.primary_color.trim()
        ? body.primary_color.trim()
        : existing.primary_color,
    secondary_color:
      typeof body.secondary_color === 'string' && body.secondary_color.trim()
        ? body.secondary_color.trim()
        : existing.secondary_color,
    background_color:
      typeof body.background_color === 'string' && body.background_color.trim()
        ? body.background_color.trim()
        : existing.background_color,
    text_color:
      typeof body.text_color === 'string' && body.text_color.trim() ? body.text_color.trim() : existing.text_color,
    website_title:
      typeof body.website_title === 'string' && body.website_title.trim()
        ? body.website_title.trim()
        : existing.website_title,
    check_in_time:
      typeof body.check_in_time === 'string' && body.check_in_time.trim()
        ? body.check_in_time.trim()
        : existing.check_in_time,
    check_out_time:
      typeof body.check_out_time === 'string' && body.check_out_time.trim()
        ? body.check_out_time.trim()
        : existing.check_out_time,
    currency:
      typeof body.currency === 'string' && body.currency.trim() ? body.currency.trim().toUpperCase() : existing.currency,
    tax_percentage: taxPercentage,
    facilities: facilitiesJson,
    hero_banner:
      typeof body.hero_banner === 'string' ? body.hero_banner.trim() : existing.hero_banner || '/images/hotel-hero.jpg',
    testimonials:
      body.testimonials !== undefined
        ? JSON.stringify(Array.isArray(body.testimonials) ? body.testimonials : safeJsonParse(body.testimonials, []))
        : existing.testimonials || '[]',
    faqs:
      body.faqs !== undefined
        ? JSON.stringify(Array.isArray(body.faqs) ? body.faqs : safeJsonParse(body.faqs, []))
        : existing.faqs || '[]',
    promotions:
      body.promotions !== undefined
        ? JSON.stringify(Array.isArray(body.promotions) ? body.promotions : safeJsonParse(body.promotions, []))
        : existing.promotions || '[]',
    terms_text: typeof body.terms_text === 'string' ? body.terms_text : existing.terms_text || '',
    privacy_text: typeof body.privacy_text === 'string' ? body.privacy_text : existing.privacy_text || '',
    social_links: body.social_links !== undefined ? JSON.stringify(body.social_links) : existing.social_links || '{}',
    default_language: typeof body.default_language === 'string' ? body.default_language : existing.default_language || 'en',
  };

  await c.env.DB.prepare(
    `UPDATE hotel_settings SET
      hotel_name = ?, logo = ?, description = ?, address = ?, phone = ?, email = ?,
      primary_color = ?, secondary_color = ?, background_color = ?, text_color = ?,
      website_title = ?, check_in_time = ?, check_out_time = ?, currency = ?,
      tax_percentage = ?, facilities = ?, hero_banner = ?, testimonials = ?, faqs = ?,
      promotions = ?, terms_text = ?, privacy_text = ?, social_links = ?, default_language = ?
     WHERE id = 1`
  )
    .bind(
      updated.hotel_name,
      updated.logo,
      updated.description,
      updated.address,
      updated.phone,
      updated.email,
      updated.primary_color,
      updated.secondary_color,
      updated.background_color,
      updated.text_color,
      updated.website_title,
      updated.check_in_time,
      updated.check_out_time,
      updated.currency,
      updated.tax_percentage,
      updated.facilities,
      updated.hero_banner,
      updated.testimonials,
      updated.faqs,
      updated.promotions,
      updated.terms_text,
      updated.privacy_text,
      updated.social_links,
      updated.default_language
    )
    .run();

  const refreshed = await c.env.DB.prepare('SELECT * FROM hotel_settings WHERE id = 1').first();
  return c.json(formatSettings(refreshed));
});

export default settings;
