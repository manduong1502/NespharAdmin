import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAtom, useAtomValue } from "jotai";
import { CheckoutSDK } from "zmp-sdk/apis";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  ShoppingBag,
  XCircle,
} from "lucide-react";
import {
  customerIdAtom,
  loyaltyHistoryAtom,
  ordersAtom,
  pendingCheckoutSessionAtom,
  userProfileAtom,
} from "@/state/store";
import { syncZaloCheckoutResultApi } from "@/services/api";
import { useAppActions } from "@/hooks/useAppActions";
import { ZaloPreviewCapsule } from "@/components/ZaloPreviewCapsule";

const CheckoutResultPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const customerId = useAtomValue(customerIdAtom);
  const [, setOrders] = useAtom(ordersAtom);
  const [, setUser] = useAtom(userProfileAtom);
  const [, setLoyaltyHistory] = useAtom(loyaltyHistoryAtom);
  const [pendingCheckout] = useAtom(pendingCheckoutSessionAtom);
  const { showToast } = useAppActions();

  const rawStatus = searchParams.get("status");
  const statusParam = (rawStatus || "pending") as
    | "success"
    | "pending"
    | "fail";
  const rawOrderId = searchParams.get("orderId") || "";
  const isLocalOrderParam =
    rawOrderId.startsWith("ord-") || rawOrderId.startsWith("ORD-");
  const orderId = isLocalOrderParam
    ? rawOrderId
    : pendingCheckout?.localOrderId || "";
  const orderCode =
    searchParams.get("code") || pendingCheckout?.orderCode || "";
  const zmpOrderId =
    searchParams.get("zmpOrderId") ||
    (!isLocalOrderParam ? rawOrderId : "") ||
    pendingCheckout?.zmpOrderId ||
    "";
  const method = searchParams.get("method") || "COD";
  const subReason = searchParams.get("sub") || "";

  const [checking, setChecking] = useState(false);
  const autoCheckedRef = useRef(false);

  const handleRecheckTransaction = useCallback(async (silent = false) => {
    if (!zmpOrderId) {
      if (!silent) {
        showToast("Đang đồng bộ danh sách đơn hàng mới nhất");
      }
      window.dispatchEvent(new Event("nesphar:refresh-bootstrap"));
      return;
    }
    setChecking(true);
    try {
      const rs = await CheckoutSDK.checkTransaction({
        data: { zmpOrderId, orderId: zmpOrderId },
      });
      const code = Number(rs?.resultCode ?? 0);
      if (orderId) {
        const synced = await syncZaloCheckoutResultApi(orderId, {
          customerId,
          zmpOrderId: rs?.orderId || zmpOrderId,
          transId: rs?.transId || "",
          method: rs?.method || method,
          resultCode: code,
        });
        if (synced?.orders) setOrders(synced.orders);
        if (typeof synced?.loyaltyPoints === "number") {
          setUser({ loyaltyPoints: synced.loyaltyPoints });
        }
        if (synced?.loyaltyHistory) {
          setLoyaltyHistory(synced.loyaltyHistory);
        }
      }

      const nextStatus = code === 1 ? "success" : code < 0 ? "fail" : "pending";
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("status", nextStatus);
      if (zmpOrderId) nextParams.set("zmpOrderId", zmpOrderId);
      setSearchParams(nextParams, { replace: true });

      if (!silent) {
        if (code === 1) {
          showToast("Giao dịch đã được xác nhận thanh toán thành công!");
        } else if (code === 0) {
          showToast("Đơn hàng COD đang ở trạng thái chờ thanh toán khi nhận hàng");
        } else {
          showToast("Giao dịch thanh toán không thành công hoặc đã hủy");
        }
      }
    } catch {
      if (!silent) {
        showToast("Không thể truy vấn trạng thái Checkout SDK ngoài môi trường Zalo");
      }
    } finally {
      setChecking(false);
    }
  }, [
    customerId,
    method,
    orderId,
    searchParams,
    setLoyaltyHistory,
    setOrders,
    setSearchParams,
    setUser,
    showToast,
    zmpOrderId,
  ]);

  useEffect(() => {
    if (!rawStatus && zmpOrderId && !autoCheckedRef.current) {
      autoCheckedRef.current = true;
      void handleRecheckTransaction(true);
    }
  }, [handleRecheckTransaction, rawStatus, zmpOrderId]);

  const isSuccess = statusParam === "success";
  const isFail = statusParam === "fail";

  return (
    <div className="min-h-screen bg-[#F3F5FB] pb-24">
      <header className="sticky top-0 z-30 bg-[#0201FD] text-white zmp-safe-top">
        <div className="flex h-[52px] items-center justify-between px-3.5">
          <h1 className="text-[18px] font-extrabold">Kết quả giao dịch</h1>
          <ZaloPreviewCapsule tone="on-dark" />
        </div>
      </header>

      <main className="p-4">
        <section className="rounded-2xl border border-[#DCE1F0] bg-white p-5 text-center shadow-sm">
          {isSuccess ? (
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#DCFCE7] text-[#15803D]">
              <CheckCircle2 size={36} />
            </div>
          ) : isFail ? (
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FEE2E2] text-[#DC2626]">
              <XCircle size={36} />
            </div>
          ) : (
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EDF2FF] text-[#0201FD]">
              <Clock size={36} />
            </div>
          )}

          <h2 className="mt-3.5 text-[18px] font-extrabold text-[#121833]">
            {isSuccess
              ? "Thanh toán đơn hàng thành công!"
              : isFail
                ? subReason === "aborted"
                  ? "Chưa hoàn tất chọn phương thức thanh toán"
                  : "Giao dịch thanh toán thất bại"
                : "Đặt hàng thành công — Chờ thu hộ COD"}
          </h2>

          <p className="mt-1.5 text-[13.5px] font-medium leading-relaxed text-[#3E486B]">
            {isSuccess
              ? "Hệ thống Dược Phẩm NESPHAR và Zalo Checkout SDK đã ghi nhận thanh toán thành công cho đơn hàng của bạn."
              : isFail
                ? "Giao dịch chưa phát sinh thanh toán. Tồn kho lô FEFO và điểm thành viên đã được hoàn lại, giỏ hàng của bạn vẫn được giữ nguyên để đặt lại."
                : "Đơn hàng đã được khởi tạo qua Zalo Checkout SDK. Quý khách đồng kiểm tem niêm phong, Số lô & Hạn dùng trước khi thanh toán khi nhận hàng."}
          </p>

          {(orderCode || zmpOrderId) && (
            <div className="mt-4 space-y-1.5 rounded-xl bg-[#F3F5FB] p-3 text-left text-[13px] text-[#323C5E]">
              {orderCode && (
                <div className="flex items-center justify-between">
                  <span>Mã đơn NESPHAR:</span>
                  <span className="tabular-nums font-bold text-[#121833]">
                    #{orderCode}
                  </span>
                </div>
              )}
              {zmpOrderId && (
                <div className="flex items-center justify-between">
                  <span>Mã GD Checkout SDK:</span>
                  <span className="tabular-nums font-semibold text-[#0201FD]">
                    {zmpOrderId}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span>Phương thức:</span>
                <span className="font-semibold text-[#121833]">
                  {method.toUpperCase().includes("COD")
                    ? "Thanh toán khi nhận hàng (COD)"
                    : method}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Trạng thái Checkout SDK:</span>
                <span
                  className={`font-bold ${
                    isSuccess
                      ? "text-[#15803D]"
                      : isFail
                        ? "text-[#DC2626]"
                        : "text-[#0201FD]"
                  }`}
                >
                  {isSuccess
                    ? "Thành công (1)"
                    : isFail
                      ? "Thất bại / Đã hủy (-1)"
                      : "Đang chờ thanh toán COD (0)"}
                </span>
              </div>
            </div>
          )}

          {zmpOrderId && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRecheckTransaction(false)}
              className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DCE1F0] bg-[#FAFBFF] px-4 py-2.5 text-[13.5px] font-bold text-[#0201FD]"
            >
              <RefreshCw size={15} className={checking ? "animate-spin" : ""} />
              <span>
                {checking
                  ? "Đang kiểm tra trạng thái..."
                  : "Kiểm tra lại trạng thái giao dịch"}
              </span>
            </button>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {isFail ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate("/cart")}
                  className="rounded-xl border border-[#DCE1F0] bg-white px-4 py-3 text-[13.5px] font-bold text-[#121833]"
                >
                  Về giỏ hàng
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/checkout")}
                  className="rounded-xl bg-[#0201FD] px-4 py-3 text-[13.5px] font-bold text-white"
                >
                  Thanh toán lại
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE1F0] bg-white px-4 py-3 text-[13.5px] font-bold text-[#121833]"
                >
                  <ShoppingBag size={15} />
                  <span>Mua thêm</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/orders")}
                  className="rounded-xl bg-[#0201FD] px-4 py-3 text-[13.5px] font-bold text-white"
                >
                  Xem đơn hàng
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};

export default CheckoutResultPage;
