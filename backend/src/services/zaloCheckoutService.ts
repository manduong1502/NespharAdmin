import crypto from "node:crypto";
import { db, logAudit, nowIsoLocal } from "../db/database";
import { getPaymentConfig } from "./alertService";

export interface ZaloCreateOrderItem {
  id: string;
  amount: number;
}

export interface ZaloCheckoutCreatePayload {
  amount: number;
  desc: string;
  item: ZaloCreateOrderItem[];
  extradata: string;
  method?: string;
  mac: string;
}

function hmacSha256Hex(privateKey: string, data: string): string {
  return crypto.createHmac("sha256", privateKey).update(data, "utf8").digest("hex");
}

function safeTimingEqualHex(a: string, b: string): boolean {
  const cleanA = String(a || "").trim().toLowerCase();
  const cleanB = String(b || "").trim().toLowerCase();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, "utf8"), Buffer.from(cleanB, "utf8"));
}

export function getZaloCheckoutCredentials(): {
  appId: string;
  privateKey: string;
  enabled: boolean;
} {
  const cfg = getPaymentConfig();
  const appId = (cfg.zaloMiniAppId || process.env.ZALO_MINI_APP_ID || "1283290697529026891").trim();
  const privateKey = (
    cfg.zaloCheckoutPrivateKey ||
    process.env.ZALO_CHECKOUT_PRIVATE_KEY ||
    ""
  ).trim();
  return {
    appId,
    privateKey,
    enabled: Boolean(privateKey),
  };
}

/**
 * Build exact Zalo Checkout SDK `createOrder` payload + HMAC-SHA256 `mac`.
 * Official formula (docs.zaloplatforms.com/docs/MA/checkoutSdk/apis/createOrder):
 * Keys sorted ascending: amount, desc, extradata, item (and method if provided).
 * `extradata` and `method` are JSON strings; `item` is JSON.stringify(item) inside dataMac.
 */
export function buildZaloCreateOrderPayload(params: {
  orderId: string;
  orderCode: string;
  totalAmount: number;
  items: Array<{ sku: string; lineTotal: number }>;
  methodId?: string;
}): { enabled: boolean; appId: string; payload: ZaloCheckoutCreatePayload | null } {
  const { appId, privateKey, enabled } = getZaloCheckoutCredentials();
  if (!enabled) {
    return { enabled: false, appId, payload: null };
  }

  const amount = Math.max(0, Math.round(Number(params.totalAmount || 0)));
  const rawLineSum = params.items.reduce(
    (acc, it) => acc + Math.max(0, Math.round(it.lineTotal)),
    0
  );
  const item: ZaloCreateOrderItem[] =
    rawLineSum === amount && params.items.length > 0
      ? params.items.map((it) => ({
          id: String(it.sku || "SP"),
          amount: Math.max(0, Math.round(it.lineTotal)),
        }))
      : [
          {
            id: String(params.orderCode),
            amount,
          },
        ];

  const desc = `Thanh toan don hang #${params.orderCode} tai Duoc Pham NESPHAR`;
  const extradata = JSON.stringify({
    myTransactionId: params.orderId,
    orderCode: params.orderCode,
    storeName: "Dược Phẩm NESPHAR",
    storeId: "NESPHAR",
  });

  const macParams: Record<string, unknown> = {
    amount,
    desc,
    extradata,
    item,
  };

  let methodJson: string | undefined;
  if (params.methodId) {
    methodJson = JSON.stringify({ id: params.methodId, isCustom: false });
    macParams.method = methodJson;
  }

  const dataMac = Object.keys(macParams)
    .sort()
    .map((key) => {
      const val = macParams[key];
      return `${key}=${typeof val === "object" ? JSON.stringify(val) : String(val)}`;
    })
    .join("&");

  const mac = hmacSha256Hex(privateKey, dataMac);

  const payload: ZaloCheckoutCreatePayload = {
    amount,
    desc,
    item,
    extradata,
    ...(methodJson ? { method: methodJson } : {}),
    mac,
  };

  return {
    enabled: true,
    appId,
    payload,
  };
}

/**
 * Verify `notify` webhook from Zalo Checkout SDK Server (for COD / BANK).
 * Official formula: data = "appId={appId}&orderId={orderId}&method={method}"
 */
export function verifyZaloNotifyMac(
  data: Record<string, unknown>,
  providedMac: string
): boolean {
  const { privateKey, enabled } = getZaloCheckoutCredentials();
  if (!enabled) return false;
  const appId = String(data.appId ?? "");
  const orderId = String(data.orderId ?? "");
  const method = String(data.method ?? "");
  const raw = `appId=${appId}&orderId=${orderId}&method=${method}`;
  const expected = hmacSha256Hex(privateKey, raw);
  return safeTimingEqualHex(providedMac, expected);
}

/**
 * Verify `callback` webhook from Zalo Checkout SDK Server.
 * Official formula:
 * dataForMac = "appId={appId}&amount={amount}&description={description}&orderId={orderId}&message={message}&resultCode={resultCode}&transId={transId}"
 * overallMac = sorted keys joined with "&"
 */
