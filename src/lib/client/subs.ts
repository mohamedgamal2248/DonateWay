import type { PiSubscription, PiSubscriptionApi } from "@/lib/client/pi-types";

// Browser side of weekly giving: thin wrappers over Pi.SmartContract.Subscription (Pi Testnet v1).
export const ONE_PI = 10_000_000;
export const WEEK = 604_800;

export const subApi = (): PiSubscriptionApi => {
  const s = window.Pi?.SmartContract;
  if (!s) throw new Error("subscriptions_unavailable");
  return s.Subscription;
};

export const stroops = (pi: number) => String(Math.round(pi * ONE_PI));

// How many renewals one approval can cover: "just under 180 days" divided by the period (25 for weekly).
export const periodsFor = (periodSecs: number) => String(Math.max(1, Math.floor((180 * 86400 - 1) / periodSecs)));

// A submit resolves when the transaction is sent, not confirmed: poll until Pi says SUCCESS or FAILED.
export async function waitForTx(hash: string): Promise<"SUCCESS" | "FAILED" | "PENDING"> {
  const sc = window.Pi?.SmartContract;
  if (!sc) throw new Error("subscriptions_unavailable");
  for (let i = 0; i < 4; i++) {
    const { status } = await sc.pollTransaction(hash);
    if (status === "SUCCESS" || status === "FAILED") return status;
  }
  return "PENDING";
}

export async function ownAddress(saved: string | null): Promise<string | null> {
  try {
    const w = await window.Pi?.Wallet?.getUserWalletAddresses?.();
    const a = w?.wallets?.[0]?.publicKey;
    if (a && /^G[A-Z2-7]{55}$/.test(a)) return a;
  } catch {}
  return saved && /^G[A-Z2-7]{55}$/.test(saved) ? saved : null;
}

export const subscriptionFor = (list: PiSubscription[], serviceId: string) =>
  list.filter((s) => String(s.service_id) === String(serviceId)).sort((a, b) => Number(b.created_at) - Number(a.created_at))[0];
