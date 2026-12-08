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
import { syncZaloCheckoutResultApi } from "@/services/api";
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

  const handleCheckoutCallback = useCallback(
    async (arg1?: unknown, arg2?: unknown) => {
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

      try {
        const tx = await CheckoutSDK.checkTransaction({
          data: checkData || { zmpOrderId: session?.zmpOrderId || "" },
        });

        const resultCode =
          typeof tx?.resultCode === "number" ? tx.resultCode : 0;
        const resolvedZmpOrderId = String(
          tx?.orderId ||
            (typeof checkData === "object" && checkData
              ? checkData.zmpOrderId || checkData.orderId
              : "") ||
            session?.zmpOrderId ||
            ""
        ).trim();
        const resolvedTransId = String(tx?.transId || "").trim();
        const resolvedMethod = String(tx?.method || "COD").trim();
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
          // Confirmed payment (1) or confirmed COD pending cash collection (0)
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
          // Failed (-1) or user exited Checkout SDK without selecting method (-2)
          if (syncedRes?.orders) {
            setOrders(syncedRes.orders);
          }
          if (typeof syncedRes?.loyaltyPoints === "number") {
            setUser({ loyaltyPoints: syncedRes.loyaltyPoints });
          }
          if (syncedRes?.loyaltyHistory) {
            setLoyaltyHistory(syncedRes.loyaltyHistory);
          }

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
      } catch {
        // Ignore checkTransaction errors when running outside native Zalo container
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

  useEffect(() => {
    const onPaymentDone = (arg1?: unknown, arg2?: unknown) => {
      void handleCheckoutCallback(arg1, arg2);
    };

    const onOpenApp = (data?: { path?: string }) => {
      const path = String(data?.path || "");
      if (
        path.includes("checkout-result") ||
        path.includes("orderId=") ||
        path.includes("zmpOrderId=") ||
        path.includes("appTransID=")
      ) {
        void handleCheckoutCallback(path);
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
        void handleCheckoutCallback(payload || pendingRef.current?.zmpOrderId);
      }
    };

    const onDataCallback = (resp?: {
      eventType?: string;
      data?: Record<string, unknown>;
    }) => {
      if (
        resp?.eventType === "PAY_BY_BANK" ||
        resp?.eventType === "PAY_BY_CUSTOM_METHOD"
      ) {
        void handleCheckoutCallback(resp.data);
      }
    };

    events.on(EventName.PaymentDone, onPaymentDone);
    events.on(EventName.OpenApp, onOpenApp);
    events.on(EventName.PaymentClose, onPaymentClose);
    events.on(EventName.OnDataCallback, onDataCallback);

    return () => {
      events.off(EventName.PaymentDone, onPaymentDone);
      events.off(EventName.OpenApp, onOpenApp);
      events.off(EventName.PaymentClose, onPaymentClose);
      events.off(EventName.OnDataCallback, onDataCallback);
    };
  }, [handleCheckoutCallback]);

  return null;
};
