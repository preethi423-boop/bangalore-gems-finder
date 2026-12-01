// Server functions for single-device payment verification, free-user downgrade,
// search access enforcement, and admin device reset.

import { createServerFn } from '@tanstack/react-start';

export type EffectiveTier = 'admin' | 'paid' | 'free';

export interface DeviceAccessResult {
  effectiveTier: EffectiveTier;
  canSearch: boolean;
  isPaidAccount: boolean;
  deviceMismatch: boolean;
  registeredDeviceLabel: string | null;
}

/**
 * Verifies whether the authenticated user's current device matches their
 * payment-made device. If a paid user logs in on another device, returns
 * effectiveTier: 'free', canSearch: false, deviceMismatch: true.
 */
export const checkDeviceAccess = createServerFn({ method: 'POST' })
  .inputValidator(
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
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const db = supabaseAdmin as any;

    if (!data.accessToken) {
      return {
        effectiveTier: 'free',
        canSearch: false,
        isPaidAccount: false,
        deviceMismatch: false,
        registeredDeviceLabel: null,
      };
    }

    const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
    const user = authError ? null : userData?.user ?? null;

    if (!user) {
      return {
        effectiveTier: 'free',
        canSearch: false,
        isPaidAccount: false,
        deviceMismatch: false,
        registeredDeviceLabel: null,
      };
    }

    const { data: rpcResult, error } = await db.rpc('verify_device_access', {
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
 * Admin-only server function to clear a subscriber's registered device
 * (e.g., if a genuine user buys a new phone and contacts support).
 */
export const adminResetUserDevice = createServerFn({ method: 'POST' })
  .inputValidator((input: { accessToken: string; targetUserId: string }) => {
    if (!input?.accessToken || !input?.targetUserId) {
      throw new Error('accessToken and targetUserId are required.');
    }
    return input;
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const db = supabaseAdmin as any;

    const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
    const adminUser = authError ? null : userData?.user ?? null;

    if (!adminUser) {
      throw new Error('Unauthorized.');
    }

    const { data: isAdmin } = await db.rpc('is_admin_user', {
      p_uid: adminUser.id,
    });

    if (!isAdmin) {
      throw new Error('Admin access required.');
    }

    const { data: res, error } = await db.rpc('admin_reset_user_device', {
      p_target_user_id: data.targetUserId,
    });

    if (error) {
      throw new Error(error.message);
    }

    return res;
  });
