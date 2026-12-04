import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAtomValue } from "jotai";
import {
  Award,
  Building2,
  CheckCircle2,
  ChevronRight,
  LayoutGrid,
  LogIn,
  Phone,
  Search,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  articlesAtom,
  bannersAtom,
  categoriesAtom,
  companyInfoAtom,
  productsAtom,
  productTagsAtom,
  userProfileAtom,
} from "@/state/store";
import {
  CUSTOMER_TIERS,
  formatVnd,
  getProductRegulatoryMeta,
  isPrescriptionProduct,
} from "@/utils/format";
import { BrandLogo } from "@/components/BrandLogo";
import {
  CategoryIcon,
  isCustomImageIconKey,
  resolveCompanyBrandLogo,
  ShortcutOrCategoryIconKey,
} from "@/components/CategoryIcon";
import { ProductCard } from "@/components/ProductCard";
import { ArticleCard } from "@/components/ArticleCard";
import { ZaloPreviewCapsule } from "@/components/ZaloPreviewCapsule";
import { useAppActions } from "@/hooks/useAppActions";

const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const user = useAtomValue(userProfileAtom);
  const products = useAtomValue(productsAtom);
  const categories = useAtomValue(categoriesAtom);
  const productTags = useAtomValue(productTagsAtom);
  const banners = useAtomValue(bannersAtom);
  const articles = useAtomValue(articlesAtom);
  const companyInfo = useAtomValue(companyInfoAtom);
  const { loginWithZalo } = useAppActions();

  const [scrolled, setScrolled] = useState(false);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    const onScroll = (e: Event) => {
      const target = e.target as HTMLElement | Document;
      const top =
        target instanceof HTMLElement ? target.scrollTop : window.scrollY;
      setScrolled(top > 48);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIdx((prev) => (prev + 1) % banners.length);
    }, 4800);
    return () => clearInterval(timer);
  }, [banners.length]);

  const currentBanner = banners[bannerIdx % Math.max(1, banners.length)] || banners[0];
  const tierInfo = CUSTOMER_TIERS[user.customerTier];

  const countByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < products.length; i += 1) {
      const cid = products[i].categoryId;
      map[cid] = (map[cid] || 0) + 1;
    }
    return map;
  }, [products]);

  const bioCareProducts = useMemo(
    () => products.filter((p) => p.categoryId === "cty-biocare").slice(0, 10),
    [products]
  );
  const dapharcoPromoProducts = useMemo(
    () =>
      products
        .filter(
          (p) =>
            p.categoryId === "cty-dapharco" &&
            getProductRegulatoryMeta(p).canPurchaseOnline
        )
        .slice(0, 10),
    [products]
  );
  const anThienOtcProducts = useMemo(
    () =>
      products
        .filter((p) => p.categoryId === "cty-an-thien" && !isPrescriptionProduct(p))
        .slice(0, 6),
    [products]
  );

  const policyArticles = articles.filter((a) => a.group === "policy");
  const aboutArticles = articles.filter((a) => a.group === "about");

  // 1 quick action (Ưu đãi) + 7 official product classification groups = 8 balanced icons (2x4)
  const HOME_TAG_ORDER: {
    id: string;
    fallbackLabel: string;
    fallbackIcon: ShortcutOrCategoryIconKey;
  }[] = [
    { id: "nhom-thuoc-ke-don", fallbackLabel: "Thuốc kê đơn", fallbackIcon: "rx" },
    { id: "nhom-thuoc-khong-ke-don", fallbackLabel: "Không kê đơn", fallbackIcon: "otc" },
    { id: "nhom-thuoc-nhap-khau", fallbackLabel: "Nhập khẩu", fallbackIcon: "imported" },
    { id: "nhom-tpbvsk-nhap-khau", fallbackLabel: "Thực phẩm BVSK", fallbackIcon: "supplement" },
    { id: "nhom-thiet-bi-vtyt", fallbackLabel: "Thiết bị VTYT", fallbackIcon: "vtyt" },
    { id: "nhom-my-pham", fallbackLabel: "Mỹ phẩm", fallbackIcon: "cosmetics" },
    { id: "nhom-nhi-khoa", fallbackLabel: "Mẹ Và Bé", fallbackIcon: "mom-baby" },
  ];

  const gridShortcuts: {
    key: string;
    label: string;
    iconKey: ShortcutOrCategoryIconKey;
    isRx?: boolean;
    onClick: () => void;
  }[] = [
      {
        key: "sc-voucher",
        label: "Ưu đãi",
        iconKey: "voucher",
        onClick: () => navigate("/vouchers"),
      },
      ...HOME_TAG_ORDER.map((spec) => {
        const tg = productTags.find((t) => t.id === spec.id);
        return {
          key: spec.id,
          label: tg?.shortName || spec.fallbackLabel,
          iconKey: (tg?.iconKey as ShortcutOrCategoryIconKey) || spec.fallbackIcon,
          isRx: spec.id === "nhom-thuoc-ke-don",
          onClick: () => navigate(`/categories?tag=${spec.id}`),
        };
      }),
    ];

  return (
    <div className="min-h-screen bg-[#F3F5FB] pb-24">
      {/* Top Zalo Mini App Header (Royal Pharma Blue #0201FD -> white on scroll) */}
      <header
        className={`sticky top-0 z-30 transition-colors duration-200 zmp-safe-top ${scrolled
          ? "border-b border-[#DCE1F0] bg-white text-[#121833]"
          : "bg-[#0201FD] text-white"
          }`}
      >
        <div className="flex h-[54px] items-center justify-between px-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <BrandLogo
              size={36}
              variant={scrolled ? "brand-box" : "light-box"}
            />
            <div className="min-w-0">
              <p
                className={`truncate text-[12px] font-medium leading-tight ${scrolled ? "text-[#323C5E]" : "text-[#EDF2FF]"
                  }`}
              >
                Hệ thống phân phối chuẩn GSP
              </p>
              <h1 className="truncate text-[15.5px] font-extrabold leading-snug tracking-[-0.015em]">
                {companyInfo.shortName}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="Tìm kiếm sản phẩm"
              onClick={() => navigate("/categories?focusSearch=1")}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${scrolled
                ? "bg-[#EDF2FF] text-[#0201FD] hover:bg-[#E3EAFF]"
                : "bg-white/15 text-white hover:bg-white/25"
                }`}
            >
              <Search size={18} strokeWidth={2.2} />
            </button>
            <ZaloPreviewCapsule tone={scrolled ? "on-light" : "on-dark"} />
          </div>
        </div>
      </header>

      {/* Hero Banner Slider */}
      <section aria-label="Chương trình nổi bật" className="relative">
        {currentBanner && (
          <div
            onClick={() => navigate(currentBanner.ctaLink)}
            className="relative min-h-[232px] w-full cursor-pointer overflow-hidden bg-[#E3EAFF]"
          >
            <div className="grid h-full grid-cols-12 items-center px-4 pb-9 pt-3.5">
              <div className="col-span-7 z-10 pr-2">
                <span className="inline-block rounded-full bg-[#0201FD] px-2.5 py-0.5 text-[11.5px] font-bold text-white">
                  {currentBanner.badge}
                </span>
                <p className="mt-1.5 line-clamp-2 text-[16.5px] font-extrabold leading-snug tracking-[-0.015em] text-[#0201FD]">
                  {currentBanner.title}
                </p>
                <ul className="mt-2 space-y-1">
                  {currentBanner.points.map((pt, i) => (
                    <li
                      key={i}
                      className="truncate rounded-full bg-[#0201FD] px-2.5 py-0.5 text-[12px] font-semibold text-white"
                    >
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="col-span-5 flex justify-end">
                <div className="h-[146px] w-[124px] overflow-hidden rounded-[999px] border-2 border-white bg-white">
                  <img
                    src={currentBanner.image}
                    alt={currentBanner.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label="Chuyển slide tiếp theo"
              onClick={(e) => {
                e.stopPropagation();
                setBannerIdx((prev) => (prev + 1) % Math.max(1, banners.length));
              }}
              className="tabular-nums absolute bottom-9 right-3 rounded-full bg-[#0201FD]/80 px-2.5 py-0.5 text-[11.5px] font-bold text-white"
            >
              {(bannerIdx % Math.max(1, banners.length)) + 1}/{banners.length}
            </button>
          </div>
        )}

        {/* Overlapping Member Loyalty & Zalo Login Card */}
        <div className={`relative z-20 px-3.5 ${currentBanner ? "-mt-7" : "pt-3.5"}`}>
          {user.zaloLoggedIn ? (
            <button
              type="button"
              onClick={() => navigate("/profile?openPoints=1")}
              className="flex w-full items-center justify-between rounded-2xl border border-[#DCE1F0] bg-white px-3.5 py-3 text-left transition-colors hover:border-[#7D9BFF]"
            >
              <div className="flex min-w-0 items-center gap-3">
                {user.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    onError={() => setAvatarFailed(true)}
                    className="h-11 w-11 shrink-0 rounded-full border border-[#BACBFF] object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0201FD] text-[15px] font-extrabold text-white">
                    {user.avatarInitials}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[16px] font-bold text-[#121833]">
                      {user.name}
                    </span>
                    <CheckCircle2
                      size={15}
                      className="shrink-0 text-[#0201FD]"
                      aria-label="Đã kết nối Zalo"
                    />
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-semibold text-[#323C5E]">
                    <Award size={14} className="text-[#D97706]" />
                    <span>{tierInfo.shortLabel}</span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 pl-2">
                <div className="text-right">
                  <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#4B5678]">
                    <Wallet size={12.5} className="text-[#0201FD]" />
                    <span>Ví tích điểm</span>
                  </div>
                  <div className="tabular-nums text-[16px] font-extrabold text-[#0201FD]">
                    {user.loyaltyPoints} điểm
                  </div>
                  {user.loyaltyPoints > 0 && (
                    <div className="tabular-nums text-[11.5px] font-semibold text-[#4B5678]">
                      ≈ {formatVnd(user.loyaltyPoints * 1000)}
                    </div>
                  )}
                </div>
                <ChevronRight size={17} className="text-[#4B5678]" />
              </div>
            </button>
          ) : (
            <div className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#BACBFF] bg-white px-3 py-3">
              <button
                type="button"
                onClick={() => navigate("/profile")}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EDF2FF] text-[13px] font-extrabold text-[#0201FD]">
                  Zalo
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[14.5px] font-bold text-[#121833]">
                    Đăng nhập thành viên
                  </div>
                  <div className="mt-0.5 truncate text-[12px] font-medium text-[#323C5E]">
                    Tặng{" "}
                    <strong className="font-bold text-[#0201FD]">
                      +50 điểm
                    </strong>{" "}
                    (= 50.000đ)
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void loginWithZalo()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#0201FD] px-2.5 py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-[#0200CC]"
              >
                <LogIn size={14} />
                <span>Đăng nhập</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 5 Cross-Category Tag Groups + Quick Utilities (2x4 Grid) */}
      <section
        aria-label="5 Nhóm phân loại nhanh & tiện ích"
        className="mt-2 border-y border-[#DCE1F0] bg-white px-2.5 py-4"
      >
        <div className="mb-3 flex items-center justify-between px-1">
          <span className="text-[13px] font-extrabold uppercase tracking-wide text-[#0201FD]">
            Nhóm phân loại sản phẩm
          </span>
          <span className="text-[12.5px] font-semibold text-[#4B5678]">Đa nhãn</span>
        </div>
        <div className="grid grid-cols-4 gap-x-1 gap-y-3.5">
          {gridShortcuts.map((item) => {
            const hasCustomArt = isCustomImageIconKey(item.iconKey);
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className="group flex flex-col items-center text-center"
              >
                <span
                  className={`flex h-[54px] w-[62px] items-center justify-center transition-transform duration-150 group-active:scale-95 ${hasCustomArt
                    ? ""
                    : item.isRx
                      ? "rounded-2xl bg-[#FFEDEA] group-hover:bg-[#FDD8D3]"
                      : "rounded-2xl bg-[#EDF2FF] group-hover:bg-[#E3EAFF]"
                    }`}
                >
                  <CategoryIcon
                    iconKey={item.iconKey}
                    size={hasCustomArt ? 50 : 24}
                  />
                </span>
                <span className="mt-1.5 line-clamp-2 text-[12px] font-semibold leading-[1.28] tracking-[-0.015em] text-[#121833]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 9 Partner Pharmaceutical Companies Grid */}
      <section className="mt-3 border-y border-[#DCE1F0] bg-white px-3.5 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Building2 size={17} className="text-[#0201FD]" />
            <h2 className="text-[16.5px] font-extrabold text-[#121833]">
              Danh mục theo Công ty ({categories.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate("/categories")}
            className="text-[13.5px] font-bold text-[#0201FD]"
          >
            Xem tất cả
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {categories.map((cat) => {
            const cnt = countByCategory[cat.id] || 0;
            const brandLogoSrc = resolveCompanyBrandLogo(cat.id, cat.shortName || cat.name);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate(`/categories?cat=${cat.id}`)}
                className="flex flex-col justify-between rounded-xl border border-[#DCE1F0] bg-white p-2 text-left transition-colors hover:border-[#0201FD] hover:bg-[#FAFBFF]"
              >
                <div className="flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-lg bg-white px-1 py-0.5">
                  {brandLogoSrc ? (
                    <img
                      src={brandLogoSrc}
                      alt={cat.name}
                      loading="lazy"
                      className="h-full w-full object-contain select-none"
                    />
                  ) : (
                    <div className="flex items-center gap-1.5 text-[#0201FD]">
                      <LayoutGrid size={16} strokeWidth={2.2} />
                      <span className="text-[13.5px] font-extrabold tracking-[-0.01em] text-[#121833]">
                        {cat.shortName}
                      </span>
                    </div>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between border-t border-[#F1F3FA] pt-1.5">
                  <span
                    className={`tabular-nums rounded px-1.5 py-0.5 text-[11.5px] font-bold ${cnt > 0
                      ? "bg-[#E3EAFF] text-[#0201FD]"
                      : "bg-[#EBEDEE] text-[#4B5678]"
                      }`}
                  >
                    {cnt > 0 ? `${cnt} SP` : "Sắp lên"}
                  </span>
                  <ChevronRight size={14} className="text-[#4B5678]" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Mid-Page Quality Assurance Banner */}
      <section className="px-3.5 pt-3.5">
        <div
          onClick={() => navigate("/policy/gioi-thieu-nesphar")}
          className="flex cursor-pointer items-center justify-between gap-3 overflow-hidden rounded-2xl border border-[#BACBFF] bg-[#E8EFFF] p-3.5"
        >
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-extrabold uppercase text-[#0201FD]">
              <ShieldCheck size={15} className="shrink-0" />
              <span>CHUẨN GSP / FEFO HÀ TĨNH</span>
            </div>
            <p className="mt-1 text-[14px] font-bold text-[#121833]">
              Phân loại rõ Kê đơn (Rx) · Không kê đơn · Nhập khẩu
            </p>
            <p className="mt-0.5 line-clamp-2 text-[12.5px] font-medium leading-relaxed text-[#323C5E]">
              Kiểm soát chặt Số lô, Hạn dùng và tự động áp giá sỉ bậc thang cho Nhà thuốc, Quầy thuốc đối tác.
            </p>
            <div className="mt-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0201FD] px-2.5 py-0.5 text-[11.5px] font-bold text-white">
              <Phone size={11.5} className="shrink-0" />
              <span>Hotline DS: {companyInfo.hotlineDisplay}</span>
            </div>
          </div>

          {products.length >= 2 && (
            <div className="flex shrink-0 -space-x-2.5 pr-1">
              <img
                src={products[0].images[0]}
                alt="BioCare"
                className="h-16 w-14 -rotate-6 rounded-lg border-2 border-white bg-white object-contain"
              />
              <img
                src={(products[4] || products[1]).images[0]}
                alt="Dr.life"
                className="z-10 h-16 w-14 rotate-3 rounded-lg border-2 border-white bg-white object-contain"
              />
            </div>
          )}
        </div>
      </section>

      {/* Section 1: Công ty BioCare (TPBVSK Nhập khẩu - Giá sỉ bậc thang) */}
      {bioCareProducts.length > 0 && (
        <section className="mt-5">
          <div className="flex items-center justify-between px-3.5">
            <div>
              <h2 className="text-[17.5px] font-extrabold text-[#121833]">
                Công ty BioCare · Nhập khẩu
              </h2>
              <p className="text-[12.5px] font-medium text-[#4B5678]">
                Thực phẩm bảo vệ sức khỏe (TPBVSK) · Ưu đãi giá 1–5 · 6–20 · 21+ hộp
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/categories?cat=cty-biocare")}
              className="shrink-0 text-[13.5px] font-bold text-[#0201FD]"
            >
              Xem {countByCategory["cty-biocare"] || 33} SP
            </button>
          </div>

          <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto px-3.5 pb-1">
            {bioCareProducts.map((product) => (
              <ProductCard key={product.id} product={product} compactWidth />
            ))}
          </div>
        </section>
      )}

      {/* Section 2: Công ty Dapharco (CTKM Mua X Tặng Y) */}
      {dapharcoPromoProducts.length > 0 && (
        <section className="mt-5">
          <div className="flex items-center justify-between px-3.5">
            <div>
              <h2 className="text-[17.5px] font-extrabold text-[#121833]">
                CTKM Công ty Dapharco
              </h2>
              <p className="text-[12.5px] font-medium text-[#4B5678]">
                TPBVSK Nhập khẩu, Vật tư y tế, Sát khuẩn & Tinh dầu
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/categories?cat=cty-dapharco")}
              className="shrink-0 text-[13.5px] font-bold text-[#0201FD]"
            >
              Xem {countByCategory["cty-dapharco"] || 143} SP
            </button>
          </div>

          <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto px-3.5 pb-1">
            {dapharcoPromoProducts.map((product) => (
              <ProductCard key={product.id} product={product} compactWidth />
            ))}
          </div>
        </section>
      )}

      {/* Section 3: Công ty An Thiên (OTC & Nhi khoa nổi bật) */}
      {anThienOtcProducts.length > 0 && (
        <section className="mt-5 px-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[17.5px] font-extrabold text-[#121833]">
                Dược phẩm Công ty An Thiên
              </h2>
              <p className="text-[12.5px] font-medium text-[#4B5678]">
                Danh mục Thuốc GMP-WHO · Chỉ tra cứu &amp; nhấn Liên hệ Dược sĩ
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/categories?cat=cty-an-thien")}
              className="shrink-0 text-[13.5px] font-bold text-[#0201FD]"
            >
              Xem {countByCategory["cty-an-thien"] || 191} SP
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {anThienOtcProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {/* Section: Điều khoản sử dụng */}
      <section className="mt-6">
        <div className="flex items-center justify-between px-3.5">
          <h2 className="text-[17.5px] font-extrabold text-[#121833]">
            Điều khoản sử dụng
          </h2>
          <button
            type="button"
            onClick={() => navigate("/policy/dieu-khoan-chinh-sach")}
            className="text-[13.5px] font-bold text-[#0201FD] hover:underline"
          >
            Xem tất cả
          </button>
        </div>

        <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-3.5 pb-1">
          {policyArticles.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      </section>

      {/* Section: VỀ CHÚNG TÔI */}
      <section className="mt-6 pb-4">
        <div className="flex items-center justify-between px-3.5">
          <h2 className="text-[17.5px] font-extrabold uppercase text-[#121833]">
            Về chúng tôi
          </h2>
          <button
            type="button"
            onClick={() => navigate("/policy/thong-tin-lien-he")}
            className="text-[13.5px] font-bold text-[#0201FD] hover:underline"
          >
            Xem tất cả
          </button>
        </div>

        <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto px-3.5 pb-1">
          {aboutArticles.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      </section>
    </div>
  );
};

export default HomePage;