export function verifyZaloCallbackMac(
  data: Record<string, unknown>,
  providedMac?: string,
  providedOverallMac?: string
): boolean {
  const { privateKey, enabled } = getZaloCheckoutCredentials();
  if (!enabled) return false;

  if (providedOverallMac) {
    const overallRaw = Object.keys(data)
      .sort()
      .map((k) => `${k}=${String(data[k] ?? "")}`)
      .join("&");
    const expectedOverall = hmacSha256Hex(privateKey, overallRaw);
    if (safeTimingEqualHex(providedOverallMac, expectedOverall)) {
      return true;
    }
  }

  if (providedMac) {
    const dataForMac = `appId=${String(data.appId ?? "")}&amount=${String(
      data.amount ?? ""
    )}&description=${String(data.description ?? "")}&orderId=${String(
      data.orderId ?? ""
    )}&message=${String(data.message ?? "")}&resultCode=${String(
      data.resultCode ?? ""
    )}&transId=${String(data.transId ?? "")}`;
    const expectedMac = hmacSha256Hex(privateKey, dataForMac);
    if (safeTimingEqualHex(providedMac, expectedMac)) {
      return true;
    }
  }

  return false;
}

/**
 * Actively push order payment status (`1`: Thành công, `-1`: Thất bại, `2`: Đã hoàn tiền)
 * to Zalo Checkout SDK `updateOrderStatus` endpoint (`cod-callback-payment` / `bank-callback-payment`).
 * Official formula:
 * data = "appId={appId}&orderId={orderId}&resultCode={resultCode}&privateKey={privateKey}"
 * mac = HMAC("HmacSHA256", privateKey, data)
 */
export async function pushZaloUpdateOrderStatus(params: {
  localOrderId?: string;
  orderCode?: string;
  zmpOrderId: string;
  method?: string;
  resultCode: 1 | -1 | 2;
  triggerSource: string;
}): Promise<{ ok: boolean; err?: number; msg?: string }> {
  const cleanZmpOrderId = String(params.zmpOrderId || "").trim();
  if (!cleanZmpOrderId) {
    return { ok: false, msg: "missing_zmp_order_id" };
  }

  const { appId, privateKey, enabled } = getZaloCheckoutCredentials();
  if (!enabled) {
    return { ok: false, msg: "missing_private_key" };
  }

  const upperMethod = String(params.method || "COD").toUpperCase();
  let callbackPath = "cod-callback-payment";
  if (upperMethod.startsWith("BANK")) {
    callbackPath = "bank-callback-payment";
  }

  const endpoint = `https://payment-mini.zalo.me/api/transaction/${encodeURIComponent(
    appId
  )}/${callbackPath}`;
  const dataForMac = `appId=${appId}&orderId=${cleanZmpOrderId}&resultCode=${params.resultCode}&privateKey=${privateKey}`;
  const mac = hmacSha256Hex(privateKey, dataForMac);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        appId,
        orderId: cleanZmpOrderId,
        resultCode: params.resultCode,
        mac,
      }),
    });

    const json = (await resp.json().catch(() => ({}))) as {
      err?: number;
      error?: number;
      msg?: string;
    };
    const errCode = typeof json.err === "number" ? json.err : json.error;

    if (params.localOrderId) {
      db.prepare(
        `UPDATE orders SET zmp_result_code = ?, updated_at = ? WHERE id = ?`
      ).run(params.resultCode, nowIsoLocal(), params.localOrderId);
    }

    logAudit({
      actorId: "zalo-checkout-sdk",
      actorName: "Zalo Checkout SDK Sync",
      actorRole: "SYSTEM",
      action: "ZALO_UPDATE_ORDER_STATUS",
      entityType: "order",
      entityId: params.localOrderId || cleanZmpOrderId,
      summary: `Đồng bộ trạng thái Checkout SDK đơn #${
        params.orderCode || cleanZmpOrderId
      } -> resultCode=${params.resultCode} (${
        params.resultCode === 1
          ? "Thành công"
          : params.resultCode === 2
            ? "Đã hoàn tiền"
            : "Thất bại"
      }) từ [${params.triggerSource}] => Zalo phản hồi err=${String(errCode ?? "N/A")} (${
        json.msg || resp.status
      })`,
      diff: {
        zmpOrderId: cleanZmpOrderId,
        endpoint,
        resultCode: params.resultCode,
        zaloResponse: json,
      },
    });

    return {
      ok: resp.ok && (errCode === 0 || errCode === undefined),
      err: errCode,
      msg: json.msg,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Lỗi gọi Zalo updateOrderStatus";
    logAudit({
      actorId: "zalo-checkout-sdk",
      actorName: "Zalo Checkout SDK Sync",
      actorRole: "SYSTEM",
      action: "ZALO_UPDATE_ORDER_STATUS_ERROR",
      entityType: "order",
      entityId: params.localOrderId || cleanZmpOrderId,
      summary: `Lỗi kết nối Zalo updateOrderStatus cho zmpOrderId=${cleanZmpOrderId}: ${errMsg}`,
      diff: { zmpOrderId: cleanZmpOrderId, resultCode: params.resultCode, error: errMsg },
    });
    return { ok: false, msg: errMsg };
  } finally {
    clearTimeout(timer);
  }
}
