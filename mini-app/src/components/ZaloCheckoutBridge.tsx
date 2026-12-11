import React, { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { CheckoutSDK, EventName, events } from "zmp-sdk/apis";
import {
  cartAtom,
  customerIdAtom,
  loyaltyHistoryAtom,
  ordersAtom,
  pendingCheckoutSessionAtom,
  useLoyaltyPointsAtom,
  userProfileAtom,
} from "@/state/store";
import {
  bindZaloCheckoutOrderApi,
  fetchZaloOrderStatusApi,
  syncZaloCheckoutResultApi,
} from "@/services/api";
import { useAppActions } from "@/hooks/useAppActions";

function extractQueryParam(raw: string, key: string): string {
  const qIndex = raw.indexOf("?");
  const queryPart = qIndex >= 0 ? raw.slice(qIndex + 1) : raw;
  try {
    const params = new URLSearchParams(queryPart);
    return (params.get(key) || "").trim();
  } catch {
    const match = queryPart.match(new RegExp(`(?:^|&)${key}=([^&]*)`));
    return match ? decodeURIComponent(match[1]).trim() : "";
  }
}

/**
 * Workaround for zmp-sdk v2.53.3 `checkTransaction.js` bug:
 * When `data` is a string (`"/checkout-result?orderId=123"`), zmp-sdk assigns `orderId` to `transId`
 * (`GET /api/transaction?orderId=&transId=123`), which fails for COD orders.
 * Always normalizing into an object `{ zmpOrderId, orderId }` (or `{ appTransID, transId }`)
 * ensures zmp-sdk sends the exact right query parameter.
 */
function normalizeCheckTransactionObject(
  arg1?: unknown,
  arg2?: unknown,
  fallbackZmpOrderId?: string
): Record<string, string> | null {
  let zmpId = "";
  let transId = "";

  const inspectRecord = (rec: Record<string, unknown>) => {
    if (typeof rec.path === "string" && rec.path.trim()) {
      inspectString(rec.path.trim());
    }
    if (rec.data && typeof rec.data === "object") {
      inspectRecord(rec.data as Record<string, unknown>);
    }
    const candidateOrder = String(rec.zmpOrderId || rec.orderId || "").trim();
    if (
      candidateOrder &&
      !candidateOrder.startsWith("ord-") &&
      !candidateOrder.startsWith("ORD-")
    ) {
      zmpId = zmpId || candidateOrder;
    }
    const candidateTrans = String(
      rec.appTransID || rec.apptransid || rec.transId || ""
    ).trim();
    if (candidateTrans) {
      transId = transId || candidateTrans;
    }
  };

  const inspectString = (str: string) => {
    if (str.includes("=") || str.includes("?") || str.includes("/")) {
      const parsedOrder =
        extractQueryParam(str, "zmpOrderId") || extractQueryParam(str, "orderId");
      if (
        parsedOrder &&
        !parsedOrder.startsWith("ord-") &&
        !parsedOrder.startsWith("ORD-")
      ) {
        zmpId = zmpId || parsedOrder;
      }
      const parsedTrans =
        extractQueryParam(str, "appTransID") ||
        extractQueryParam(str, "apptransid") ||
        extractQueryParam(str, "transId");
      if (parsedTrans) {
        transId = transId || parsedTrans;
      }
    } else if (!str.startsWith("ord-") && !str.startsWith("ORD-")) {
      zmpId = zmpId || str;
    }
  };

  if (arg2 && typeof arg2 === "object") {
    inspectRecord(arg2 as Record<string, unknown>);
  }
  if (arg1 && typeof arg1 === "object") {
    inspectRecord(arg1 as Record<string, unknown>);
  } else if (typeof arg1 === "string" && arg1.trim()) {
    inspectString(arg1.trim());
  }

  const finalZmpId = zmpId || String(fallbackZmpOrderId || "").trim();
  if (finalZmpId) {
    return {
      zmpOrderId: finalZmpId,
      orderId: finalZmpId,
      ...(transId ? { appTransID: transId, transId } : {}),
    };
  }
  if (transId) {
    return { appTransID: transId, transId };
  }
  return null;
}

export const ZaloCheckoutBridge: React.FC = () => {
  const navigate = useNavigate();
  const customerId = useAtomValue(customerIdAtom);
  const [pendingSession, setPendingSession] = useAtom(pendingCheckoutSessionAtom);
  const [cart, setCart] = useAtom(cartAtom);
  const [orders, setOrders] = useAtom(ordersAtom);
  const [user, setUser] = useAtom(userProfileAtom);
  const setLoyaltyHistory = useSetAtom(loyaltyHistoryAtom);
  const setUsePoints = useSetAtom(useLoyaltyPointsAtom);
  const { showToast } = useAppActions();

  const pendingRef = useRef(pendingSession);
  pendingRef.current = pendingSession;

  const cartRef = useRef(cart);
  cartRef.current = cart;

  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  const userRef = useRef(user);
  userRef.current = user;

  const customerIdRef = useRef(customerId);
  customerIdRef.current = customerId;

  const processedKeysRef = useRef<Set<string>>(new Set());
  const handlingRef = useRef(false);

  // iOS WKWebView Safeguard:
  // In zmp-sdk v2.53.3, `CheckoutSDK.createOrder` calls `POST https://payment-mini.zalo.me/api/order/create-v2`
  // and then `openWebview(..., { style: "bottomSheet" })` (`OPEN_INAPP`), whose Promise may never resolve on iOS.
  // Observing the `create-v2` response clone lets us capture `zmpOrderId` immediately before `openWebview` runs.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.fetch !== "function") {
      return;
    }
    const origFetch = window.fetch;
    const wrappedFetch: typeof window.fetch = async (...args) => {
      const res = await origFetch(...args);
      try {
        const reqInfo = args[0];
        const url =
          typeof reqInfo === "string"
            ? reqInfo
            : reqInfo instanceof URL
              ? reqInfo.toString()
              : (reqInfo as Request)?.url || "";
        if (url.includes("payment-mini.zalo.me/api/order/create")) {
          res
            .clone()
            .json()
            .then((body: { err?: number; data?: { id?: string | number } }) => {
              const createdZmpId =
                body && body.err === 0 && body.data?.id
                  ? String(body.data.id).trim()
                  : "";
              const cur = pendingRef.current;
              if (createdZmpId && cur && !cur.zmpOrderId) {
                const updated = {
                  ...cur,
                  zmpOrderId: createdZmpId,
                  orderSnapshot: { ...cur.orderSnapshot, zmpOrderId: createdZmpId },
                };
                pendingRef.current = updated;
                setPendingSession(updated);
                void bindZaloCheckoutOrderApi(cur.localOrderId, {
                  customerId: cur.customerId || customerIdRef.current,
                  zmpOrderId: createdZmpId,
                });
              }
              window.dispatchEvent(
                new CustomEvent("nesphar:zmp-order-created", {
                  detail: {
                    ok: Boolean(createdZmpId),
                    zmpOrderId: createdZmpId,
                    err: body?.err,
                  },
                })
              );
            })
            .catch(() => {
              // Ignore non-JSON responses
            });
        }
      } catch {
        // Never interfere with underlying fetch
      }
      return res;
    };

    window.fetch = wrappedFetch;
    return () => {
      if (window.fetch === wrappedFetch) {
        window.fetch = origFetch;
      }
    };
  }, [setPendingSession]);

  const finalizeCheckoutOutcome = useCallback(
    async (params: {
      resultCode: number;
      resolvedZmpOrderId: string;
      resolvedTransId: string;
      resolvedMethod: string;
    }) => {
      const session = pendingRef.current;
      const { resultCode, resolvedZmpOrderId, resolvedTransId, resolvedMethod } =
        params;
      const localOrderId = session?.localOrderId || "";
      const orderCode = session?.orderCode || "";

      const dedupeKey = `${localOrderId || resolvedZmpOrderId}:${resultCode}`;
      if (processedKeysRef.current.has(dedupeKey)) {
        return;
      }
      processedKeysRef.current.add(dedupeKey);

      const activeCustId = session?.customerId || customerIdRef.current;
      let syncedRes: Awaited<ReturnType<typeof syncZaloCheckoutResultApi>> = null;
      if (localOrderId) {
        syncedRes = await syncZaloCheckoutResultApi(localOrderId, {
          customerId: activeCustId,
          zmpOrderId: resolvedZmpOrderId || undefined,
          transId: resolvedTransId || undefined,
          method: resolvedMethod || undefined,
          resultCode,
          reason:
            resultCode === -2
              ? "Khách đóng bảng chọn phương thức thanh toán Zalo Checkout SDK"
              : resultCode < 0
                ? "Giao dịch thanh toán trên Zalo Checkout SDK không thành công"
                : undefined,
        });
      }

      if (resultCode === 1 || resultCode === 0) {
        setCart(cartRef.current.filter((c) => !c.checked));
        setUsePoints(false);

        if (syncedRes?.orders) {
          setOrders(syncedRes.orders);
        } else if (session?.orderSnapshot) {
          const curOrders = ordersRef.current;
          setOrders([
            session.orderSnapshot,
            ...curOrders.filter((o) => o.id !== session.orderSnapshot.id),
          ]);
        }

        if (typeof syncedRes?.loyaltyPoints === "number") {
          setUser({ loyaltyPoints: syncedRes.loyaltyPoints });
        } else if (session) {
          const curUser = userRef.current;
          setUser({
            loyaltyPoints:
              typeof session.newLoyaltyBalance === "number"
                ? session.newLoyaltyBalance
                : Math.max(
                    0,
                    curUser.loyaltyPoints -
                      session.redeemedPoints +
                      session.earnedPoints
                  ),
          });
        }

        if (syncedRes?.loyaltyHistory) {
          setLoyaltyHistory(syncedRes.loyaltyHistory);
        } else if (session?.loyaltyHistory) {
          setLoyaltyHistory(session.loyaltyHistory);
        }

        pendingRef.current = null;
        setPendingSession(null);
        window.dispatchEvent(new Event("nesphar:refresh-bootstrap"));

        const statusQuery = resultCode === 1 ? "success" : "pending";
        const qs = new URLSearchParams({
          status: statusQuery,
          orderId: localOrderId,
          code: orderCode,
          zmpOrderId: resolvedZmpOrderId,
          method: resolvedMethod,
        });
        navigate(`/checkout-result?${qs.toString()}`, { replace: true });
      } else {
        if (syncedRes?.orders) {
          setOrders(syncedRes.orders);
        }
        if (typeof syncedRes?.loyaltyPoints === "number") {
          setUser({ loyaltyPoints: syncedRes.loyaltyPoints });
        }
        if (syncedRes?.loyaltyHistory) {
          setLoyaltyHistory(syncedRes.loyaltyHistory);
        }

        pendingRef.current = null;
        setPendingSession(null);
        window.dispatchEvent(new Event("nesphar:refresh-bootstrap"));

        if (resultCode === -2) {
          showToast("Bạn chưa hoàn tất chọn phương thức thanh toán");
        } else {
          showToast("Giao dịch thanh toán không thành công");
        }

        const qs = new URLSearchParams({
          status: "fail",
          sub: resultCode === -2 ? "aborted" : "failed",
          orderId: localOrderId,
          code: orderCode,
          zmpOrderId: resolvedZmpOrderId,
          method: resolvedMethod,
        });
        navigate(`/checkout-result?${qs.toString()}`, { replace: true });
      }
    },
    [
      navigate,
      setCart,
      setLoyaltyHistory,
      setOrders,
      setPendingSession,
      setUsePoints,
      setUser,
      showToast,
    ]
  );

  const pendingCloseFallbackRef = useRef(false);

  const handleCheckoutCallback = useCallback(
    async (arg1?: unknown, arg2?: unknown, fromCloseFallback = false) => {
      if (handlingRef.current) {
        if (fromCloseFallback) {
          pendingCloseFallbackRef.current = true;
        }
        return;
      }
      const session = pendingRef.current;
      const checkObj = normalizeCheckTransactionObject(
        arg1,
        arg2,
        session?.zmpOrderId
      );

      if (!checkObj && !session) {
        return;
      }

      handlingRef.current = true;
      pendingCloseFallbackRef.current = false;
      try {
        const queryTransactionOnce = async () => {
          if (!checkObj) return null;
          try {
            return await Promise.race([
              CheckoutSDK.checkTransaction({ data: checkObj }),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
            ]);
          } catch {
            return null;
          }
        };

        const queryServerWebhookOnce = async () => {
          if (!session?.localOrderId) return null;
          const srv = await fetchZaloOrderStatusApi(
            session.localOrderId,
            checkObj?.zmpOrderId || session.zmpOrderId
          );
          if (srv?.found && srv.hasWebhookEvent && typeof srv.resultCode === "number") {
            return srv;
          }
          return null;
        };

        let tx = await queryTransactionOnce();
        if (tx && typeof tx.resultCode === "number") {
          const resolvedZmpOrderId = String(
            tx.orderId || checkObj?.zmpOrderId || session?.zmpOrderId || ""
          ).trim();
          await finalizeCheckoutOutcome({
            resultCode: tx.resultCode,
            resolvedZmpOrderId,
            resolvedTransId: String(tx.transId || "").trim(),
            resolvedMethod: String(tx.method || "COD").trim(),
          });
          return;
        }

        let srv = await queryServerWebhookOnce();
        if (srv && typeof srv.resultCode === "number") {
          await finalizeCheckoutOutcome({
            resultCode: srv.resultCode,
            resolvedZmpOrderId:
              srv.zmpOrderId || checkObj?.zmpOrderId || session?.zmpOrderId || "",
            resolvedTransId: srv.transId || "",
            resolvedMethod: srv.method || "COD",
          });
          return;
        }

        // Wait 1100ms and retry both SDK + server webhook once in case Notify webhook is still in flight
        await new Promise((resolve) => setTimeout(resolve, 1100));

        tx = await queryTransactionOnce();
        if (tx && typeof tx.resultCode === "number") {
          const resolvedZmpOrderId = String(
            tx.orderId || checkObj?.zmpOrderId || session?.zmpOrderId || ""
          ).trim();
          await finalizeCheckoutOutcome({
            resultCode: tx.resultCode,
            resolvedZmpOrderId,
            resolvedTransId: String(tx.transId || "").trim(),
            resolvedMethod: String(tx.method || "COD").trim(),
          });
          return;
        }

        srv = await queryServerWebhookOnce();
        if (srv && typeof srv.resultCode === "number") {
          await finalizeCheckoutOutcome({
            resultCode: srv.resultCode,
            resolvedZmpOrderId:
              srv.zmpOrderId || checkObj?.zmpOrderId || session?.zmpOrderId || "",
            resolvedTransId: srv.transId || "",
            resolvedMethod: srv.method || "COD",
          });
          return;
        }

        // Only mark -2 (aborted) after both SDK & server webhook retry confirm no payment method was submitted
        if (
          (fromCloseFallback || pendingCloseFallbackRef.current) &&
          pendingRef.current?.localOrderId
        ) {
          await finalizeCheckoutOutcome({
            resultCode: -2,
            resolvedZmpOrderId:
              checkObj?.zmpOrderId || pendingRef.current.zmpOrderId || "",
            resolvedTransId: "",
            resolvedMethod: "COD",
          });
        }
      } finally {
        handlingRef.current = false;
        pendingCloseFallbackRef.current = false;
      }
    },
    [finalizeCheckoutOutcome]
  );

  useEffect(() => {
    let closeTimer: ReturnType<typeof setTimeout> | null = null;

    const onPaymentDone = (arg1?: unknown, arg2?: unknown) => {
      if (closeTimer) clearTimeout(closeTimer);
      void handleCheckoutCallback(arg1, arg2, false);
    };

    const onOpenApp = (data?: { path?: string }) => {
      const path = String(data?.path || "");
      if (
        path.includes("checkout-result") ||
        path.includes("orderId=") ||
        path.includes("zmpOrderId=") ||
        path.includes("appTransID=")
      ) {
        if (closeTimer) clearTimeout(closeTimer);
        void handleCheckoutCallback(path, undefined, false);
      }
    };

    const onPaymentClose = (arg1?: unknown, arg2?: unknown) => {
      const payload =
        arg2 && typeof arg2 === "object"
          ? arg2
          : arg1 && typeof arg1 === "object"
            ? arg1
            : null;
      if (payload || pendingRef.current) {
        if (closeTimer) clearTimeout(closeTimer);
        void handleCheckoutCallback(
          payload || pendingRef.current?.zmpOrderId,
          undefined,
          true
        );
      }
    };

    // Direct WebviewClosed & AppResumed listeners so iOS WKWebView NEVER misses Checkout bottomSheet close
    const onWebviewClosedOrResumed = () => {
      if (!pendingRef.current) return;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (pendingRef.current) {
          void handleCheckoutCallback(
            pendingRef.current.zmpOrderId,
            undefined,
            true
          );
        }
      }, 650);
    };

    const onDataCallback = (resp?: {
      eventType?: string;
      data?: Record<string, unknown>;
    }) => {
      if (
        resp?.eventType === "PAY_BY_BANK" ||
        resp?.eventType === "PAY_BY_CUSTOM_METHOD"
      ) {
        if (closeTimer) clearTimeout(closeTimer);
        void handleCheckoutCallback(resp.data, undefined, false);
      }
    };

    events.on(EventName.PaymentDone, onPaymentDone);
    events.on(EventName.OpenApp, onOpenApp);
    events.on(EventName.PaymentClose, onPaymentClose);
    events.on(EventName.WebviewClosed, onWebviewClosedOrResumed);
    events.on(EventName.AppResumed, onWebviewClosedOrResumed);
    events.on(EventName.OnDataCallback, onDataCallback);

    return () => {
      if (closeTimer) clearTimeout(closeTimer);
      events.off(EventName.PaymentDone, onPaymentDone);
      events.off(EventName.OpenApp, onOpenApp);
      events.off(EventName.PaymentClose, onPaymentClose);
      events.off(EventName.WebviewClosed, onWebviewClosedOrResumed);
      events.off(EventName.AppResumed, onWebviewClosedOrResumed);
      events.off(EventName.OnDataCallback, onDataCallback);
    };
  }, [handleCheckoutCallback]);

  return null;
};
