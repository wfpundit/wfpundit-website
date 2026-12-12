import { json } from "../_auth.js";
import { myHapprAdmin, getMyHapprAccessToken, fetchMyHapprResource } from "./_shared.js";

export async function onRequestGet({ request, env }) {
  if (!(await myHapprAdmin(request, env))) {
    return json({ success: false, error: "Administrator access required." }, 403);
  }

  const auth = await getMyHapprAccessToken(env);
  if (!auth.ok) {
    return json({
      success: false,
      connected: auth.status !== 409 && !auth.reauthorizationRequired,
      reauthorizationRequired: Boolean(auth.reauthorizationRequired),
      error: auth.error
    }, auth.status);
  }

  const results = await Promise.allSettled([
    fetchMyHapprResource(auth.accessToken, "/userinfo"),
    fetchMyHapprResource(auth.accessToken, "/transactions?limit=20"),
    fetchMyHapprResource(auth.accessToken, "/notifications?limit=20")
  ]);

  const value = (result) => result.status === "fulfilled" ? result.value : null;
  const errors = results.map((result, index) => result.status === "rejected"
    ? ["profile", "transactions", "notifications"][index] + ": " + String(result.reason?.message || "Request failed")
    : null).filter(Boolean);

  if (results.every(result => result.status === "rejected")) {
    return json({
      success: false,
      connected: true,
      error: "The MyHappr connection is active, but its data endpoints could not be reached.",
      details: errors
    }, 502);
  }

  const profileResponse = value(results[0]);
  const transactionResponse = value(results[1]);
  const notificationResponse = value(results[2]);

  return json({
    success: true,
    connected: true,
    refreshed: true,
    profile: profileResponse?.data || profileResponse?.user || profileResponse || null,
    transactions: Array.isArray(transactionResponse?.data) ? transactionResponse.data : [],
    transactionMeta: transactionResponse?.meta || null,
    notifications: Array.isArray(notificationResponse?.data) ? notificationResponse.data : [],
    notificationMeta: notificationResponse?.meta || null,
    partialErrors: errors
  });
}
