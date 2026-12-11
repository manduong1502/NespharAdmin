import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAtom, useAtomValue } from "jotai";
import { CheckCircle2, Minus, Plus, ShoppingCart, X } from "lucide-react";
import {
  effectiveDiscountPercentAtom,
  quickAddProductAtom,
  userProfileAtom,
} from "@/state/store";
import { formatVnd, getUnitPriceForTier } from "@/utils/format";
import { useAppActions } from "@/hooks/useAppActions";

export const QuickAddCartModal: React.FC = () => {
  const navigate = useNavigate();
  const [product, setProduct] = useAtom(quickAddProductAtom);
  const user = useAtomValue(userProfileAtom);
  const effectivePct = useAtomValue(effectiveDiscountPercentAtom);
  const { addToCart } = useAppActions();

  const [selectedUnitId, setSelectedUnitId] = useState<string>("u-default");
  const [qty, setQty] = useState<number>(1);
  const [qtyInput, setQtyInput] = useState<string>("1");

  useEffect(() => {
    if (product) {
      setSelectedUnitId(product.unitOptions[0]?.id || "u-default");
      setQty(1);
      setQtyInput("1");
    }
  }, [product]);

  if (!product) return null;

  const currentUnit =
    product.unitOptions.find((u) => u.id === selectedUnitId) ||
    product.unitOptions[0] || {
      id: "u-default",
      unitName: product.baseUnit || "Hộp",
      specificationLabel: product.specification || "Tiêu chuẩn",
      multiplier: 1,
    };

  const maxOrderable = Math.max(
    1,
    Math.min(
      500,
      Math.floor(
        (product.stockCount || 200) / Math.max(1, currentUnit.multiplier || 1)
      ) || 200
    )
  );

  const applyQty = (next: number) => {
    const clamped = Math.max(1, Math.min(maxOrderable, Math.round(next || 1)));
    setQty(clamped);
    setQtyInput(String(clamped));
  };

  const { price, originalPrice } = getUnitPriceForTier(
    product,
    user.customerTier,
    currentUnit,
    effectivePct,
    qty
  );

  const totalBaseUnitsSelected = Math.max(
    1,
    Math.round(qty * (currentUnit.multiplier || 1))
  );
  const lineSubtotal = price * qty;

  const quickPresets = Array.from(
    new Set([
      1,
      3,
      ...(product.volumeTiers || [])
        .map((vt) => vt.minQty)
        .filter((n) => n > 1),
      10,
    ])
  )
    .filter((n) => n <= maxOrderable)
    .sort((a, b) => a - b)
    .slice(0, 5);

  const handleConfirmAdd = (buyNow = false) => {
    const ok = addToCart(product, currentUnit.id, qty, buyNow);
    setProduct(null);
    if (ok && buyNow) {
      navigate("/cart");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Chọn số lượng ${product.name}`}
      onClick={() => setProduct(null)}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#121536]/55"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] rounded-t-2xl bg-white p-4 zmp-safe-bottom"
      >
        {/* Product Summary Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EDF0F8] pb-3.5">
          <div className="flex min-w-0 items-start gap-3">
            <img
              src={product.images[0]}
              alt={product.name}
              className="h-16 w-16 shrink-0 rounded-xl border border-[#DCE1F0] bg-white object-contain p-1"
            />
            <div className="min-w-0">
              <p className="line-clamp-2 text-[14.5px] font-extrabold leading-snug text-[#121833]">
                {product.name}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="font-semibold text-[#4B5678]">{product.sku}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF2FF] px-2 py-0.5 text-[11px] font-bold text-[#0201FD]">
                  <CheckCircle2 size={11} />
                  <span>Còn hàng ({product.stockCount})</span>
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="tabular-nums text-[17.5px] font-extrabold text-[#0201FD]">
                  {formatVnd(price)}
                </span>
                <span className="text-[12.5px] font-medium text-[#323C5E]">
                  /{currentUnit.unitName || product.baseUnit}
                </span>
                {originalPrice > price && (
                  <span className="tabular-nums text-[12px] text-[#4B5678] line-through">
                    {formatVnd(originalPrice)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Đóng"
            onClick={() => setProduct(null)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F3F5FB] text-[#121833]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Wholesale Tier Brackets (if available) */}
        {Array.isArray(product.volumeTiers) && product.volumeTiers.length > 1 && (
          <div className="mt-3 rounded-xl border border-[#BACBFF] bg-[#FAFBFF] p-2.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-bold text-[#0201FD]">
                Giá ưu đãi theo số lượng
              </span>
              <span className="text-[#4B5678]">Chạm để chọn mốc</span>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {product.volumeTiers.map((vt, idx) => {
                const active =
                  totalBaseUnitsSelected >= vt.minQty &&
                  (vt.maxQty === null ||
                    vt.maxQty === undefined ||
                    totalBaseUnitsSelected <= vt.maxQty);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSelectedUnitId(
                        product.unitOptions[0]?.id || currentUnit.id
                      );
                      applyQty(vt.minQty);
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-center transition-colors ${
                      active
                        ? "border-[#0201FD] bg-[#E3EAFF]"
                        : "border-[#DCE1F0] bg-white"
                    }`}
                  >
                    <div className="truncate text-[11px] font-semibold text-[#323C5E]">
                      {vt.label}
                    </div>
                    <div className="tabular-nums text-[13px] font-extrabold text-[#0201FD]">
                      {formatVnd(vt.unitPrice)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Unit / Packaging Selector */}
        {product.unitOptions.length > 1 && (
          <div className="mt-3">
            <p className="text-[13px] font-bold text-[#121833]">
              Chọn quy cách đóng gói:
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {product.unitOptions.map((opt) => {
                const active = opt.id === currentUnit.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedUnitId(opt.id)}
                    className={`rounded-xl border px-3 py-1.5 text-[13px] transition-colors ${
                      active
                        ? "border-[#0201FD] bg-[#E3EAFF] font-bold text-[#0201FD]"
                        : "border-[#DCE1F0] bg-[#FAFBFF] font-semibold text-[#323C5E]"
                    }`}
                  >
                    <span>{opt.specificationLabel}</span>
                    {opt.extraSavePercent && (
                      <span className="ml-1.5 rounded bg-[#0201FD] px-1.5 py-0.5 text-[10.5px] font-bold text-white">
                        -{opt.extraSavePercent}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quantity Stepper + Direct Input + Quick Presets */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[13.5px] font-bold text-[#121833]">
                Chọn số lượng ({currentUnit.unitName || product.baseUnit}):
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {quickPresets.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => applyQty(n)}
                    className={`tabular-nums rounded-lg border px-2.5 py-1 text-[12px] font-bold transition-colors ${
                      qty === n
                        ? "border-[#0201FD] bg-[#0201FD] text-white"
                        : "border-[#DCE1F0] bg-[#FAFBFF] text-[#323C5E]"
                    }`}
                  >
                    {n} {currentUnit.unitName || product.baseUnit}
                  </button>
                ))}
              </div>
            </div>

            <div className="inline-flex shrink-0 items-center rounded-xl border border-[#BACBFF] bg-[#FAFBFF]">
              <button
                type="button"
                aria-label="Giảm số lượng"
                onClick={() => applyQty(qty - 1)}
                disabled={qty <= 1}
                className="flex h-10 w-10 items-center justify-center text-[#323C5E] disabled:opacity-35"
              >
                <Minus size={16} />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={maxOrderable}
                value={qtyInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setQtyInput(raw);
                  const parsed = parseInt(raw, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1) {
                    setQty(Math.min(maxOrderable, parsed));
                  }
                }}
                onBlur={() => applyQty(parseInt(qtyInput, 10) || 1)}
                className="tabular-nums h-10 w-14 border-x border-[#DCE1F0] bg-white text-center text-[15.5px] font-extrabold text-[#121833] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Tăng số lượng"
                onClick={() => applyQty(qty + 1)}
                disabled={qty >= maxOrderable}
                className="flex h-10 w-10 items-center justify-center text-[#0201FD] disabled:opacity-35"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Subtotal & Confirm CTA Row */}
        <div className="mt-4 border-t border-[#EDF0F8] pt-3.5">
          <div className="mb-2.5 flex items-center justify-between text-[13.5px]">
            <span className="font-medium text-[#4B5678]">
              Tạm tính ({qty} {currentUnit.unitName || product.baseUnit}):
            </span>
            <span className="tabular-nums text-[18px] font-extrabold text-[#0201FD]">
              {formatVnd(lineSubtotal)}
            </span>
          </div>

          <div className="grid grid-cols-12 gap-2.5">
            <button
              type="button"
              onClick={() => handleConfirmAdd(false)}
              className="col-span-7 flex items-center justify-center gap-1.5 rounded-xl bg-[#0201FD] py-3 text-[14.5px] font-bold text-white hover:bg-[#0200CC] active:scale-[0.99]"
            >
              <ShoppingCart size={17} />
              <span>Thêm vào giỏ</span>
            </button>
            <button
              type="button"
              onClick={() => handleConfirmAdd(true)}
              className="col-span-5 flex items-center justify-center rounded-xl border border-[#0201FD] bg-[#EDF2FF] py-3 text-[14px] font-bold text-[#0201FD] hover:bg-[#E3EAFF] active:scale-[0.99]"
            >
              Mua ngay
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
