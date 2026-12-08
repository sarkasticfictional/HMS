import bcrypt from 'bcryptjs';
import db from './db.js';
import { runMigrations } from './migrateDb.js';

function getFutureDate(daysAhead) {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return date.toISOString().split('T')[0];
}

export function initDatabase() {
  db.exec(`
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
      facilities TEXT NOT NULL DEFAULT '[]'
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
      availability_status TEXT NOT NULL DEFAULT 'Available'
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
  `);

  seedInitialData();
  runMigrations();
}

function seedInitialData() {
  // 1. Seed default admin if none exists
  const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
  if (adminCount === 0) {
    const hashedPassword = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO admins (username, password) VALUES (?, ?)').run('admin', hashedPassword);
  }

  // 2. Seed default hotel settings if none exists
  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM hotel_settings').get().count;
  if (settingsCount === 0) {
    const defaultFacilities = [
      { name: 'High-Speed Wi-Fi', description: 'Complimentary fiber internet across all rooms and lounges.' },
      { name: 'Rooftop Infinity Pool', description: 'Heated panoramic pool overlooking the city skyline.' },
      { name: '24/7 Fitness Center', description: 'Modern cardio and strength-training equipment.' },
      { name: 'Horizon Dining Room', description: 'Seasonal local and international cuisine served daily.' },
      { name: 'Airport Shuttle', description: 'Scheduled private transfers to and from the airport.' },
      { name: 'Conference & Event Halls', description: 'Flexible spaces for meetings and private celebrations.' },
    ];

    db.prepare(`
      INSERT INTO hotel_settings (
        id, hotel_name, logo, description, address, phone, email,
        primary_color, secondary_color, background_color, text_color,
        website_title, check_in_time, check_out_time, currency, tax_percentage, facilities
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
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
      JSON.stringify(defaultFacilities)
    );
  }

  // 3. Seed sample rooms if none exist
  const roomCount = db.prepare('SELECT COUNT(*) AS count FROM rooms').get().count;
  if (roomCount === 0) {
    const sampleRooms = [
      {
        room_name: 'Classic King Room',
        category: 'Standard',
        description:
          'A calm, well-appointed room featuring a plush king-sized bed, ergonomic work desk, rainfall shower, and warm natural lighting.',
        price_per_night: 120,
        capacity: 2,
        room_image: '/images/room-classic.jpg',
        gallery_images: ['/images/room-classic.jpg', '/images/hotel-lobby.jpg'],
        amenities: ['King Bed', 'Free Wi-Fi', 'Air Conditioning', 'Smart TV', 'Coffee Maker', 'Work Desk'],
        availability_status: 'Available',
      },
      {
        room_name: 'Superior Twin Room',
        category: 'Standard',
        description:
          'Thoughtfully arranged with two comfortable twin beds, crisp linens, blackout curtains, and modern en-suite amenities for friends or colleagues.',
        price_per_night: 135,
        capacity: 2,
        room_image: '/images/room-twin.jpg',
        gallery_images: ['/images/room-twin.jpg', '/images/hotel-lobby.jpg'],
        amenities: ['Two Twin Beds', 'Free Wi-Fi', 'Air Conditioning', 'Smart TV', 'Mini Fridge', 'In-Room Safe'],
        availability_status: 'Available',
      },
      {
        room_name: 'Deluxe City View Room',
        category: 'Deluxe',
        description:
          'Expansive floor-to-ceiling windows frame panoramic skyline views alongside a king bed, reading lounge chair, and marble vanity.',
        price_per_night: 175,
        capacity: 2,
        room_image: '/images/room-deluxe.jpg',
        gallery_images: ['/images/room-deluxe.jpg', '/images/hotel-pool.jpg'],
        amenities: ['King Bed', 'City Skyline View', 'Free Wi-Fi', 'Mini Bar', 'Bathrobe & Slippers', 'Rain Shower'],
        availability_status: 'Available',
      },
      {
        room_name: 'Executive Corner Suite',
        category: 'Suite',
        description:
          'Separate living parlor and private bedroom with dual-aspect windows, espresso station, soaking tub, and priority concierge access.',
        price_per_night: 260,
        capacity: 3,
        room_image: '/images/room-suite.jpg',
        gallery_images: ['/images/room-suite.jpg', '/images/hotel-dining.jpg'],
        amenities: ['King Bed', 'Separate Living Area', 'Soaking Tub', 'Espresso Machine', 'Free Wi-Fi', 'Lounge Access'],
        availability_status: 'Available',
      },
      {
        room_name: 'Family Garden Suite',
        category: 'Family',
        description:
          'Spacious two-zone layout with a king master bed, twin sleeping alcove, dining nook, and direct access to the quiet courtyard terrace.',
        price_per_night: 230,
        capacity: 5,
        room_image: '/images/room-family.jpg',
        gallery_images: ['/images/room-family.jpg', '/images/hotel-pool.jpg'],
        amenities: ['King + Twin Beds', 'Courtyard Terrace', 'Dining Nook', 'Free Wi-Fi', 'Smart TV', 'Mini Kitchenette'],
        availability_status: 'Available',
      },
      {
        room_name: 'Grand Horizon Penthouse',
        category: 'Suite',
        description:
          'Our signature top-floor residence offering a private wraparound balcony, dining table for four, spa-inspired bathroom, and bespoke service.',
        price_per_night: 420,
        capacity: 4,
        room_image: '/images/room-penthouse.jpg',
        gallery_images: ['/images/room-penthouse.jpg', '/images/hotel-hero.jpg'],
        amenities: ['King Bed', 'Private Balcony', 'Panoramic View', 'Jacuzzi Tub', 'Complimentary Breakfast', 'Airport Transfer'],
        availability_status: 'Available',
      },
    ];

    const insertRoom = db.prepare(`
      INSERT INTO rooms (
        room_name, category, description, price_per_night, capacity,
        room_image, gallery_images, amenities, availability_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const room of sampleRooms) {
      insertRoom.run(
        room.room_name,
        room.category,
        room.description,
        room.price_per_night,
        room.capacity,
        room.room_image,
        JSON.stringify(room.gallery_images),
        JSON.stringify(room.amenities),
        room.availability_status
      );
    }
  }

  // 4. Seed sample bookings if none exist
  const bookingCount = db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count;
  if (bookingCount === 0) {
    const firstRoom = db.prepare('SELECT id, price_per_night FROM rooms ORDER BY id ASC LIMIT 1').get();
    const thirdRoom = db.prepare('SELECT id, price_per_night FROM rooms ORDER BY id ASC LIMIT 1 OFFSET 2').get();

    if (firstRoom) {
      const checkIn1 = getFutureDate(5);
      const checkOut1 = getFutureDate(8);
      const nights1 = 3;
      const total1 = Number((firstRoom.price_per_night * nights1 * 1.1).toFixed(2));
      db.prepare(`
        INSERT INTO bookings (
          booking_reference, guest_name, email, phone, room_id,
          check_in_date, check_out_date, number_of_guests, number_of_nights,
          total_price, booking_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        'GH-1001',
        'Elena Vance',
        'elena.vance@example.com',
        '+1 555-0142',
        firstRoom.id,
        checkIn1,
        checkOut1,
        2,
        nights1,
        total1,
        'Confirmed'
      );
    }

    if (thirdRoom) {
      const checkIn2 = getFutureDate(10);
      const checkOut2 = getFutureDate(12);
      const nights2 = 2;
      const total2 = Number((thirdRoom.price_per_night * nights2 * 1.1).toFixed(2));
      db.prepare(`
        INSERT INTO bookings (
          booking_reference, guest_name, email, phone, room_id,
          check_in_date, check_out_date, number_of_guests, number_of_nights,
          total_price, booking_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        'GH-1002',
        'Marcus Sterling',
        'marcus.s@example.com',
        '+1 555-0188',
        thirdRoom.id,
        checkIn2,
        checkOut2,
        2,
        nights2,
        total2,
        'Pending'
      );
    }
  }

  // 5. Seed sample contact message if none exists
  const messageCount = db.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count;
  if (messageCount === 0) {
    db.prepare(`
      INSERT INTO contact_messages (name, email, subject, message)
      VALUES (?, ?, ?, ?)
    `).run(
      'Sophia Lin',
      'sophia.lin@example.com',
      'Early Check-in Inquiry',
      'Hello! I am arriving around 11:30 AM next Friday and wanted to ask if early check-in or luggage storage is available.'
    );
  }
}
