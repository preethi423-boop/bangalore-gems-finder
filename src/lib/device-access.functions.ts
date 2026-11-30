// Server functions for single-device payment verification, free-user downgrade,
// search access enforcement, and admin device reset.

import { createServerFn } from '@tanstack/react-start';
import { supabaseAdmin } from '@/lib/supabase-admin';

export type EffectiveTier = 'admin' | 'paid' | 'free';

export interface DeviceAccessResult {
  effectiveTier: EffectiveTier;
  canSearch: boolean;
  isPaidAccount: boolean;
  deviceMismatch: boolean;
  registeredDeviceLabel: string | null;
}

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
 * Verifies whether the authenticated user's current device matches their
 * payment-made device. If a paid user logs in on another device, returns
 * effectiveTier: 'free', canSearch: false, deviceMismatch: true.
 */
export const checkDeviceAccess = createServerFn({ method: 'POST' })
  .validator(
    (input: { accessToken: string; deviceId: string; deviceLabel?: string }) => {
      if (!input || typeof input.accessToken !== 'string') {
        throw new Error('Missing authentication token.');
      }
      return {
        accessToken: input.accessToken,
        deviceId: typeof input.deviceId === 'string' ? input.deviceId.trim() : '',
        deviceLabel: typeof input.deviceLabel === 'string' ? input.deviceLabel.trim() : undefined,
      };
    },
  )
  .handler(async ({ data }): Promise<DeviceAccessResult> => {
    const user = await getVerifiedUserFromAccessToken(data.accessToken);
    if (!user) {
      return {
        effectiveTier: 'free',
        canSearch: false,
        isPaidAccount: false,
        deviceMismatch: false,
        registeredDeviceLabel: null,
      };
    }

    const { data: rpcResult, error } = await supabaseAdmin.rpc('verify_device_access', {
      p_user_id: user.id,
      p_device_id: data.deviceId,
      p_device_label: data.deviceLabel ?? null,
    });

    if (error || !rpcResult) {
      throw new Error(error?.message || 'Failed to verify device access.');
    }

    return {
      effectiveTier: (rpcResult.effective_tier ?? 'free') as EffectiveTier,
      canSearch: Boolean(rpcResult.can_search),
      isPaidAccount: Boolean(rpcResult.is_paid_account),
      deviceMismatch: Boolean(rpcResult.device_mismatch),
      registeredDeviceLabel: rpcResult.registered_device_label ?? null,
    };
  });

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

  const { data: rpcResult, error } = await supabaseAdmin.rpc('verify_device_access', {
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
  const { data, error } = await supabaseAdmin.rpc('bind_payment_device', {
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

/**
 * Admin-only server function to clear a subscriber's registered device
 * (e.g., if a genuine user buys a new phone and contacts support).
 */
export const adminResetUserDevice = createServerFn({ method: 'POST' })
  .validator((input: { accessToken: string; targetUserId: string }) => {
    if (!input?.accessToken || !input?.targetUserId) {
      throw new Error('accessToken and targetUserId are required.');
    }
    return input;
  })
  .handler(async ({ data }) => {
    const adminUser = await getVerifiedUserFromAccessToken(data.accessToken);
    if (!adminUser) {
      throw new Error('Unauthorized.');
    }

    const { data: adminProfile } = await supabaseAdmin
      .from('profiles')
      .select('is_admin')
      .eq('id', adminUser.id)
      .single();

    if (!adminProfile?.is_admin) {
      throw new Error('Admin access required.');
    }

    const { data: res, error } = await supabaseAdmin.rpc('admin_reset_user_device', {
      p_target_user_id: data.targetUserId,
    });

    if (error) {
      throw new Error(error.message);
    }

    return res;
  });
