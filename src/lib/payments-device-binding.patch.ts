/**
 * Drop-in integration snippets for:
 * 1) src/components/SubscriptionPayments.tsx (client: attach deviceId & deviceLabel)
 * 2) src/lib/payments.functions.ts (server: persist deviceId on order & bind on payment verify)
 * 3) Your Places search server function (server: enforce assertCanSearchPlaces)
 */

// ---------------------------------------------------------------------------
// 1. In src/components/SubscriptionPayments.tsx (before calling startPayment & verifyPayment):
// ---------------------------------------------------------------------------
/*
import { getDeviceInfo } from '@/lib/device-id';

const { deviceId, deviceLabel } = await getDeviceInfo();

// Pass deviceId and deviceLabel into startPayment:
const order = await startPayment({
  data: {
    plan,
    promoCode: appliedPromoCode,
    deviceId,
    deviceLabel,
  },
});

// Inside Razorpay handler(response), pass deviceId & deviceLabel into verifyPayment:
await verifyPayment({
  data: {
    razorpay_order_id: response.razorpay_order_id,
    razorpay_payment_id: response.razorpay_payment_id,
    razorpay_signature: response.razorpay_signature,
    deviceId,
    deviceLabel,
  },
});
*/

// ---------------------------------------------------------------------------
// 2. In src/lib/payments.functions.ts:
//    a) In startPayment: save device_id & device_label on the payment_orders insert.
//    b) In verifyPayment (immediately after Razorpay signature is verified and
//       complete_payment_order succeeds): call bindPaymentDeviceForUser(...)
// ---------------------------------------------------------------------------
/*
const { bindPaymentDeviceForUser } = await import('@/lib/device-access.server');

// After Razorpay signature verification & complete_payment_order:
await bindPaymentDeviceForUser({
  userId: user.id,
  deviceId: data.deviceId,
  deviceLabel: data.deviceLabel,
  orderId: data.razorpay_order_id,
});
*/

// ---------------------------------------------------------------------------
// 3. In your Google Places / location search server function (e.g. src/lib/places.functions.ts):
//    Block API calls directly on the server whenever effectiveTier === 'free'
//    (including paid users signed in on a non-payment device).
// ---------------------------------------------------------------------------
/*
const { assertCanSearchPlaces } = await import('@/lib/device-access.server');

// At the start of your searchPlaces handler:
await assertCanSearchPlaces({
  accessToken: data.accessToken,
  deviceId: data.deviceId,
  deviceLabel: data.deviceLabel,
});
*/
