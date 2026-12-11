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

  const handleCheckoutCallback = useCallback(
    async (arg1?: unknown, arg2?: unknown, fromCloseFallback = false) => {
      if (handlingRef.current) return;
      const session = pendingRef.current;

      let checkData: Record<string, string> | string | null = null;
      if (arg2 && typeof arg2 === "object") {
        checkData = arg2 as Record<string, string>;
      } else if (arg1 && typeof arg1 === "object") {
        const obj = arg1 as Record<string, unknown>;
        if (obj.path && typeof obj.path === "string") {
          checkData = obj.path;
        } else if (obj.data && typeof obj.data === "object") {
          checkData = obj.data as Record<string, string>;
        } else {
          checkData = obj as Record<string, string>;
        }
      } else if (typeof arg1 === "string" && arg1.trim()) {
        const str = arg1.trim();
        if (str.includes("=") || str.includes("?")) {
          checkData = str;
        } else {
          checkData = { zmpOrderId: str, orderId: str };
        }
      } else if (session?.zmpOrderId) {
        checkData = {
          zmpOrderId: session.zmpOrderId,
          orderId: session.zmpOrderId,
        };
      }

      if (!checkData && !session) {
        return;
      }

      handlingRef.current = true;
      try {
        let tx: {
          resultCode?: number;
          orderId?: string;
          transId?: string;
          method?: string;
        } | null = null;

        if (checkData || session?.zmpOrderId) {
          try {
            tx = await Promise.race([
              CheckoutSDK.checkTransaction({
                data: checkData || {
                  zmpOrderId: session?.zmpOrderId || "",
                  orderId: session?.zmpOrderId || "",
                },
              }),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
            ]);
          } catch {
            tx = null;
          }
        }

        if (tx && typeof tx.resultCode === "number") {
          const resolvedZmpOrderId = String(
            tx.orderId ||
              (typeof checkData === "object" && checkData
                ? checkData.zmpOrderId || checkData.orderId
                : "") ||
              session?.zmpOrderId ||
              ""
          ).trim();
          await finalizeCheckoutOutcome({
            resultCode: tx.resultCode,
            resolvedZmpOrderId,
            resolvedTransId: String(tx.transId || "").trim(),
            resolvedMethod: String(tx.method || "COD").trim(),
          });
          return;
        }

        // Fallback: check server-side webhook state (`/zalo-checkout/notify` & `/zalo-checkout/callback`)
        if (session?.localOrderId) {
          const srv = await fetchZaloOrderStatusApi(
            session.localOrderId,
            session.zmpOrderId
          );
          if (srv?.found && srv.hasWebhookEvent && typeof srv.resultCode === "number") {
            await finalizeCheckoutOutcome({
              resultCode: srv.resultCode,
              resolvedZmpOrderId: srv.zmpOrderId || session.zmpOrderId || "",
              resolvedTransId: srv.transId || "",
              resolvedMethod: srv.method || "COD",
            });
            return;
          }
          // If the Checkout bottomSheet was closed and neither checkTransaction nor Notify webhook recorded a selection -> user exited (-2)
          if (fromCloseFallback) {
            await finalizeCheckoutOutcome({
              resultCode: -2,
              resolvedZmpOrderId: session.zmpOrderId || "",
              resolvedTransId: "",
              resolvedMethod: "COD",
            });
          }
        }
      } finally {
        handlingRef.current = false;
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
