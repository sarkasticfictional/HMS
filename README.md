# Customizable Hotel Management System

A complete, responsive, multi-page Hotel Management System designed as a reusable website template for different hotels. It includes a customer-facing hotel website (default demo: **Grand Horizon Hotel**) and a protected Admin Dashboard for managing rooms, bookings, contact messages, hotel branding, and theme colors—all backed by a persistent SQLite database.

---

## 1. Project Folder Structure

```text
hmsfinal/
├── .gitignore
├── README.md
├── backend/
│   ├── .env                        # Backend environment variables
│   ├── .env.example                # Example environment variables
│   ├── package.json
│   ├── server.js                   # Express app entry point
│   ├── config/
│   │   ├── db.js                   # SQLite connection (node:sqlite)
│   │   └── initDb.js               # Table creation & initial demo data seeding
│   ├── controllers/
│   │   ├── authController.js       # Admin login & token verification
│   │   ├── bookingController.js    # Booking creation, lifecycle & dashboard stats
│   │   ├── contactController.js    # Contact form & inbox management
│   │   ├── roomController.js       # Room CRUD & availability checks
│   │   ├── settingsController.js   # Hotel info, branding & theme settings
│   │   └── uploadController.js     # Multer image uploads (rooms & logo)
│   ├── middleware/
│   │   └── authMiddleware.js       # JWT authentication middleware
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── bookingRoutes.js
│   │   ├── contactRoutes.js
│   │   ├── healthRoutes.js
│   │   ├── roomRoutes.js
│   │   ├── settingsRoutes.js
│   │   └── uploadRoutes.js
│   ├── utils/
│   │   └── validators.js           # Date, email & JSON helper utilities
│   ├── data/
│   │   └── hotel.db                # Auto-created SQLite database file
│   └── uploads/                    # Uploaded room images and custom logos
└── frontend/
    ├── .env                        # Frontend environment variables
    ├── .env.example                # Example environment variables
    ├── index.html
    ├── package.json
    ├── vite.config.js              # Vite config with /api and /uploads proxy
    ├── public/
    │   └── images/                 # Bundled hotel and room photographs
    └── src/
        ├── main.jsx
        ├── App.jsx                 # Public & protected admin routes
        ├── index.css               # Tailwind CSS + dynamic CSS theme variables
        ├── context/
        │   ├── AuthContext.jsx     # Admin session state
        │   └── HotelContext.jsx    # Centralized settings, branding & theme variables
        ├── services/
        │   └── api.js              # Frontend API client
        ├── components/
        │   ├── AdminLayout.jsx     # Responsive desktop sidebar & mobile drawer
        │   ├── BrandLogo.jsx       # Dynamic logo + hotel name component
        │   ├── Footer.jsx
        │   ├── Navbar.jsx
        │   ├── ProtectedRoute.jsx
        │   ├── PublicLayout.jsx
        │   ├── RoomCard.jsx
        │   └── StatusBadge.jsx
        └── pages/
            ├── HomePage.jsx
            ├── RoomsPage.jsx
            ├── RoomDetailsPage.jsx
            ├── BookingPage.jsx
            ├── AboutPage.jsx
            ├── ContactPage.jsx
            └── admin/
                ├── AdminLoginPage.jsx
                ├── AdminDashboardPage.jsx
                ├── AdminRoomsPage.jsx
                ├── AdminBookingsPage.jsx
                ├── AdminSettingsPage.jsx
                └── AdminMessagesPage.jsx
```

---

## 2. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19 + Vite 6 | Fast component-based multi-page UI and dev server with API proxy |
| **Styling** | Tailwind CSS v4 + CSS Variables | Clean, responsive styling with live customizable theme colors |
| **Routing** | React Router v7 | Multi-page public and protected admin navigation |
| **Icons** | Lucide React | Consistent, lightweight UI icons |
| **Backend** | Node.js + Express | RESTful API server for rooms, bookings, settings, auth, and uploads |
| **Database** | SQLite (`node:sqlite`) | Zero-setup persistent relational database (built into Node.js 22.13+ / LTS) |
| **Auth & Uploads** | `bcryptjs`, `jsonwebtoken`, `multer` | Hashed admin passwords, JWT bearer tokens, and image file uploads |

---

## 3. Database Schema Explanation

The SQLite database (`backend/data/hotel.db`) is automatically initialized and seeded with default **Grand Horizon Hotel** data on first startup.

1. **`admins`**
   - Stores administrator accounts (`id`, `username`, `password` stored as a bcrypt hash, `created_at`).
2. **`hotel_settings`**
   - Single-row configuration table (`id = 1`) holding all customizable branding and hotel details: `hotel_name`, `logo`, `description`, `address`, `phone`, `email`, `primary_color`, `secondary_color`, `background_color`, `text_color`, `website_title`, `check_in_time`, `check_out_time`, `currency`, `tax_percentage`, and `facilities` (JSON array).
3. **`rooms`**
   - Stores all room listings: `id`, `room_name`, `category`, `description`, `price_per_night`, `capacity`, `room_image`, `gallery_images` (JSON array), `amenities` (JSON array), and `availability_status` (`Available`, `Unavailable`, or `Under Maintenance`).
4. **`bookings`**
   - Stores customer reservations linked to `rooms(id)`: `id`, `booking_reference`, `guest_name`, `email`, `phone`, `room_id`, `check_in_date`, `check_out_date`, `number_of_guests`, `number_of_nights`, `total_price`, `booking_status` (`Pending`, `Confirmed`, `Checked In`, `Checked Out`, `Cancelled`), and `created_date`.
   - Enforces conflict prevention so overlapping `Confirmed` or `Checked In` bookings are rejected, while `Cancelled` bookings immediately release availability.
