import crypto from "node:crypto";
import { Request, Router } from "express";
import { db, logAudit, nowIsoLocal, revertOrderLoyaltyIfNeeded } from "../db/database";
import { createRateLimiter } from "../middleware/securityShield";
import {
  dispatchOperationalAlert,
  getPaymentConfig,
} from "../services/alertService";
import {
  BatchAllocation,
  restoreBatchesFromOrder,
} from "../services/inventoryService";
import {
  getZaloCheckoutCredentials,
  verifyZaloCallbackMac,
  verifyZaloNotifyMac,
} from "../services/zaloCheckoutService";

export const webhookRouter = Router();

const webhookLimiter = createRateLimiter({
  prefix: "webhook-payment",
  windowMs: 60_000,
  maxRequests: 60,
  errorMessage: "Too many webhook requests.",
});

function extractIncomingToken(req: Request): string {
  const auth = String(req.headers.authorization || "").trim();
  if (auth.toLowerCase().startsWith("apikey ")) {
    return auth.slice(7).trim();
  }
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return String(
    req.headers["secure-token"] || req.headers["x-webhook-secret"] || ""
  ).trim();
}

function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function reconcileBankTransfer(params: {
  amount: number;
  content: string;
  referenceCode: string;
  sourceIp?: string;
}): { matched: boolean; orderCode?: string; status?: string; reason?: string } {
  const cfg = getPaymentConfig();
  const memo = String(params.content || "");
  const amount = Math.round(Number(params.amount || 0));

  if (amount <= 0 || !memo) {
    return { matched: false, reason: "invalid_amount_or_memo" };
  }

  // Extract 9-12 digit NESPHAR order code (e.g. 00001462201) from bank transfer description
  const codeMatch = memo.match(/\b(\d{9,12})\b/);
  if (!codeMatch) {
    return { matched: false, reason: "no_order_code_in_memo" };
  }

  const candidateCode = codeMatch[1];
  const order = db
    .prepare(`SELECT * FROM orders WHERE code = ?`)
    .get(candidateCode) as Record<string, unknown> | undefined;

  if (!order) {
    return { matched: false, orderCode: candidateCode, reason: "order_not_found" };
  }
  if (String(order.payment_status) === "paid") {
    return { matched: true, orderCode: candidateCode, status: "already_paid" };
  }
  if (String(order.status) === "cancelled") {
    return { matched: false, orderCode: candidateCode, reason: "order_cancelled" };
  }

  const expectedTotal = Number(order.total_amount);
  if (amount < expectedTotal) {
    logAudit({
      actorId: "vietqr-webhook",
      actorName: "Cổng đối soát Ngân hàng",
      actorRole: "SYSTEM_WEBHOOK",
      action: "PAYMENT_AMOUNT_SHORTFALL",
      entityType: "order",
      entityId: String(order.id),
      summary: `Nhận chuyển khoản ${amount.toLocaleString("vi-VN")}đ cho đơn #${candidateCode} nhưng thiếu so với tổng đơn ${expectedTotal.toLocaleString("vi-VN")}đ (Mã GD: ${params.referenceCode})`,
      diff: { receivedAmount: amount, expectedTotal, referenceCode: params.referenceCode },
      ipAddress: params.sourceIp,
    });
    return { matched: false, orderCode: candidateCode, reason: "underpaid" };
  }

  const nextStatus =
    cfg.autoConfirmOnPaid && String(order.status) === "pending"
      ? "confirmed"
      : String(order.status);
  const ts = nowIsoLocal();

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE orders
       SET payment_status = 'paid',
           status = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(nextStatus, ts, String(order.id));

    db.prepare(
      `INSERT INTO notifications (id, customer_id, type, title, body, target_link, is_read, created_at)
       VALUES (?, ?, 'order', ?, ?, '/orders', 0, ?)`
    ).run(
      `noti-${Date.now()}`,
      String(order.customer_id),
      `Đã nhận thanh toán VietQR đơn #${candidateCode}`,
      `Hệ thống NESPHAR đã nhận ${amount.toLocaleString(
        "vi-VN"
      )}đ qua VietQR và chuyển đơn hàng sang khâu xuất lô FEFO.`,
      ts
    );

    logAudit({
      actorId: "vietqr-webhook",
      actorName: "VietQR Auto-Webhook",
      actorRole: "SYSTEM_WEBHOOK",
      action: "AUTO_PAYMENT_CONFIRMED",
      entityType: "order",
      entityId: String(order.id),
      summary: `Tự động gạch nợ VietQR đơn #${candidateCode} (+${amount.toLocaleString(
        "vi-VN"
      )}đ · Mã GD: ${params.referenceCode || "BANK"})`,
      diff: {
        paymentStatus: { from: order.payment_status, to: "paid" },
        status: { from: order.status, to: nextStatus },
        referenceCode: params.referenceCode,
      },
      ipAddress: params.sourceIp,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  dispatchOperationalAlert(
    "PAYMENT_CONFIRMED",
    [
      `[ĐÃ NHẬN TIỀN VIETQR] Đơn #${candidateCode}`,
      `Khách hàng: ${order.customer_name}`,
      `Số tiền nhận: ${amount.toLocaleString("vi-VN")}đ`,
      `Mã GD ngân hàng: ${params.referenceCode || "N/A"}`,
      `Trạng thái đơn: ${nextStatus === "confirmed" ? "Đã tự động xác nhận" : nextStatus}`,
    ],
    {
      orderId: order.id,
      orderCode: candidateCode,
      amount,
      referenceCode: params.referenceCode,
    }
  );

  return { matched: true, orderCode: candidateCode, status: "paid" };
}

/**
 * POST /api/v1/webhooks/payment
 * Supports both SePay (single object) and Casso (`data: [...]` array) payloads.
 */
webhookRouter.post("/payment", webhookLimiter, (req, res) => {
  const cfg = getPaymentConfig();
  const incomingToken = extractIncomingToken(req);

  if (!safeCompareSecret(incomingToken, cfg.webhookSecret)) {
    res.status(401).json({ error: "Invalid webhook secret token." });
    return;
  }

  const body = req.body || {};
  const results: Array<ReturnType<typeof reconcileBankTransfer>> = [];

  if (Array.isArray(body.data)) {
    // Casso payload format
    for (const tx of body.data) {
      results.push(
        reconcileBankTransfer({
          amount: Number(tx.amount || 0),
          content: String(tx.description || ""),
          referenceCode: String(tx.tid || tx.id || ""),
          sourceIp: req.ip,
        })
      );
    }
  } else {
    // SePay / Standard VietQR webhook payload format
    if (body.transferType && String(body.transferType).toLowerCase() !== "in") {
      res.json({ success: true, ignored: "outgoing_transfer" });
      return;
    }
    results.push(
      reconcileBankTransfer({
        amount: Number(body.transferAmount ?? body.amount ?? 0),
        content: String(body.content ?? body.description ?? ""),
        referenceCode: String(body.referenceCode ?? body.id ?? ""),
        sourceIp: req.ip,
      })
    );
  }

  res.json({ success: true, results });
});

/**
 * GET & POST /api/v1/webhooks/zalo
 * Official Zalo Mini App / OA Webhook endpoint:
 * - Responds 200 OK to Zalo Portal webhook health/verification pings
 * - Processes user consent revocation & personal data deletion (NĐ 13/2023/NĐ-CP)
 */
webhookRouter.get("/zalo", (_req, res) => {
  res.status(200).json({ status: "ok", service: "nesphar-zalo-webhook" });
});

export function handleZaloConsentWebhook(req: Request, res: import("express").Response): void {
  const body = (req.body || {}) as Record<string, unknown>;
  const eventName = String(body.event_name || body.event || "").toLowerCase();
  const senderObj = (body.sender || body.user || {}) as Record<string, unknown>;
  const targetZaloId = String(
    body.user_id_by_app || body.user_id || senderObj.id || ""
  ).trim();

  if (
    targetZaloId &&
    (eventName.includes("revoke") ||
      eventName.includes("withdraw") ||
      eventName.includes("delete") ||
      eventName.includes("unfollow"))
  ) {
    try {
      const cust = db
        .prepare(`SELECT id FROM customers WHERE zalo_id = ?`)
        .get(targetZaloId) as { id: string } | undefined;
      if (cust) {
        const ts = nowIsoLocal();
        db.exec("BEGIN");
        try {
          db.prepare(`DELETE FROM customer_addresses WHERE customer_id = ?`).run(cust.id);
          db.prepare(
            `UPDATE customers
             SET zalo_id = NULL,
                 phone = '',
                 phone_linked = 0,
                 zalo_logged_in = 0,
                 avatar_url = '',
                 name = 'Khách hàng đã rút quyền Zalo',
                 updated_at = ?
             WHERE id = ?`
          ).run(ts, cust.id);
          logAudit({
            actorId: "zalo-webhook",
            actorName: "Zalo Consent Webhook",
            actorRole: "SYSTEM_WEBHOOK",
            action: "ZALO_USER_REVOKE_CONSENT",
            entityType: "customer",
            entityId: cust.id,
            summary: `Xóa dữ liệu liên kết Zalo theo yêu cầu rút lại sự đồng ý (${eventName})`,
            ipAddress: req.ip,
          });
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      }
    } catch (err) {
      console.error("[Zalo Webhook Error]:", err);
    }
  }

  res.status(200).json({ message: "ok" });
}

webhookRouter.post("/zalo", webhookLimiter, handleZaloConsentWebhook);

function parseExtradataOrderRef(rawExtradata: unknown): {
  myTransactionId?: string;
  orderCode?: string;
} {
  if (!rawExtradata) return {};
  try {
    const decoded =
      typeof rawExtradata === "string"
        ? decodeURIComponent(rawExtradata)
        : JSON.stringify(rawExtradata);
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    return {
      myTransactionId: parsed.myTransactionId ? String(parsed.myTransactionId) : undefined,
      orderCode: parsed.orderCode ? String(parsed.orderCode) : undefined,
    };
  } catch {
    try {
      const parsed = JSON.parse(String(rawExtradata)) as Record<string, unknown>;
      return {
        myTransactionId: parsed.myTransactionId ? String(parsed.myTransactionId) : undefined,
        orderCode: parsed.orderCode ? String(parsed.orderCode) : undefined,
      };
    } catch {
      return {};
    }
  }
}

/**
 * GET & POST /api/v1/webhooks/zalo-checkout/notify
 * Official Zalo Checkout SDK Notify URL (invoked when user confirms COD or Bank Transfer).
 */
webhookRouter.get("/zalo-checkout/notify", (_req, res) => {
  res.status(200).json({ returnCode: 1, returnMessage: "NESPHAR Zalo Checkout Notify Ready" });
});

webhookRouter.post("/zalo-checkout/notify", webhookLimiter, (req, res) => {
  const body = (req.body || {}) as { data?: Record<string, unknown>; mac?: string };
  const data = body.data && typeof body.data === "object" ? body.data : {};
  const mac = String(body.mac || "");

  const creds = getZaloCheckoutCredentials();
  if (creds.enabled && !verifyZaloNotifyMac(data, mac)) {
    logAudit({
      actorId: "zalo-checkout-notify",
      actorName: "Zalo Checkout SDK Notify",
      actorRole: "SYSTEM_WEBHOOK",
      action: "ZALO_NOTIFY_INVALID_MAC",
      entityType: "order",
      entityId: String(data.orderId || "unknown"),
      summary: `Từ chối Zalo Checkout notify do sai chữ ký MAC (orderId=${String(
        data.orderId || ""
      )})`,
      ipAddress: req.ip,
    });
    res.status(200).json({ returnCode: -1, returnMessage: "Invalid MAC" });
    return;
  }

  const zmpOrderId = String(data.orderId || "").trim();
  const method = String(data.method || "COD").trim();
  const extraRef = parseExtradataOrderRef(data.extradata);
  const ts = nowIsoLocal();

  if (zmpOrderId) {
    db.prepare(
      `INSERT INTO zalo_checkout_events (zmp_order_id, method, trans_id, result_code, raw_json, created_at, updated_at)
       VALUES (?, ?, '', 0, ?, ?, ?)
       ON CONFLICT(zmp_order_id) DO UPDATE SET
         method = excluded.method,
         raw_json = excluded.raw_json,
         updated_at = excluded.updated_at`
    ).run(zmpOrderId, method, JSON.stringify(body), ts, ts);

    const updatedByZmp = db
      .prepare(
        `UPDATE orders
         SET zmp_method = ?,
             zmp_result_code = COALESCE(zmp_result_code, 0),
             updated_at = ?
         WHERE zmp_order_id = ?`
      )
      .run(method, ts, zmpOrderId);

    if (updatedByZmp.changes === 0 && (extraRef.myTransactionId || extraRef.orderCode)) {
      db.prepare(
        `UPDATE orders
         SET zmp_order_id = ?,
             zmp_method = ?,
             zmp_result_code = COALESCE(zmp_result_code, 0),
             updated_at = ?
         WHERE id = ? OR code = ?`
      ).run(
        zmpOrderId,
        method,
        ts,
        extraRef.myTransactionId || "",
        extraRef.orderCode || ""
      );
    }

    logAudit({
      actorId: "zalo-checkout-notify",
      actorName: "Zalo Checkout SDK Notify",
      actorRole: "SYSTEM_WEBHOOK",
      action: "ZALO_CHECKOUT_NOTIFY_RECEIVED",
      entityType: "order",
      entityId: zmpOrderId,
      summary: `Nhận thông báo Checkout SDK phương thức ${method} (zmpOrderId=${zmpOrderId})`,
      diff: { zmpOrderId, method },
      ipAddress: req.ip,
    });
  }

  res.status(200).json({
    returnCode: 1,
    returnMessage: "Ghi nhận phương thức thanh toán thành công",
  });
});

/**
 * GET & POST /api/v1/webhooks/zalo-checkout/callback
 * Official Zalo Checkout SDK Callback URL (payment completion / failure callback).
 */
webhookRouter.get("/zalo-checkout/callback", (_req, res) => {
  res
    .status(200)
    .json({ returnCode: 1, returnMessage: "NESPHAR Zalo Checkout Callback Ready" });
});

webhookRouter.post("/zalo-checkout/callback", webhookLimiter, (req, res) => {
  const body = (req.body || {}) as {
    data?: Record<string, unknown>;
    mac?: string;
    overallMac?: string;
  };
  const data = body.data && typeof body.data === "object" ? body.data : {};
  const mac = body.mac ? String(body.mac) : undefined;
  const overallMac = body.overallMac ? String(body.overallMac) : undefined;

  const creds = getZaloCheckoutCredentials();
  if (creds.enabled && !verifyZaloCallbackMac(data, mac, overallMac)) {
    logAudit({
      actorId: "zalo-checkout-callback",
      actorName: "Zalo Checkout SDK Callback",
      actorRole: "SYSTEM_WEBHOOK",
      action: "ZALO_CALLBACK_INVALID_MAC",
      entityType: "order",
      entityId: String(data.orderId || "unknown"),
      summary: `Từ chối Zalo Checkout callback do sai chữ ký MAC/overallMac`,
      ipAddress: req.ip,
    });
    res.status(200).json({ returnCode: -1, returnMessage: "Invalid MAC" });
    return;
  }

  const zmpOrderId = String(data.orderId || "").trim();
  const transId = String(data.transId || "").trim();
  const method = String(data.method || data.paymentChannel || "").trim();
  const resultCode = Number(data.resultCode ?? 0);
  const callbackAmount = Number(data.amount ?? 0);
  const extraRef = parseExtradataOrderRef(data.extradata);
  const ts = nowIsoLocal();

  if (zmpOrderId) {
    db.prepare(
      `INSERT INTO zalo_checkout_events (zmp_order_id, method, trans_id, result_code, raw_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(zmp_order_id) DO UPDATE SET
         method = COALESCE(NULLIF(excluded.method, ''), zalo_checkout_events.method),
         trans_id = COALESCE(NULLIF(excluded.trans_id, ''), zalo_checkout_events.trans_id),
         result_code = excluded.result_code,
         raw_json = excluded.raw_json,
         updated_at = excluded.updated_at`
    ).run(zmpOrderId, method, transId, resultCode, JSON.stringify(body), ts, ts);
  }

  let order: Record<string, unknown> | undefined;
  if (zmpOrderId) {
    order = db
      .prepare(`SELECT * FROM orders WHERE zmp_order_id = ?`)
      .get(zmpOrderId) as Record<string, unknown> | undefined;
  }
  if (!order && extraRef.myTransactionId) {
    order = db
      .prepare(`SELECT * FROM orders WHERE id = ?`)
      .get(extraRef.myTransactionId) as Record<string, unknown> | undefined;
  }
  if (!order && extraRef.orderCode) {
    order = db
      .prepare(`SELECT * FROM orders WHERE code = ?`)
      .get(extraRef.orderCode) as Record<string, unknown> | undefined;
  }

  if (!order) {
    res.status(200).json({ returnCode: 1, returnMessage: "Recorded event" });
    return;
  }

  if (
    transId &&
    String(order.zmp_trans_id || "") === transId &&
    Number(order.zmp_result_code) === resultCode
  ) {
    res.status(200).json({ returnCode: 2, returnMessage: "Duplicate transId" });
    return;
  }

  const expectedAmount = Number(order.total_amount || 0);
  if (callbackAmount > 0 && expectedAmount > 0 && callbackAmount !== expectedAmount) {
    logAudit({
      actorId: "zalo-checkout-callback",
      actorName: "Zalo Checkout SDK Callback",
      actorRole: "SYSTEM_WEBHOOK",
      action: "ZALO_CALLBACK_AMOUNT_MISMATCH",
      entityType: "order",
      entityId: String(order.id),
      summary: `Số tiền callback (${callbackAmount}) không khớp đơn #${order.code} (${expectedAmount})`,
      ipAddress: req.ip,
    });
    res.status(200).json({ returnCode: -2, returnMessage: "Amount mismatch" });
    return;
  }

  db.exec("BEGIN");
  try {
    if (resultCode === 1) {
      const cfg = getPaymentConfig();
      const nextStatus =
        cfg.autoConfirmOnPaid && String(order.status) === "pending"
          ? "confirmed"
          : String(order.status);
      db.prepare(
        `UPDATE orders
         SET payment_status = 'paid',
             status = ?,
             zmp_order_id = COALESCE(NULLIF(?, ''), zmp_order_id),
             zmp_trans_id = COALESCE(NULLIF(?, ''), zmp_trans_id),
             zmp_method = COALESCE(NULLIF(?, ''), zmp_method),
             zmp_result_code = 1,
             updated_at = ?
         WHERE id = ?`
      ).run(nextStatus, zmpOrderId, transId, method, ts, String(order.id));
    } else if (resultCode === -1) {
      if (
        String(order.status) === "pending" &&
        String(order.return_status) !== "returned"
      ) {
        const items = db
          .prepare(`SELECT * FROM order_items WHERE order_id = ?`)
          .all(String(order.id)) as Array<Record<string, unknown>>;
        for (const it of items) {
          let allocations: BatchAllocation[] = [];
          try {
            allocations = JSON.parse(String(it.allocations_json || "[]")) as BatchAllocation[];
          } catch {
            allocations = [];
          }
          restoreBatchesFromOrder({
            productId: String(it.product_id),
            productName: String(it.name),
            allocations,
            orderCode: String(order.code),
            movementType: "ORDER_RETURN",
            notePrefix: "Hoàn tồn lô do giao dịch Checkout SDK thất bại",
            performedBy: "Zalo Checkout SDK",
          });
          const baseDeducted = Number(it.base_qty_deducted || it.quantity || 0);
          if (baseDeducted > 0) {
            db.prepare(
              `UPDATE products SET sold_count = MAX(0, sold_count - ?), updated_at = ? WHERE id = ?`
            ).run(baseDeducted, ts, String(it.product_id));
          }
        }
        if (order.voucher_code) {
          db.prepare(
            `UPDATE vouchers SET used_count = MAX(0, used_count - 1) WHERE code = ?`
          ).run(String(order.voucher_code));
        }
        revertOrderLoyaltyIfNeeded(String(order.id));
        db.prepare(
          `UPDATE orders
           SET status = 'cancelled',
               return_status = 'returned',
               return_reason = 'Thanh toán trên Zalo Checkout SDK thất bại',
               zmp_order_id = COALESCE(NULLIF(?, ''), zmp_order_id),
               zmp_trans_id = COALESCE(NULLIF(?, ''), zmp_trans_id),
               zmp_method = COALESCE(NULLIF(?, ''), zmp_method),
               zmp_result_code = -1,
               updated_at = ?
           WHERE id = ?`
        ).run(zmpOrderId, transId, method, ts, String(order.id));
      } else {
        db.prepare(
          `UPDATE orders
           SET zmp_order_id = COALESCE(NULLIF(?, ''), zmp_order_id),
               zmp_trans_id = COALESCE(NULLIF(?, ''), zmp_trans_id),
               zmp_method = COALESCE(NULLIF(?, ''), zmp_method),
               zmp_result_code = -1,
               updated_at = ?
           WHERE id = ?`
        ).run(zmpOrderId, transId, method, ts, String(order.id));
      }
    }

    logAudit({
      actorId: "zalo-checkout-callback",
      actorName: "Zalo Checkout SDK Callback",
      actorRole: "SYSTEM_WEBHOOK",
      action: "ZALO_CHECKOUT_CALLBACK_PROCESSED",
      entityType: "order",
      entityId: String(order.id),
      summary: `Xử lý callback Zalo Checkout SDK đơn #${order.code} (resultCode=${resultCode}, method=${method})`,
      diff: { zmpOrderId, transId, method, resultCode },
      ipAddress: req.ip,
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    console.error("[Zalo Checkout Callback Error]:", err);
    res.status(200).json({ returnCode: 0, returnMessage: "Internal error" });
    return;
  }

  res.status(200).json({ returnCode: 1, returnMessage: "OK" });
});

