import { http, unwrap } from './http';
import { API_PATH, REQUEST_KEY } from '@/constants/api';
import type {
  ProductRankingItem,
  RegionItem,
  SalesSummary,
  StoreRankingItem,
  TrendPoint,
} from '@/types/analytics';

export function fetchSalesSummary(days: number, signal?: AbortSignal): Promise<SalesSummary> {
  return http
    .get<SalesSummary>(API_PATH.analyticsSummary(days), {
      requestKey: REQUEST_KEY.analyticsSummary,
      signal,
    })
    .then(unwrap);
}

export function fetchSalesTrend(days: number, signal?: AbortSignal): Promise<TrendPoint[]> {
  return http
    .get<TrendPoint[]>(API_PATH.analyticsTrend(days), {
      requestKey: REQUEST_KEY.analyticsTrend,
      signal,
    })
    .then(unwrap);
}

export function fetchStoreRanking(
  days: number,
  limit: number,
  signal?: AbortSignal,
): Promise<StoreRankingItem[]> {
  return http
    .get<StoreRankingItem[]>(API_PATH.analyticsStores(days, limit), {
      requestKey: REQUEST_KEY.analyticsStores,
      signal,
    })
    .then(unwrap);
}

export function fetchProductRanking(
  days: number,
  limit: number,
  signal?: AbortSignal,
): Promise<ProductRankingItem[]> {
  return http
    .get<ProductRankingItem[]>(API_PATH.analyticsProducts(days, limit), {
      requestKey: REQUEST_KEY.analyticsProducts,
      signal,
    })
    .then(unwrap);
}

export function fetchRegionStats(days: number, signal?: AbortSignal): Promise<RegionItem[]> {
  return http
    .get<RegionItem[]>(API_PATH.analyticsRegions(days), {
      requestKey: REQUEST_KEY.analyticsRegions,
      signal,
    })
    .then(unwrap);
}