5. **`contact_messages`**
   - Stores customer inquiries submitted from the Contact page: `id`, `name`, `email`, `subject`, `message`, and `created_date`.

---

## 4. Installation Instructions

### Prerequisites
- **Node.js 22.13+ or Node.js LTS** (tested on Node.js 26 LTS). Built-in `node:sqlite` is used, so no C++ compiler or native build tools are required.

### Step 1: Configure Environment Variables
Both `backend/.env` and `frontend/.env` are preconfigured for local development (examples are also provided in `.env.example`):

**`backend/.env`**
```env
PORT=5000
DB_PATH=./data/hotel.db
FRONTEND_URL=http://localhost:5173
JWT_SECRET=grand-horizon-dev-secret-change-in-production
```

**`frontend/.env`**
```env
VITE_API_BASE_URL=/api
```

### Step 2: Install Backend Dependencies
```bash
cd backend
npm install
```

### Step 3: Install Frontend Dependencies
```bash
cd frontend
npm install
```

---

## 5. Running the Application Locally

Open **two separate terminal windows**:

### Terminal 1 — Start the Backend Server
```bash
cd backend
npm run dev
```
*(Or `npm start` for standard execution.)*  
The backend API runs at **`http://localhost:5000`**. Health check: `http://localhost:5000/api/health`.

### Terminal 2 — Start the Frontend Server
```bash
cd frontend
npm run dev
```
The website runs at **`http://localhost:5173`**. Vite automatically proxies `/api` and `/uploads` requests to `http://localhost:5000`.

> **Windows PowerShell note:** If PowerShell blocks `npm` scripts due to execution policy, use `npm.cmd install` and `npm.cmd run dev` (or run from Command Prompt / Git Bash).

---

## 6. Access Portals & Demo Credentials

This system uses **three strictly separated access levels** (Admin links are hidden from the public website):

1. **Public Customer Website & Guest Account:**
   - Website: `http://localhost:5173/`
   - Guest Sign In / Gmail OTP Registration: `http://localhost:5173/login` (`/register`, `/forgot-password`)
   - Customer Dashboard (Bookings, Loyalty Credits, Invoices, QR Pass): `http://localhost:5173/account`
   - Dedicated Payment Gateway Page: `http://localhost:5173/payment`
2. **Private Admin Portal (Hidden from Public Navbar/Footer):**
   - URL: `http://localhost:5173/admin-portal`
   - Demo Username: `admin`
   - Demo Password: `admin123`
3. **Staff Operations Portal (Role-Based Access):**
   - URL: `http://localhost:5173/staff-portal`
   - Accounts & credentials are created by the Admin in **Staff Management** (`/admin-portal/staff`) for roles: `Receptionist`, `Housekeeping`, `Manager`, and `Accountant`.

### Configuring Real Gmail OTP & Payment Gateways (`backend/.env`)
- **Real Gmail OTP Verification (Nodemailer SMTP):**
  Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=youraccount@gmail.com`, and `SMTP_PASS=<16-char Gmail App Password>` in `backend/.env` (or use Resend/SendGrid SMTP).
- **Khalti & eSewa (Nepal-First Payment Gateways):**
  - **Khalti:** Set `KHALTI_SECRET_KEY` (sandbox or live secret key) in `backend/.env`.
  - **eSewa:** Defaults to eSewa UAT (`EPAYTEST`) in `backend/.env`; replace `ESEWA_PRODUCT_CODE` and `ESEWA_SECRET_KEY` for production.
  - **QR / Bank Transfer:** Upload your hotel's payment image / QR code directly in `/admin-portal/payments`, and it appears automatically on `/payment`.
  - **Stripe / PayPal:** Optional modular adapters ready via `STRIPE_SECRET_KEY`, `PAYPAL_CLIENT_ID`, and `PAYPAL_CLIENT_SECRET`.

---

## 7. How to Use the Admin Dashboard

### Adding, Editing, and Deleting Rooms
1. Sign in to the Admin Dashboard and open **Room Management** (`/admin/rooms`).
2. **Add a Room:** Click **Add New Room**, enter the room name, category, price per night, guest capacity, description, amenities, and availability status. You can upload an image file directly from your computer or enter an image URL. Click **Create Room**.
3. **Edit a Room:** Click the pencil icon next to any room to update its price, description, image, amenities, or status. You can also change a room's status (`Available`, `Unavailable`, `Under Maintenance`) directly from the table dropdown. Price and availability updates appear immediately on the public website.
4. **Delete a Room:** Click the trash icon next to an eligible room and confirm. Rooms with existing booking records are protected from deletion to preserve booking history—set their status to `Unavailable` or `Under Maintenance` instead.

### Changing Hotel Information
1. Open **Hotel Settings** (`/admin/settings`) from the admin sidebar.
2. Under **Hotel Information**, update the **Hotel Name**, **Website Title**, **Description**, **Address**, **Phone Number**, and **Email Address**.
3. Under **General Settings & Facilities**, update **Check-In Time**, **Check-Out Time**, **Currency**, **Tax Percentage**, and add or remove hotel facilities.
4. Click **Save All Settings**. All public pages (Home, About, Contact, Booking, Navigation Bar, and Footer) and the Admin Dashboard update immediately.

### Customizing Website Colors and Branding
1. In **Hotel Settings** (`/admin/settings`):
   - **Logo:** Upload a custom hotel logo image (or paste a logo URL) under **Hotel Logo**.
   - **Theme Colors:** Under **Website Appearance & Theme**, use the color pickers to choose your **Primary Accent Color**, **Secondary Accent Color**, **Background Color**, and **Text Color**, and preview the result in the live preview card.
2. Click **Save All Settings**. The theme updates CSS variables across the entire public website and admin panel and persists in SQLite across page refreshes and server restarts.
