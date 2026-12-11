-- Cloudflare D1 initial schema and default seed data for Grand Horizon Hotel HMS

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hotel_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hotel_name TEXT NOT NULL,
  logo TEXT DEFAULT '',
  description TEXT DEFAULT '',
  address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  primary_color TEXT NOT NULL DEFAULT '#1e3a5f',
  secondary_color TEXT NOT NULL DEFAULT '#c59b49',
  background_color TEXT NOT NULL DEFAULT '#faf9f6',
  text_color TEXT NOT NULL DEFAULT '#1f2937',
  website_title TEXT NOT NULL DEFAULT 'Grand Horizon Hotel',
  check_in_time TEXT NOT NULL DEFAULT '14:00',
  check_out_time TEXT NOT NULL DEFAULT '11:00',
  currency TEXT NOT NULL DEFAULT 'NPR',
  tax_percentage REAL NOT NULL DEFAULT 10,
  facilities TEXT NOT NULL DEFAULT '[]',
  hero_banner TEXT DEFAULT '/images/hotel-hero.jpg',
  testimonials TEXT NOT NULL DEFAULT '[]',
  faqs TEXT NOT NULL DEFAULT '[]',
  promotions TEXT NOT NULL DEFAULT '[]',
  terms_text TEXT DEFAULT '',
  privacy_text TEXT DEFAULT '',
  social_links TEXT NOT NULL DEFAULT '{}',
  default_language TEXT NOT NULL DEFAULT 'en'
);

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Standard',
  description TEXT NOT NULL DEFAULT '',
  price_per_night REAL NOT NULL,
  capacity INTEGER NOT NULL,
  room_image TEXT DEFAULT '',
  gallery_images TEXT NOT NULL DEFAULT '[]',
  amenities TEXT NOT NULL DEFAULT '[]',
  availability_status TEXT NOT NULL DEFAULT 'Available',
  cleaning_status TEXT NOT NULL DEFAULT 'Clean',
  assigned_housekeeper_id INTEGER,
  room_number TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_reference TEXT UNIQUE,
  guest_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  room_id INTEGER NOT NULL,
  check_in_date TEXT NOT NULL,
  check_out_date TEXT NOT NULL,
  number_of_guests INTEGER NOT NULL,
  number_of_nights INTEGER NOT NULL,
  total_price REAL NOT NULL,
  booking_status TEXT NOT NULL DEFAULT 'Pending',
  created_date TEXT NOT NULL DEFAULT (datetime('now')),
  user_id INTEGER,
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  payment_id INTEGER,
  subtotal REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  coupon_code TEXT DEFAULT '',
  loyalty_points_used INTEGER NOT NULL DEFAULT 0,
  loyalty_discount REAL NOT NULL DEFAULT 0,
  qr_code TEXT DEFAULT '',
  special_requests TEXT DEFAULT '',
  booking_source TEXT NOT NULL DEFAULT 'Online',
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  created_date TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  phone TEXT DEFAULT '',
  is_verified INTEGER NOT NULL DEFAULT 0,
  vip_tier TEXT NOT NULL DEFAULT 'Standard',
  refresh_token TEXT DEFAULT '',
  last_login TEXT DEFAULT '',
  visible_password TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS otp_verifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'register',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  last_sent_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_otp_email_purpose ON otp_verifications(email, purpose);

CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  password TEXT NOT NULL,
  visible_password TEXT DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('Receptionist', 'Housekeeping', 'Manager', 'Accountant')),
  is_active INTEGER NOT NULL DEFAULT 1,
  last_login TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payment_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  banner_image TEXT DEFAULT '',
  payment_image TEXT DEFAULT '',
  qr_image TEXT DEFAULT '',
  instructions TEXT DEFAULT '',
  bank_details TEXT DEFAULT '',
  notice TEXT DEFAULT '',
  khalti_enabled INTEGER NOT NULL DEFAULT 1,
  esewa_enabled INTEGER NOT NULL DEFAULT 1,
  bank_qr_enabled INTEGER NOT NULL DEFAULT 1,
  stripe_enabled INTEGER NOT NULL DEFAULT 0,
  paypal_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  user_id INTEGER,
  provider TEXT NOT NULL,
  transaction_id TEXT UNIQUE,
  pidx TEXT DEFAULT '',
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NPR',
  status TEXT NOT NULL DEFAULT 'Initiated',
  receipt_note TEXT DEFAULT '',
  raw_response TEXT DEFAULT '',
  verified_at TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);

CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL,
  booking_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  reason TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Completed',
  processed_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS loyalty_rules (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  points_per_unit INTEGER NOT NULL DEFAULT 5,
  spend_unit REAL NOT NULL DEFAULT 100,
  first_booking_bonus INTEGER NOT NULL DEFAULT 100,
  repeat_booking_bonus INTEGER NOT NULL DEFAULT 50,
  point_value_npr REAL NOT NULL DEFAULT 1,
  max_redeem_percent REAL NOT NULL DEFAULT 30,
  expiry_days INTEGER NOT NULL DEFAULT 365,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS loyalty_wallets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  lifetime_earned INTEGER NOT NULL DEFAULT 0,
  lifetime_redeemed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  booking_id INTEGER,
  payment_id INTEGER,
  type TEXT NOT NULL,
  points INTEGER NOT NULL,
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_loyalty_tx_user ON loyalty_transactions(user_id);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  discount_value REAL NOT NULL,
  min_booking_amount REAL NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 100,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS seasonal_pricing (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  room_category TEXT NOT NULL DEFAULT 'All',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  multiplier REAL NOT NULL DEFAULT 1.0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS housekeeping_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL,
  staff_id INTEGER,
  status TEXT NOT NULL DEFAULT 'Dirty' CHECK (status IN ('Clean', 'Dirty', 'In Progress', 'Inspected')),
  priority TEXT NOT NULL DEFAULT 'Normal',
  notes TEXT DEFAULT '',
  scheduled_date TEXT NOT NULL DEFAULT (date('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS maintenance_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL,
  reported_by TEXT DEFAULT '',
  issue TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Main Course',
  price REAL NOT NULL,
  description TEXT DEFAULT '',
  is_available INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS restaurant_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER,
  room_id INTEGER,
  guest_name TEXT NOT NULL,
  items_json TEXT NOT NULL DEFAULT '[]',
  total_amount REAL NOT NULL DEFAULT 0,
  assigned_staff_id INTEGER,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Preparing', 'Delivered', 'Cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Housekeeping',
  quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  min_stock INTEGER NOT NULL DEFAULT 10,
  unit_cost REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('PURCHASE', 'USAGE', 'ADJUSTMENT')),
  quantity_change INTEGER NOT NULL,
  notes TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (item_id) REFERENCES inventory_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_role TEXT NOT NULL,
  recipient_id INTEGER,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  room_id INTEGER NOT NULL,
  booking_id INTEGER,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_role TEXT NOT NULL,
  actor_id INTEGER,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT DEFAULT '',
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Fallback object storage in D1 when R2 is not bound on the Worker
CREATE TABLE IF NOT EXISTS uploaded_files (
  filename TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS uploaded_file_chunks (
  filename TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  PRIMARY KEY (filename, chunk_index),
  FOREIGN KEY (filename) REFERENCES uploaded_files(filename) ON DELETE CASCADE
);

-- ===================== DEFAULT SEED DATA =====================

-- Default admin (admin / admin123)
INSERT OR IGNORE INTO admins (id, username, password)
VALUES (1, 'admin', 'pbkdf2_sha256$100000$be624f8d29193d1053c3932414cd4ad4$aab544ef492ba1b48ce929e453232615ba182bb19a27f3ff809f04815c63abdd');

-- Default hotel settings
INSERT OR IGNORE INTO hotel_settings (
  id, hotel_name, logo, description, address, phone, email,
  primary_color, secondary_color, background_color, text_color,
  website_title, check_in_time, check_out_time, currency, tax_percentage,
  facilities, hero_banner, testimonials, faqs, promotions, terms_text, privacy_text, social_links, default_language
) VALUES (
  1,
  'Grand Horizon Hotel',
  '',
  'A serene sanctuary of modern comfort and timeless hospitality in the heart of the city. Designed for both leisure travelers and business guests seeking thoughtful service.',
  '450 Horizon Boulevard, Downtown District, Metro City 10024',
  '+1 (555) 234-8910',
  'reservations@grandhorizonhotel.com',
  '#1e3a5f',
  '#c59b49',
  '#faf9f6',
  '#1f2937',
  'Grand Horizon Hotel — Luxury & Comfort',
  '14:00',
  '11:00',
  'NPR',
  10,
  '[{"name":"High-Speed Wi-Fi","description":"Complimentary fiber internet across all rooms and lounges."},{"name":"Rooftop Infinity Pool","description":"Heated panoramic pool overlooking the city skyline."},{"name":"24/7 Fitness Center","description":"Modern cardio and strength-training equipment."},{"name":"Horizon Dining Room","description":"Seasonal local and international cuisine served daily."},{"name":"Airport Shuttle","description":"Scheduled private transfers to and from the airport."},{"name":"Conference & Event Halls","description":"Flexible spaces for meetings and private celebrations."}]',
  '/images/hotel-hero.jpg',
  '[{"name":"Claire Bennett","role":"Business Traveler","quote":"Quiet rooms, attentive front-desk staff, and seamless check-in. Every detail felt thoughtfully prepared."},{"name":"Aarav & Sita Shrestha","role":"Weekend Guests","quote":"Paying via Khalti and earning loyalty credits made our stay effortless. The rooftop pool at sunset is stunning."},{"name":"Hannah Lindqvist","role":"Architecture Consultant","quote":"Calm, timeless interiors and a wonderfully comfortable bed. My first choice whenever I visit the city."}]',
  '[{"question":"How does instant booking confirmation work?","answer":"Once you select your room and complete payment on our secure payment page, your reservation is automatically confirmed with an invoice and QR pass."},{"question":"How do I earn and redeem loyalty credits?","answer":"Verified Gmail account holders automatically earn loyalty credits after every verified booking payment and can redeem them for discounts on future stays."},{"question":"What is the cancellation policy?","answer":"Eligible bookings can be cancelled from your Customer Dashboard. Verified refunds automatically reverse any credits earned from that transaction."}]',
  '[]',
  '',
  '',
  '{}',
  'en'
);

-- Default rooms
INSERT OR IGNORE INTO rooms (id, room_name, category, description, price_per_night, capacity, room_image, gallery_images, amenities, availability_status)
VALUES
  (1, 'Classic King Room', 'Standard', 'A calm, well-appointed room featuring a plush king-sized bed, ergonomic work desk, rainfall shower, and warm natural lighting.', 120, 2, '/images/room-classic.jpg', '["/images/room-classic.jpg","/images/hotel-lobby.jpg"]', '["King Bed","Free Wi-Fi","Air Conditioning","Smart TV","Coffee Maker","Work Desk"]', 'Available'),
  (2, 'Superior Twin Room', 'Standard', 'Thoughtfully arranged with two comfortable twin beds, crisp linens, blackout curtains, and modern en-suite amenities for friends or colleagues.', 135, 2, '/images/room-twin.jpg', '["/images/room-twin.jpg","/images/hotel-lobby.jpg"]', '["Two Twin Beds","Free Wi-Fi","Air Conditioning","Smart TV","Mini Fridge","In-Room Safe"]', 'Available'),
  (3, 'Deluxe City View Room', 'Deluxe', 'Expansive floor-to-ceiling windows frame panoramic skyline views alongside a king bed, reading lounge chair, and marble vanity.', 175, 2, '/images/room-deluxe.jpg', '["/images/room-deluxe.jpg","/images/hotel-pool.jpg"]', '["King Bed","City Skyline View","Free Wi-Fi","Mini Bar","Bathrobe & Slippers","Rain Shower"]', 'Available'),
  (4, 'Executive Corner Suite', 'Suite', 'Separate living parlor and private bedroom with dual-aspect windows, espresso station, soaking tub, and priority concierge access.', 260, 3, '/images/room-suite.jpg', '["/images/room-suite.jpg","/images/hotel-dining.jpg"]', '["King Bed","Separate Living Area","Soaking Tub","Espresso Machine","Free Wi-Fi","Lounge Access"]', 'Available'),
  (5, 'Family Garden Suite', 'Family', 'Spacious two-zone layout with a king master bed, twin sleeping alcove, dining nook, and direct access to the quiet courtyard terrace.', 230, 5, '/images/room-family.jpg', '["/images/room-family.jpg","/images/hotel-pool.jpg"]', '["King + Twin Beds","Courtyard Terrace","Dining Nook","Free Wi-Fi","Smart TV","Mini Kitchenette"]', 'Available'),
  (6, 'Grand Horizon Penthouse', 'Suite', 'Our signature top-floor residence offering a private wraparound balcony, dining table for four, spa-inspired bathroom, and bespoke service.', 420, 4, '/images/room-penthouse.jpg', '["/images/room-penthouse.jpg","/images/hotel-hero.jpg"]', '["King Bed","Private Balcony","Panoramic View","Jacuzzi Tub","Complimentary Breakfast","Airport Transfer"]', 'Available');

-- Default sample bookings
INSERT OR IGNORE INTO bookings (id, booking_reference, guest_name, email, phone, room_id, check_in_date, check_out_date, number_of_guests, number_of_nights, subtotal, tax_amount, total_price, booking_status, payment_status)
VALUES
  (1, 'GH-1001', 'Elena Vance', 'elena.vance@example.com', '+1 555-0142', 1, date('now', '+5 days'), date('now', '+8 days'), 2, 3, 360, 36, 396, 'Confirmed', 'Pending'),
  (2, 'GH-1002', 'Marcus Sterling', 'marcus.s@example.com', '+1 555-0188', 3, date('now', '+10 days'), date('now', '+12 days'), 2, 2, 350, 35, 385, 'Pending', 'Pending');

-- Default contact message
INSERT OR IGNORE INTO contact_messages (id, name, email, subject, message)
VALUES (1, 'Sophia Lin', 'sophia.lin@example.com', 'Early Check-in Inquiry', 'Hello! I am arriving around 11:30 AM next Friday and wanted to ask if early check-in or luggage storage is available.');

-- Default payment settings
INSERT OR IGNORE INTO payment_settings (
  id, banner_image, payment_image, qr_image, instructions, bank_details, notice,
  khalti_enabled, esewa_enabled, bank_qr_enabled, stripe_enabled, paypal_enabled
) VALUES (
  1, '', '', '',
  'Select Khalti, eSewa, or scan our official QR / Bank Transfer option below to complete your reservation instantly.',
  'Bank: Nabil Bank Ltd.' || char(10) || 'Account Name: Grand Horizon Hotel Pvt. Ltd.' || char(10) || 'Account No: 0101017500123' || char(10) || 'Branch: Kathmandu Main',
  'Bookings are automatically confirmed once payment is verified on our server. Refunds follow our 24-hour cancellation policy.',
  1, 1, 1, 0, 0
);

-- Default loyalty rules
INSERT OR IGNORE INTO loyalty_rules (
  id, points_per_unit, spend_unit, first_booking_bonus, repeat_booking_bonus,
  point_value_npr, max_redeem_percent, expiry_days, is_active
) VALUES (1, 5, 100, 100, 50, 1, 30, 365, 1);

-- Default coupon
INSERT OR IGNORE INTO coupons (id, code, discount_type, discount_value, min_booking_amount, max_uses, expires_at, is_active)
VALUES (1, 'WELCOME10', 'percentage', 10, 100, 500, '2027-12-31', 1);

-- Default menu items
INSERT OR IGNORE INTO menu_items (id, name, category, price, description, is_available)
VALUES
  (1, 'Himalayan Thali Set', 'Main Course', 850, 'Traditional Nepali platter with dal, bhat, tarkari, achar, and papad.', 1),
  (2, 'Club Sandwich & Fries', 'Snacks', 520, 'Toasted triple-decker sandwich served with crisp golden fries.', 1),
  (3, 'Artisan Cappuccino', 'Beverages', 280, 'Freshly pulled espresso with velvety steamed milk.', 1),
  (4, 'Continental Breakfast Tray', 'Breakfast', 750, 'Croissants, seasonal fruit, eggs to order, and fresh juice.', 1);

-- Default inventory items
INSERT OR IGNORE INTO inventory_items (id, name, category, quantity, unit, min_stock, unit_cost)
VALUES
  (1, 'Egyptian Cotton Towels', 'Housekeeping', 85, 'pcs', 25, 450),
  (2, 'Organic Bath Amenities Kit', 'Toiletries', 40, 'sets', 30, 180),
  (3, 'Bottled Mineral Water (1L)', 'Minibar', 120, 'bottles', 40, 35),
  (4, 'King Bed Linen Sets', 'Housekeeping', 18, 'sets', 20, 2200);
