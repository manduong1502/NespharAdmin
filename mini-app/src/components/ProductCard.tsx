import React from "react";
import { useNavigate } from "react-router-dom";
import { useAtomValue } from "jotai";
import { PhoneCall, ShoppingCart } from "lucide-react";
import { Product } from "@/types";
import {
  effectiveDiscountPercentAtom,
  userProfileAtom,
} from "@/state/store";
import {
  calcDiscountPercent,
  formatVnd,
  getProductRegulatoryMeta,
  getUnitPriceForTier,
} from "@/utils/format";
import { useAppActions } from "@/hooks/useAppActions";

interface ProductCardProps {
  product: Product;
  compactWidth?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  compactWidth = false,
}) => {
  const navigate = useNavigate();
  const user = useAtomValue(userProfileAtom);
  const effectivePct = useAtomValue(effectiveDiscountPercentAtom);
  const { openQuickAdd, chatZaloOA } = useAppActions();

  const defaultUnit = product.unitOptions[0] || {
    id: "u-default",
    unitName: product.baseUnit || "Hộp",
    specificationLabel: product.specification || "Tiêu chuẩn",
    multiplier: 1,
  };
  const { price, originalPrice } = getUnitPriceForTier(
    product,
    user.customerTier,
    defaultUnit,
    effectivePct,
    1
  );
  const discountPercent = calcDiscountPercent(price, originalPrice);
  const regMeta = getProductRegulatoryMeta(product);
  const isContactOnly = !regMeta.canPurchaseOnline;

  return (
    <article
      onClick={() => navigate(`/product/${product.id}`)}
      className={`group flex flex-col overflow-hidden rounded-xl border border-[#DCE1F0] bg-white transition-colors duration-150 hover:border-[#7D9BFF] cursor-pointer ${
        compactWidth ? "w-[174px] shrink-0" : "w-full"
      }`}
    >
      {/* Square Studio Product Image Area */}
      <div className="relative aspect-square w-full overflow-hidden border-b border-[#F1F3FA] bg-white">
        <img
          src={product.images[0]}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-[1.03]"
        />

        {/* Top-Left Regulatory Classification Pill */}
        <span
          className={`absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold tracking-tight ${regMeta.badgeBg} ${regMeta.badgeText}`}
        >
          {regMeta.badgeLabel}
        </span>

        {/* Top-Right Discount Ribbon (only on buyable non-medicine items) */}
        {!isContactOnly && discountPercent > 0 && (
          <span className="tabular-nums absolute right-0 top-1.5 rounded-l-md bg-[#D92D20] px-1.5 py-0.5 text-[11.5px] font-extrabold text-white">
            -{discountPercent}%
          </span>
        )}

        {/* Out-of-stock overlay */}
        {!product.inStock && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#121833]/55">
            <span className="rounded-full bg-white px-3 py-1 text-[12px] font-bold text-[#121833]">
              Tạm hết hàng
            </span>
          </div>
        )}
      </div>

      {/* Product Info */}
      <div className="flex flex-1 flex-col justify-between p-2.5">
        <div>
          <h3 className="line-clamp-2 text-[14px] font-bold leading-[1.34] tracking-[-0.01em] text-[#121833]">
            {product.name}
          </h3>
          <p className="mt-1 truncate text-[12px] font-medium text-[#4B5678]">
            {product.sku} · {defaultUnit.specificationLabel}
          </p>
          {!isContactOnly && product.promoBadge ? (
            <div className="mt-1 truncate rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#92400E]">
              {product.promoBadge}
            </div>
          ) : isContactOnly ? (
            <div className="mt-1 truncate rounded bg-[#F3F5FB] px-1.5 py-0.5 text-[11px] font-semibold text-[#323C5E]">
              Chỉ tra cứu &amp; tư vấn Dược sĩ
            </div>
          ) : (
            <div className="mt-1 h-[21px]" />
          )}
        </div>

        <div className="mt-1.5">
          {isContactOnly ? (
            <div className="pt-1">
              <button
                type="button"
                aria-label={`Liên hệ tư vấn ${product.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void chatZaloOA(
                    `Chào Dược sĩ NESPHAR, tôi cần liên hệ tư vấn sản phẩm ${product.sku} - ${product.name}`
                  );
                }}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0201FD] px-2.5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#0200CC] active:scale-95"
              >
                <PhoneCall size={13.5} strokeWidth={2.1} />
                <span>Liên hệ</span>
              </button>
            </div>
          ) : (
            <>
              {originalPrice > price ? (
                <div className="tabular-nums text-[12px] font-medium text-[#4B5678] line-through">
                  {formatVnd(originalPrice)}
                </div>
              ) : (
                <div className="h-[18px]" />
              )}

              <div className="mt-0.5 flex items-center justify-between gap-1">
                <div className="min-w-0 truncate">
                  <span className="tabular-nums text-[15.5px] font-extrabold text-[#0201FD]">
                    {formatVnd(price)}
                  </span>
                  <span className="text-[12px] font-medium text-[#323C5E]">
                    /{defaultUnit.unitName || product.baseUnit}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label={`Chọn số lượng thêm ${product.name} vào giỏ`}
                  disabled={!product.inStock}
                  onClick={(e) => {
                    e.stopPropagation();
                    openQuickAdd(product);
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E3EAFF] text-[#0201FD] transition-colors duration-150 hover:bg-[#0201FD] hover:text-white active:scale-95 disabled:opacity-40"
                >
                  <ShoppingCart size={15} strokeWidth={2} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </article>
  );
};
