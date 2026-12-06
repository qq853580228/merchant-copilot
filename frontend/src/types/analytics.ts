/** 经营分析看板数据结构，与后端 dto 对齐 */

export interface SalesSummary {
  salesAmount: number;
  profit: number;
  orderCount: number;
  avgOrderValue: number;
  storeCount: number;
  productCount: number;
  prevSalesAmount: number;
  prevProfit: number;
  prevOrderCount: number;
  /** 环比增长率（%），null 表示上期为 0 无法计算 */
  salesGrowth: number | null;
  profitGrowth: number | null;
  orderGrowth: number | null;
}

export interface TrendPoint {
  date: string;
  salesAmount: number;
  profit: number;
  orderCount: number;
}

export interface StoreRankingItem {
  storeId: number;
  storeName: string;
  region: string;
  salesAmount: number;
  profit: number;
  orderCount: number;
}

export interface ProductRankingItem {
  productId: number;
  productName: string;
  category: string;
  salesQuantity: number;
  salesAmount: number;
  profit: number;
}

export interface RegionItem {
  region: string;
  salesAmount: number;
  profit: number;
}
