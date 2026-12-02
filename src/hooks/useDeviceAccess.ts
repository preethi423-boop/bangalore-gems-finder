import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useAuth } from '@/hooks/useAuth';
import { getDeviceInfo } from '@/lib/device-id';
import { checkDeviceAccess, type DeviceAccessResult } from '@/lib/device-access.functions';

const DEFAULT_FREE_ACCESS: DeviceAccessResult = {
  effectiveTier: 'free',
  canSearch: false,
  isPaidAccount: false,
  deviceMismatch: false,
  registeredDeviceLabel: null,
};

export function useDeviceAccess() {
  const { session } = useAuth();
  const checkAccess = useServerFn(checkDeviceAccess);
  const accessToken = session?.access_token ?? '';
  const userId = session?.user?.id ?? '';

  const query = useQuery<DeviceAccessResult>({
    queryKey: ['device-access', userId],
    enabled: Boolean(accessToken && userId),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { deviceId, deviceLabel } = await getDeviceInfo();
      return checkAccess({
        data: {
          accessToken,
          deviceId,
          deviceLabel,
        },
      });
    },
  });

  return {
    ...(query.data ?? DEFAULT_FREE_ACCESS),
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
