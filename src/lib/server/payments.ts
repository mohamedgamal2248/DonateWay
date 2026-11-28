import "server-only";
import { approveDonation, cancelDonation, completeDonation, resolveIncomplete } from "./donations";

// Pi payment callbacks. Every payment the app takes is a donation (user -> app wallet); the app never pays users.
export async function approveAny(paymentId: string, uid: string) {
  return approveDonation(paymentId, uid);
}
export async function completeAny(paymentId: string, txid: string, uid: string) {
  return completeDonation(paymentId, txid, uid);
}
export async function cancelAny(paymentId: string, uid: string) {
  return cancelDonation(paymentId, uid);
}
export async function incompleteAny(paymentId: string, uid: string) {
  return resolveIncomplete(paymentId, uid);
}
