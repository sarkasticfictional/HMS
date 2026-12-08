import db from './db.js';

function addColumnIfMissing(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  const exists = cols.some((c) => c.name === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function runMigrations() {
  // 1. Additive columns on existing tables (zero breaking changes)
  addColumnIfMissing('bookings', 'user_id', 'INTEGER');
  addColumnIfMissing('bookings', 'payment_status', "TEXT NOT NULL DEFAULT 'Pending'");
  addColumnIfMissing('bookings', 'payment_id', 'INTEGER');
  addColumnIfMissing('bookings', 'subtotal', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('bookings', 'tax_amount', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('bookings', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('bookings', 'coupon_code', "TEXT DEFAULT ''");
  addColumnIfMissing('bookings', 'loyalty_points_used', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('bookings', 'loyalty_discount', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('bookings', 'qr_code', "TEXT DEFAULT ''");
  addColumnIfMissing('bookings', 'special_requests', "TEXT DEFAULT ''");
  addColumnIfMissing('bookings', 'booking_source', "TEXT NOT NULL DEFAULT 'Online'");

  addColumnIfMissing('rooms', 'cleaning_status', "TEXT NOT NULL DEFAULT 'Clean'");
  addColumnIfMissing('rooms', 'assigned_housekeeper_id', 'INTEGER');
  addColumnIfMissing('rooms', 'room_number', "TEXT DEFAULT ''");

  addColumnIfMissing('hotel_settings', 'hero_banner', "TEXT DEFAULT '/images/hotel-hero.jpg'");
  addColumnIfMissing('hotel_settings', 'testimonials', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing('hotel_settings', 'faqs', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing('hotel_settings', 'promotions', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing('hotel_settings', 'terms_text', "TEXT DEFAULT ''");
  addColumnIfMissing('hotel_settings', 'privacy_text', "TEXT DEFAULT ''");
  addColumnIfMissing('hotel_settings', 'social_links', "TEXT NOT NULL DEFAULT '{}'");
  addColumnIfMissing('hotel_settings', 'default_language', "TEXT NOT NULL DEFAULT 'en'");

  // 2. New normalized tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      phone TEXT DEFAULT '',
      is_verified INTEGER NOT NULL DEFAULT 0,
      vip_tier TEXT NOT NULL DEFAULT 'Standard',
      refresh_token TEXT DEFAULT '',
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
  `);

  // Additive columns on upgraded tables
  addColumnIfMissing('users', 'last_login', "TEXT DEFAULT ''");
  addColumnIfMissing('users', 'visible_password', "TEXT DEFAULT ''");
  addColumnIfMissing('staff', 'visible_password', "TEXT DEFAULT ''");

  seedUpgradeDefaults();
}

function seedUpgradeDefaults() {
  // Default payment settings
  const payCount = db.prepare('SELECT COUNT(*) AS count FROM payment_settings').get().count;
  if (payCount === 0) {
    db.prepare(`
      INSERT INTO payment_settings (
        id, banner_image, payment_image, qr_image, instructions, bank_details, notice,
        khalti_enabled, esewa_enabled, bank_qr_enabled, stripe_enabled, paypal_enabled
      ) VALUES (1, '', '', '', ?, ?, ?, 1, 1, 1, 0, 0)
    `).run(
      'Select Khalti, eSewa, or scan our official QR / Bank Transfer option below to complete your reservation instantly.',
      'Bank: Nabil Bank Ltd.\nAccount Name: Grand Horizon Hotel Pvt. Ltd.\nAccount No: 0101017500123\nBranch: Kathmandu Main',
      'Bookings are automatically confirmed once payment is verified on our server. Refunds follow our 24-hour cancellation policy.'
    );
  }

  // Default loyalty rules (NPR 100 = 5 points, 100 first booking bonus)
  const loyaltyCount = db.prepare('SELECT COUNT(*) AS count FROM loyalty_rules').get().count;
  if (loyaltyCount === 0) {
    db.prepare(`
      INSERT INTO loyalty_rules (
        id, points_per_unit, spend_unit, first_booking_bonus, repeat_booking_bonus,
        point_value_npr, max_redeem_percent, expiry_days, is_active
      ) VALUES (1, 5, 100, 100, 50, 1, 30, 365, 1)
    `).run();
  }

  // Seed default testimonials & FAQs if missing (do not overwrite user-selected currency on restart)
  const settings = db.prepare('SELECT testimonials, faqs FROM hotel_settings WHERE id = 1').get();
  if (settings && (!settings.testimonials || settings.testimonials === '[]')) {
    const defaultTestimonials = [
      {
        name: 'Claire Bennett',
        role: 'Business Traveler',
        quote: 'Quiet rooms, attentive front-desk staff, and seamless check-in. Every detail felt thoughtfully prepared.',
      },
      {
        name: 'Aarav & Sita Shrestha',
        role: 'Weekend Guests',
        quote: 'Paying via Khalti and earning loyalty credits made our stay effortless. The rooftop pool at sunset is stunning.',
      },
      {
        name: 'Hannah Lindqvist',
        role: 'Architecture Consultant',
        quote: 'Calm, timeless interiors and a wonderfully comfortable bed. My first choice whenever I visit the city.',
      },
    ];
    const defaultFaqs = [
      {
        question: 'How does instant booking confirmation work?',
        answer: 'Once you select your room and complete payment on our secure payment page, your reservation is automatically confirmed with an invoice and QR pass.',
      },
      {
        question: 'How do I earn and redeem loyalty credits?',
        answer: 'Verified Gmail account holders automatically earn loyalty credits after every verified booking payment and can redeem them for discounts on future stays.',
      },
      {
        question: 'What is the cancellation policy?',
        answer: 'Eligible bookings can be cancelled from your Customer Dashboard. Verified refunds automatically reverse any credits earned from that transaction.',
      },
    ];
    db.prepare('UPDATE hotel_settings SET testimonials = ?, faqs = ? WHERE id = 1').run(
      JSON.stringify(defaultTestimonials),
      JSON.stringify(defaultFaqs)
    );
  }

  // Seed default coupon
  const couponCount = db.prepare('SELECT COUNT(*) AS count FROM coupons').get().count;
  if (couponCount === 0) {
    db.prepare(`
      INSERT INTO coupons (code, discount_type, discount_value, min_booking_amount, max_uses, expires_at, is_active)
      VALUES ('WELCOME10', 'percentage', 10, 100, 500, '2027-12-31', 1)
    `).run();
  }

  // Seed default menu items
  const menuCount = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;
  if (menuCount === 0) {
    const insertMenu = db.prepare(
      'INSERT INTO menu_items (name, category, price, description, is_available) VALUES (?, ?, ?, ?, 1)'
    );
    insertMenu.run('Himalayan Thali Set', 'Main Course', 850, 'Traditional Nepali platter with dal, bhat, tarkari, achar, and papad.');
    insertMenu.run('Club Sandwich & Fries', 'Snacks', 520, 'Toasted triple-decker sandwich served with crisp golden fries.');
    insertMenu.run('Artisan Cappuccino', 'Beverages', 280, 'Freshly pulled espresso with velvety steamed milk.');
    insertMenu.run('Continental Breakfast Tray', 'Breakfast', 750, 'Croissants, seasonal fruit, eggs to order, and fresh juice.');
  }

  // Seed default inventory items
  const invCount = db.prepare('SELECT COUNT(*) AS count FROM inventory_items').get().count;
  if (invCount === 0) {
    const insertInv = db.prepare(
      'INSERT INTO inventory_items (name, category, quantity, unit, min_stock, unit_cost) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertInv.run('Egyptian Cotton Towels', 'Housekeeping', 85, 'pcs', 25, 450);
    insertInv.run('Organic Bath Amenities Kit', 'Toiletries', 40, 'sets', 30, 180);
    insertInv.run('Bottled Mineral Water (1L)', 'Minibar', 120, 'bottles', 40, 35);
    insertInv.run('King Bed Linen Sets', 'Housekeeping', 18, 'sets', 20, 2200);
  }
}
