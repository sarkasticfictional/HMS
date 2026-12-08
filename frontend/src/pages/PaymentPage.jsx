import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CreditCard,
  ShieldCheck,
  Coins,
  Tag,
  CheckCircle2,
  AlertCircle,
  Download,
  Building,
  ArrowRight,
} from 'lucide-react';
import { api } from '../services/api';
import { useHotel } from '../context/HotelContext';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import PublicLayout from '../components/PublicLayout';
import StatusBadge from '../components/StatusBadge';

export default function PaymentPage() {
  const [searchParams] = useSearchParams();
  const bookingId = searchParams.get('bookingId');
  const callbackProvider = searchParams.get('provider');
  const callbackPidx = searchParams.get('pidx');
  const callbackData = searchParams.get('data');
  const callbackStatus = searchParams.get('status');

  const { settings, formatCurrency } = useHotel();
  const { customer, refreshDashboard } = useCustomerAuth();

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedProvider, setSelectedProvider] = useState('bank_qr');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [receiptNote, setReceiptNote] = useState('');

  const [processing, setProcessing] = useState(false);
  const [confirmedResult, setConfirmedResult] = useState(null);

  useEffect(() => {
    if (!bookingId) {
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      setError('');
      try {
        // Handle provider return callback (Khalti pidx or eSewa base64 data)
        if (callbackProvider === 'khalti' && callbackPidx) {
          try {
            const verified = await api.verifyPayment({ provider: 'khalti', pidx: callbackPidx });
            setConfirmedResult(verified);
            refreshDashboard();
            setLoading(false);
            return;
          } catch (verifyErr) {
            setError(verifyErr.message || 'Khalti verification failed. You can retry below.');
          }
        }
        if (callbackProvider === 'esewa' && callbackData) {
          try {
            const verified = await api.verifyPayment({ provider: 'esewa', data: callbackData });
            setConfirmedResult(verified);
            refreshDashboard();
            setLoading(false);
            return;
          } catch (verifyErr) {
            setError(verifyErr.message || 'eSewa verification failed. You can retry below.');
          }
        }
        if (callbackStatus === 'failed') {
          setError('Payment was cancelled or failed at the gateway. You can try again below.');
        }

        const data = await api.getPaymentBookingSummary(bookingId);
        setSummary(data);

        if (data.booking.payment_status === 'Paid' && data.latest_payment) {
          setConfirmedResult({
            verified: true,
            booking: data.booking,
            payment: data.latest_payment,
          });
        } else {
          const ps = data.payment_settings;
          if (ps.khalti_enabled) setSelectedProvider('khalti');
          else if (ps.esewa_enabled) setSelectedProvider('esewa');
          else if (ps.bank_qr_enabled) setSelectedProvider('bank_qr');
          else if (ps.stripe_enabled) setSelectedProvider('stripe');
          else if (ps.paypal_enabled) setSelectedProvider('paypal');
        }
      } catch (err) {
        setError(err.message || 'Unable to load payment details');
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [bookingId, callbackProvider, callbackPidx, callbackData, callbackStatus, refreshDashboard]);

  if (!bookingId) {
    return (
      <PublicLayout>
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="text-2xl font-bold text-slate-900">No Booking Selected</h1>
          <p className="text-sm text-slate-600">Please select a room and complete your booking details first.</p>
          <Link to="/booking" className="btn-primary inline-block px-5 py-2.5 rounded-lg text-sm font-medium">
            Go to Booking Page
          </Link>
        </div>
      </PublicLayout>
    );
  }

  if (loading) {
    return (
      <PublicLayout>
        <div className="max-w-5xl mx-auto px-4 py-12">
          <div className="h-80 bg-white border border-stone-200 rounded-xl animate-pulse" />
        </div>
      </PublicLayout>
    );
  }

  if (confirmedResult?.verified) {
    const b = confirmedResult.booking;
    const p = confirmedResult.payment;
    const earned = confirmedResult.loyalty?.total || 0;
    return (
      <PublicLayout>
        <div className="max-w-2xl mx-auto px-4 py-14">
          <div className="bg-white border border-stone-200 rounded-xl p-8 shadow-sm space-y-6 animate-scale-in">
            <div className="flex items-center gap-3 text-emerald-700">
              <CheckCircle2 className="w-9 h-9 shrink-0" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider">Payment Verified &amp; Instant Confirmation</p>
                <h1 className="text-2xl font-bold text-slate-900">Your Room Is Confirmed!</h1>
              </div>
            </div>

            {earned > 0 && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-center gap-2">
                <Coins className="w-5 h-5 shrink-0 text-amber-600" />
                <span>
                  You earned <strong>+{earned} loyalty credits</strong> from this verified payment!
                </span>
              </div>
            )}

            <div className="bg-stone-50 border border-stone-200 rounded-xl p-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Booking Reference</span>
                <span className="font-bold text-slate-900">{b.booking_reference}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <StatusBadge status={b.booking_status} />
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Transaction ID</span>
                <span className="font-mono text-xs text-slate-900">{p?.transaction_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Room</span>
                <span className="font-medium text-slate-900">{b.room_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Stay Dates</span>
                <span className="text-slate-900">{b.check_in_date} &rarr; {b.check_out_date}</span>
              </div>
              <div className="pt-2.5 border-t border-stone-200 flex justify-between text-base font-bold">
                <span>Total Paid</span>
                <span className="text-theme-primary">{formatCurrency(p?.amount ?? b.total_price)}</span>
              </div>
            </div>

            {b.qr_code && (
              <div className="text-center p-4 rounded-xl border border-stone-200 bg-white">
                <img src={b.qr_code} alt="Booking QR Code" className="w-40 h-40 mx-auto" />
                <p className="text-xs text-slate-500 mt-2">Present this QR pass at reception for express check-in.</p>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <a
                href={api.getInvoiceUrl(b.id)}
                target="_blank"
                rel="noreferrer"
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium"
              >
                <Download className="w-4 h-4" /> Download Invoice (PDF)
              </a>
              <Link
                to={customer ? '/account' : '/rooms'}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-medium border border-stone-300 text-slate-700 hover:bg-stone-50"
              >
                {customer ? 'Go to My Account' : 'Explore More Rooms'} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </PublicLayout>
    );
  }

  const booking = summary?.booking;
  const ps = summary?.payment_settings || {};
  const loyalty = summary?.loyalty || { balance: 0, maxPoints: 0, pointValue: 1 };

  const baseTotal = Number(booking?.base_total || booking?.total_price || 0);
  const couponDiscount = Number(appliedCoupon?.discount_amount || 0);
  const afterCouponTotal = Math.max(0, baseTotal - couponDiscount);
  const pointValue = Number(loyalty.pointValue || 1);
  const maxPointsRatio = baseTotal > 0 ? afterCouponTotal / baseTotal : 1;
  const effectiveMaxPoints = Math.max(0, Math.min(loyalty.maxPoints || 0, Math.floor((loyalty.maxPoints || 0) * maxPointsRatio)));
  const clampedRedeemPoints = Math.min(redeemPoints, effectiveMaxPoints);
  const loyaltyDiscount = Number((clampedRedeemPoints * pointValue).toFixed(2));
  const finalPayable = Math.max(1, Number((afterCouponTotal - loyaltyDiscount).toFixed(2)));

  const handleApplyCoupon = async () => {
    setCouponError('');
    if (!couponInput.trim()) return;
    try {
      const res = await api.applyCoupon(couponInput.trim(), baseTotal);
      setAppliedCoupon(res);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err.message);
    }
  };

  const handlePayNow = async (e) => {
    e.preventDefault();
    setError('');
    setProcessing(true);
    try {
      const res = await api.initiatePayment({
        booking_id: booking.id,
        provider: selectedProvider,
        coupon_code: appliedCoupon?.code || '',
        loyalty_points: clampedRedeemPoints,
        receipt_note: receiptNote,
      });

      if (res.provider === 'khalti' && res.payment_url) {
        window.location.href = res.payment_url;
        return;
      }

      if (res.provider === 'esewa' && res.form_url && res.fields) {
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = res.form_url;
        Object.entries(res.fields).forEach(([k, v]) => {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = k;
          input.value = String(v);
          form.appendChild(input);
        });
        document.body.appendChild(form);
        form.submit();
        return;
      }

      if (res.verified) {
        setConfirmedResult(res);
        refreshDashboard();
      }
    } catch (err) {
      setError(err.message || 'Payment initiation failed');
    } finally {
      setProcessing(false);
    }
  };

  const providers = [
    { id: 'khalti', label: 'Khalti Digital Wallet (Nepal)', enabled: Boolean(ps.khalti_enabled), note: ps.capabilities?.khalti_configured ? 'Live / Sandbox Ready' : 'Requires KHALTI_SECRET_KEY in .env' },
    { id: 'esewa', label: 'eSewa ePay v2 (Nepal)', enabled: Boolean(ps.esewa_enabled), note: 'HMAC-SHA256 Signed Gateway' },
    { id: 'bank_qr', label: 'QR / Direct Bank Transfer', enabled: Boolean(ps.bank_qr_enabled), note: 'Scan Hotel QR & enter reference ID' },
    { id: 'stripe', label: 'Stripe Card Payment', enabled: Boolean(ps.stripe_enabled), note: ps.capabilities?.stripe_configured ? 'Ready' : 'Requires STRIPE_SECRET_KEY' },
    { id: 'paypal', label: 'PayPal Checkout', enabled: Boolean(ps.paypal_enabled), note: ps.capabilities?.paypal_configured ? 'Ready' : 'Requires PayPal credentials' },
  ].filter((p) => p.enabled);

  return (
    <PublicLayout>
      <section className="bg-white border-b border-stone-200 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-theme-secondary mb-1">
            <ShieldCheck className="w-4 h-4" /> Secure Checkout &amp; Instant Confirmation
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Complete Your Payment</h1>
          <p className="text-sm text-slate-600 mt-1">
            Your reservation at {settings.hotel_name} is confirmed automatically upon verified payment—no manual admin waiting required.
          </p>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        {ps.banner_image && (
          <div className="mb-8 rounded-xl overflow-hidden border border-stone-200 max-h-52">
            <img src={ps.banner_image} alt="Payment Banner" className="w-full h-full object-cover" />
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {booking && (
          <div className="grid gap-8 lg:grid-cols-3">
            {/* Left: Payment Methods & Admin Custom Payment Media */}
            <form onSubmit={handlePayNow} className="lg:col-span-2 space-y-6">
              {/* Admin Uploaded Payment Image / QR & Instructions */}
              {(ps.payment_image || ps.qr_image || ps.instructions || ps.bank_details) && (
                <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Building className="w-4 h-4 text-theme-primary" /> Hotel Payment Instructions
                  </h2>
                  {ps.instructions && <p className="text-sm text-slate-600">{ps.instructions}</p>}
                  <div className="grid gap-4 sm:grid-cols-2 items-start">
                    {ps.payment_image && (
                      <div className="rounded-lg overflow-hidden border border-stone-200 bg-stone-50 p-2">
                        <img
                          src={ps.payment_image}
                          alt="Hotel Payment Graphic"
                          className="w-full max-h-60 object-contain rounded"
                        />
                      </div>
                    )}
                    {ps.qr_image && (
                      <div className="rounded-lg overflow-hidden border border-stone-200 bg-stone-50 p-3 text-center">
                        <img
                          src={ps.qr_image}
                          alt="Hotel Payment QR"
                          className="w-48 h-48 mx-auto object-contain rounded"
                        />
                        <p className="text-xs text-slate-500 mt-1.5">Official Payment QR Code</p>
                      </div>
                    )}
                  </div>
                  {ps.bank_details && (
                    <pre className="text-xs bg-stone-50 border border-stone-200 rounded-lg p-3.5 text-slate-700 whitespace-pre-wrap font-sans">
                      {ps.bank_details}
                    </pre>
                  )}
                  {ps.notice && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
                      {ps.notice}
                    </p>
                  )}
                </div>
              )}

              {/* Discounts: Coupon & Loyalty Credits */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
                <h2 className="text-base font-semibold text-slate-900">Discounts &amp; Loyalty Credits</h2>

                {/* Coupon */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Promo / Coupon Code
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="e.g. WELCOME10"
                        className="w-full pl-9 pr-3 py-2 border border-stone-300 rounded-lg text-sm uppercase"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-4 py-2 rounded-lg border border-stone-300 text-sm font-medium hover:bg-stone-50"
                    >
                      Apply
                    </button>
                  </div>
                  {couponError && <p className="text-xs text-red-600 mt-1">{couponError}</p>}
                  {appliedCoupon && (
                    <p className="text-xs text-emerald-700 mt-1">
                      Coupon <strong>{appliedCoupon.code}</strong> applied: -{formatCurrency(appliedCoupon.discount_amount)}
                    </p>
                  )}
                </div>

                {/* Loyalty Credits */}
                <div className="pt-4 border-t border-stone-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-slate-800 flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-theme-secondary" /> Redeem Loyalty Credits
                    </span>
                    {customer ? (
                      <span className="text-xs font-semibold text-theme-primary">
                        Balance: {loyalty.balance} pts (Max usable: {effectiveMaxPoints} pts)
                      </span>
                    ) : (
                      <Link to="/login" state={{ from: `/payment?bookingId=${booking.id}` }} className="text-xs text-theme-primary hover:underline">
                        Sign in to earn &amp; redeem loyalty credits
                      </Link>
                    )}
                  </div>
                  {customer && effectiveMaxPoints > 0 && (
                    <div className="space-y-2">
                      <input
                        type="range"
                        min={0}
                        max={effectiveMaxPoints}
                        value={clampedRedeemPoints}
                        onChange={(e) => setRedeemPoints(Number(e.target.value))}
                        className="w-full accent-[var(--color-primary)]"
                      />
                      <div className="flex justify-between text-xs text-slate-600">
                        <span>Redeeming: <strong>{clampedRedeemPoints} pts</strong></span>
                        <span>Discount: <strong>-{formatCurrency(loyaltyDiscount)}</strong></span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment Provider Selection */}
              <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-theme-primary" /> Choose Payment Method
                </h2>

                <div className="space-y-2.5">
                  {providers.map((p) => (
                    <label
                      key={p.id}
                      className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-colors ${selectedProvider === p.id
                          ? 'border-theme-primary bg-stone-50'
                          : 'border-stone-200 hover:bg-stone-50/50'
                        }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="provider"
                          value={p.id}
                          checked={selectedProvider === p.id}
                          onChange={() => setSelectedProvider(p.id)}
                        />
                        <div>
                          <p className="font-semibold text-sm text-slate-900">{p.label}</p>
                          <p className="text-xs text-slate-500">{p.note}</p>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>

                {selectedProvider === 'bank_qr' && (
                  <div className="pt-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Transfer Reference / Receipt Number
                    </label>
                    <input
                      type="text"
                      required
                      value={receiptNote}
                      onChange={(e) => setReceiptNote(e.target.value)}
                      placeholder="Enter your bank or QR payment reference ID"
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-lg text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={processing}
                  className="btn-primary w-full py-3 rounded-lg text-sm font-semibold"
                >
                  {processing ? 'Processing Payment...' : `Pay ${formatCurrency(finalPayable)} & Confirm Booking`}
                </button>
              </div>
            </form>

            {/* Right: Booking & Charge Summary */}
            <div>
              <div className="bg-white border border-stone-200 rounded-xl p-6 shadow-sm sticky top-24 space-y-4">
                <h2 className="text-lg font-semibold text-slate-900">Order Summary</h2>
                <div className="border border-stone-200 rounded-lg overflow-hidden">
                  <img
                    src={booking.room_image || '/images/room-classic.jpg'}
                    alt={booking.room_name}
                    className="w-full h-36 object-cover"
                  />
                  <div className="p-3 bg-stone-50">
                    <p className="font-semibold text-slate-900">{booking.room_name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ref: {booking.booking_reference} &middot; {booking.guest_name}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-sm border-t border-stone-200 pt-4">
                  <div className="flex justify-between text-slate-600">
                    <span>Dates</span>
                    <span className="font-medium text-slate-900">
                      {booking.check_in_date} &rarr; {booking.check_out_date}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Room Subtotal ({booking.number_of_nights} nights)</span>
                    <span>{formatCurrency(booking.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Tax ({summary.tax_percentage}%)</span>
                    <span>{formatCurrency(booking.tax_amount)}</span>
                  </div>
                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Coupon ({appliedCoupon.code})</span>
                      <span>-{formatCurrency(couponDiscount)}</span>
                    </div>
                  )}
                  {loyaltyDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Loyalty Credits ({clampedRedeemPoints} pts)</span>
                      <span>-{formatCurrency(loyaltyDiscount)}</span>
                    </div>
                  )}
                  <div className="pt-3 border-t border-stone-200 flex justify-between text-base font-bold text-slate-900">
                    <span>Final Payable</span>
                    <span className="text-theme-primary">{formatCurrency(finalPayable)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
