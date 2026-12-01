// Server-only helpers for single-device payment binding and place-search enforcement.
// Keep these in a .server.ts module so supabaseAdmin never leaks into the client bundle.

import { supabaseAdmin } from '@/integrations/supabase/client.server';
import type { DeviceAccessResult, EffectiveTier } from './device-access.functions';

async function getVerifiedUserFromAccessToken(accessToken: string) {
  if (!accessToken) {
    return null;
  }
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data?.user) {
    return null;
  }
  return data.user;
}

/**
 * Server-side guard to call inside your Google Places / location search server function.
 * Prevents bypassing the UI search lock from DevTools or direct API calls.
 */
export async function assertCanSearchPlaces(params: {
  accessToken: string;
  deviceId: string;
  deviceLabel?: string;
}): Promise<DeviceAccessResult> {
  const user = await getVerifiedUserFromAccessToken(params.accessToken);
  if (!user) {
    throw new Error('AUTH_REQUIRED: Please sign in with Google to search places.');
  }

  const db = supabaseAdmin as any;
  const { data: rpcResult, error } = await db.rpc('verify_device_access', {
    p_user_id: user.id,
    p_device_id: params.deviceId?.trim() ?? '',
    p_device_label: params.deviceLabel?.trim() ?? null,
  });

  if (error || !rpcResult) {
    throw new Error(error?.message || 'Unable to verify device subscription access.');
  }

  const result: DeviceAccessResult = {
    effectiveTier: (rpcResult.effective_tier ?? 'free') as EffectiveTier,
    canSearch: Boolean(rpcResult.can_search),
    isPaidAccount: Boolean(rpcResult.is_paid_account),
    deviceMismatch: Boolean(rpcResult.device_mismatch),
    registeredDeviceLabel: rpcResult.registered_device_label ?? null,
  };

  if (!result.canSearch) {
    if (result.deviceMismatch) {
      throw new Error(
        'DEVICE_MISMATCH_FREE_USER: Your paid plan is bound to another payment device. You are in Free mode on this device and location/place search is restricted.',
      );
    }
    throw new Error(
      'FREE_USER_SEARCH_RESTRICTED: Location and place search requires an active subscription on this device.',
    );
  }

  return result;
}

/**
 * Call immediately after Razorpay signature verification succeeds in payments.functions.ts
 * to lock the subscription to the device that made the payment.
 */
export async function bindPaymentDeviceForUser(params: {
  userId: string;
  deviceId: string;
  deviceLabel?: string;
  orderId?: string;
}) {
  const db = supabaseAdmin as any;
  const { data, error } = await db.rpc('bind_payment_device', {
    p_user_id: params.userId,
    p_device_id: params.deviceId,
    p_device_label: params.deviceLabel ?? null,
    p_order_id: params.orderId ?? null,
  });

  if (error) {
    throw new Error(`Failed to bind payment device: ${error.message}`);
  }
  return data;
}
