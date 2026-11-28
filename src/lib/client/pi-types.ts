export type PiAuthResult = { accessToken: string; user: { uid: string; username: string } };

export type PiPaymentDTO = {
  identifier: string;
  amount: number;
  metadata: Record<string, unknown>;
  transaction: null | { txid: string };
};

export type PiCallbacks = {
  onReadyForServerApproval: (paymentId: string) => void;
  onReadyForServerCompletion: (paymentId: string, txid: string) => void;
  onCancel: (paymentId: string) => void;
  onError: (error: Error, payment?: PiPaymentDTO) => void;
};

// Pi Subscription smart contract (Testnet v1). Amounts and ids are strings; prices are in stroops (1 Pi = 10,000,000).
export type PiTxSubmitted = { hash: string; status?: string };
export type PiService = { service_id: string; name: string; price: string; period_secs: string; is_active: boolean };
export type PiSubscription = { sub_id: string; subscriber: string; service_id: string; auto_renew: boolean; service_end_ts: string; next_charge_ts: string; created_at: string };
export type PiSubscriptionApi = {
  subscribe: (subscriber: string, serviceId: string, autoRenew: boolean, periods: string) => Promise<PiTxSubmitted>;
  cancel: (subscriber: string, subscriptionId: string) => Promise<PiTxSubmitted>;
  extendSubscription: (subscriber: string, subscriptionId: string, periods: string) => Promise<PiTxSubmitted>;
  registerService: (merchant: string, name: string, price: string, periodSeconds: string, trialPeriodSeconds: string, approvePeriods: string) => Promise<PiTxSubmitted>;
  process: (merchant: string, serviceId: string, offset: number | string, limit: number | string, options?: { mode: "simulate" | "submit" }) => Promise<PiTxSubmitted | { charged: number; failed: number; skipped: number; total: number }>;
  getMerchantServices: (merchant: string) => Promise<PiService[]>;
  getMerchantSubscriptions: (merchant: string, serviceId: string) => Promise<PiSubscription[]>;
  getSubscriberSubscriptions: (subscriber: string) => Promise<PiSubscription[]>;
};

export type PiSDK = {
  SmartContract?: { Subscription: PiSubscriptionApi; pollTransaction: (hash: string) => Promise<{ status: "SUCCESS" | "FAILED" | "NOT_FOUND" }> };
  init: (opts: { version: string; sandbox?: boolean }) => Promise<void> | void;
  authenticate: (scopes: string[], onIncompletePaymentFound: (p: PiPaymentDTO) => void) => Promise<PiAuthResult>;
  createPayment: (data: { amount: number; memo: string; metadata: Record<string, unknown> }, cb: PiCallbacks) => void;
  openShareDialog?: (title: string, message: string) => void;
  openUrlInSystemBrowser?: (url: string) => Promise<void>;
  Wallet?: {
    getUserMigratedWalletAddresses?: () => Promise<{ wallets: { publicKey: string }[] }>;
    getUserWalletAddresses?: () => Promise<{ wallets: { publicKey: string }[] }>;
  };
  Ads?: {
    showAd: (type: "interstitial" | "rewarded") => Promise<{ result: string; adId?: string }>;
    isAdReady: (type: "interstitial" | "rewarded") => Promise<{ ready: boolean }>;
  };
};

declare global {
  interface Window {
    Pi?: PiSDK;
  }
}
