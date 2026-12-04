import { CustomerTier, CustomerTierInfo, OrderStatus, Product, ProductUnitOption } from "@/types";

export const OFFICIAL_TAG_META: Record<
  string,
  { label: string; shortLabel: string; isRx?: boolean }
> = {
  "nhom-thiet-bi-vtyt": {
    label: "Nhóm Thiết bị & Vật tư y tế",
    shortLabel: "Thiết bị VTYT",
  },
  "nhom-my-pham": {
    label: "Nhóm Dược mỹ phẩm & Chăm sóc da",
    shortLabel: "Mỹ phẩm",
  },
  "nhom-thuoc-nhap-khau": {
    label: "Nhóm Nhập khẩu chính ngạch",
    shortLabel: "Nhập khẩu",
  },
  "nhom-tpbvsk-nhap-khau": {
    label: "Nhóm Thực phẩm bảo vệ sức khỏe",
    shortLabel: "Thực phẩm BVSK",
  },
  "nhom-thuoc-ke-don": {
    label: "Nhóm Thuốc kê đơn",
    shortLabel: "Thuốc kê đơn",
    isRx: true,
  },
  "nhom-thuoc-khong-ke-don": {
    label: "Nhóm Thuốc không kê đơn",
    shortLabel: "Không kê đơn",
  },
  "nhom-nhi-khoa": {
    label: "Nhóm Mẹ Và Bé",
    shortLabel: "Mẹ Và Bé",
  },
};

const MOM_BABY_KEYWORDS = [
  "pregnancy",
  "breastfeeding",
  "mẹ bầu",
  "bà bầu",
  "mang thai",
  "cho con bú",
  "phụ nữ có thai",
  "trẻ em",
  "trẻ nhỏ",
  "sơ sinh",
  "nhi khoa",
  "kids",
  "baby",
  "junior",
  "5-mthf",
];

const COSMETIC_KEYWORDS = [
  "vitamin e",
  "glutathione",
  "vcare white",
  "cysderm",
  "young care",
  "collagen",
  "ketoconazole",
  "mometasone",
  "panthenol",
  "atimupicin",
  "derminate",
  "trisula",
  "dưỡng da",
  "trắng da",
  "sáng da",
  "tóc",
  "móng",
  "mụn",
  "bôi ngoài da",
  "viêm da",
  "nấm da",
  "tinh dầu",
  "glycerin",
];

const VTYT_KEYWORDS = [
  "vật tư",
  "thiết bị",
  "băng ",
  "băng cá nhân",
  "băng cuộn",
  "gạc",
  "bông ",
  "khẩu trang",
  "nhiệt kế",
  "huyết áp",
  "máy đo",
  "bơm tiêm",
  "kim tiêm",
  "ống nghe",
  "bao cao su",
  "que thử",
  "tăm bông",
  "nước muối",
  "cồn ",
  "oxy già",
  "povidon",
  "sát khuẩn",
  "rửa tay",
  "túi chườm",
  "miếng dán",
  "dụng cụ",
  "hút mũi",
  "xịt mũi",
];

const DAPHARCO_OTC_MEDICINE_IDS = new Set([
  "dp-013",
  "dp-015",
  "dp-016",
  "dp-017",
  "dp-115",
  "dp-132",
  "dp-133",
  "dp-137",
  "dp-139",
  "dp-143",
]);

const DAPHARCO_TPBVSK_IDS = new Set([
  "dp-001",
  "dp-002",
  "dp-003",
  "dp-129",
  "dp-130",
]);

export type ProductRegulatoryKind =
  | "medicine_rx"
  | "medicine_otc"
  | "supplement"
  | "medical_device"
  | "cosmetic_care";

export interface ProductRegulatoryMeta {
  kind: ProductRegulatoryKind;
  badgeLabel: string;
  detailLabel: string;
  badgeBg: string;
  badgeText: string;
  canPurchaseOnline: boolean;
  legalNotice?: string;
}

export function getProductRegulatoryMeta(product: Product): ProductRegulatoryMeta {
  const tags = Array.isArray(product.tags) ? product.tags : [];
  const textBlob = `${product.name} ${product.shortSummary || ""} ${
    product.disclaimer || ""
  }`.toLowerCase();

  const isTpbvsk =
    product.categoryId === "cty-biocare" ||
    DAPHARCO_TPBVSK_IDS.has(product.id) ||
    tags.includes("nhom-tpbvsk-nhap-khau") ||
    textBlob.includes("thực phẩm bảo vệ sức khỏe") ||
    textBlob.includes("tpbvsk");

  if (isTpbvsk) {
    return {
      kind: "supplement",
      badgeLabel: "Thực phẩm BVSK",
      detailLabel: "Thực phẩm bảo vệ sức khỏe (TPBVSK)",
      badgeBg: "bg-[#DCFCE7]",
      badgeText: "text-[#166534]",
      canPurchaseOnline: true,
      legalNotice:
        "Thực phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.",
    };
  }

  const isRx =
    Boolean(product.isPrescription) || tags.includes("nhom-thuoc-ke-don");
  if (isRx) {
    return {
      kind: "medicine_rx",
      badgeLabel: "Thuốc kê đơn",
      detailLabel: "Thuốc kê đơn (Dược phẩm điều trị)",
      badgeBg: "bg-[#FFEDEA]",
      badgeText: "text-[#B42318]",
      canPurchaseOnline: false,
      legalNotice:
        "Sản phẩm thuộc nhóm Thuốc chữa bệnh: Ứng dụng không phát triển chức năng mua bán thuốc trực tuyến. Quý khách vui lòng nhấn nút Liên hệ để được Dược sĩ chuyên môn tư vấn.",
    };
  }

  const isVtytKeyword = VTYT_KEYWORDS.some((kw) => textBlob.includes(kw));
  const isCosmeticKeyword = COSMETIC_KEYWORDS.some((kw) => textBlob.includes(kw));

  const isOtcMed =
    product.categoryId === "cty-an-thien" ||
    DAPHARCO_OTC_MEDICINE_IDS.has(product.id) ||
    (tags.includes("nhom-thuoc-khong-ke-don") &&
      !tags.includes("nhom-thiet-bi-vtyt") &&
      !tags.includes("nhom-my-pham") &&
      !isVtytKeyword &&
      !isCosmeticKeyword &&
      (textBlob.includes("hoạt chất:") ||
        textBlob.includes("thuốc ") ||
        textBlob.includes("điều trị")));

  if (isOtcMed) {
    return {
      kind: "medicine_otc",
      badgeLabel: "Thuốc / Dược phẩm",
      detailLabel: "Thuốc không kê đơn (Dược phẩm)",
      badgeBg: "bg-[#FEF3C7]",
      badgeText: "text-[#92400E]",
      canPurchaseOnline: false,
      legalNotice:
        "Sản phẩm thuộc nhóm Thuốc / Dược phẩm: Ứng dụng không phát triển chức năng mua bán thuốc trực tuyến. Quý khách vui lòng nhấn nút Liên hệ để được Dược sĩ tư vấn.",
    };
  }

  if (tags.includes("nhom-thiet-bi-vtyt") || isVtytKeyword) {
    return {
      kind: "medical_device",
      badgeLabel: "Thiết bị & VTYT",
      detailLabel: "Thiết bị & Vật tư y tế",
      badgeBg: "bg-[#EDF2FF]",
      badgeText: "text-[#0201FD]",
      canPurchaseOnline: true,
    };
  }

  return {
    kind: "cosmetic_care",
    badgeLabel: "Mỹ phẩm & Chăm sóc",
    detailLabel: "Mỹ phẩm & Chăm sóc sức khỏe",
    badgeBg: "bg-[#EDF2FF]",
    badgeText: "text-[#0201FD]",
    canPurchaseOnline: true,
  };
}

export function isMedicineProduct(product: Product): boolean {
  return !getProductRegulatoryMeta(product).canPurchaseOnline;
}

export function matchesProductTag(product: Product, tagId: string): boolean {
  if (!tagId || tagId === "all") return true;
  const reg = getProductRegulatoryMeta(product);

  if (tagId === "nhom-thuoc-ke-don") {
    return reg.kind === "medicine_rx";
  }
  if (tagId === "nhom-thuoc-khong-ke-don") {
    return reg.kind === "medicine_otc";
  }
  if (tagId === "nhom-tpbvsk-nhap-khau") {
    return reg.kind === "supplement";
  }

  const tags = Array.isArray(product.tags) ? product.tags : [];
  if (tags.includes(tagId)) return true;

  if (tagId === "nhom-thiet-bi-vtyt") {
    return reg.kind === "medical_device";
  }

  if (tagId === "nhom-my-pham") {
    const blob = `${product.name} ${product.shortSummary || ""} ${(
      product.benefits || []
    ).join(" ")}`.toLowerCase();
    return reg.kind === "cosmetic_care" || COSMETIC_KEYWORDS.some((kw) => blob.includes(kw));
  }

  if (tagId === "nhom-thuoc-nhap-khau") {
    if (tags.includes("nhom-tpbvsk-nhap-khau") && product.categoryId === "cty-biocare") {
      return true;
    }
    const origin = (product.origin || "").toLowerCase();
    return Boolean(
      origin &&
        !origin.includes("việt nam") &&
        !origin.includes("viet nam") &&
        !origin.includes("trong nước")
    );
  }

  if (tagId === "nhom-nhi-khoa") {
    const blob = `${product.name} ${product.shortSummary || ""} ${(
      product.benefits || []
    ).join(" ")}`.toLowerCase();
    return MOM_BABY_KEYWORDS.some((kw) => blob.includes(kw));
  }

  return false;
}

export function isPrescriptionProduct(product: Product): boolean {
  return Boolean(
    product.isPrescription ||
      (Array.isArray(product.tags) && product.tags.indexOf("nhom-thuoc-ke-don") !== -1)
  );
}

export const CUSTOMER_TIERS: Record<CustomerTier, CustomerTierInfo> = {
  retail: {
    id: "retail",
    label: "Khách lẻ Thành viên",
    shortLabel: "Thành viên",
    discountPercent: 0,
    description: "Giá niêm yết ưu đãi trực tiếp cho khách hàng cá nhân & tích điểm đổi quà.",
  },
  clinic: {
    id: "clinic",
    label: "Đối tác Phòng khám",
    shortLabel: "Phòng khám (-8%)",
    discountPercent: 8,
    description: "Chiết khấu tự động 8% dành cho Phòng khám chuyên khoa đã xác thực.",
  },
  pharmacy: {
    id: "pharmacy",
    label: "Đối tác Nhà thuốc",
    shortLabel: "Nhà thuốc (-12%)",
    discountPercent: 12,
    description: "Bảng giá sỉ chiết khấu 12% dành cho Quầy thuốc / Nhà thuốc GPP.",
  },
  distributor: {
    id: "distributor",
    label: "Đại lý Phân phối",
    shortLabel: "Đại lý (-18%)",
    discountPercent: 18,
    description: "Bảng giá chiết khấu 18% theo hợp đồng Đại lý Dược phẩm NESPHAR.",
  },
};

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

export function calcDiscountPercent(price: number, originalPrice: number): number {
  if (!originalPrice || originalPrice <= price) return 0;
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

export function getUnitPriceForTier(
  product: Product,
  tier: CustomerTier,
  unitOption?: ProductUnitOption,
  overrideDiscountPercent?: number | null,
  quantity = 1
): { price: number; originalPrice: number } {
  const opt = unitOption || product.unitOptions[0];
  const multiplier = opt && opt.multiplier > 0 ? opt.multiplier : 1;
  const extraSave = opt?.extraSavePercent ? (100 - opt.extraSavePercent) / 100 : 1;
  const pct =
    typeof overrideDiscountPercent === "number"
      ? overrideDiscountPercent
      : CUSTOMER_TIERS[tier].discountPercent;
  const tierDiscount = (100 - Math.max(0, pct)) / 100;

  const standardPrice =
    Math.round((product.retailPrice * multiplier * extraSave * tierDiscount) / 100) * 100;
  const roundedOriginal =
    Math.round((product.originalPrice * multiplier) / 100) * 100;

  let finalPrice = standardPrice;
  if (Array.isArray(product.volumeTiers) && product.volumeTiers.length > 0) {
    const totalBaseUnits = Math.max(1, Math.round(quantity * multiplier));
    let matchedBracketPrice: number | null = null;
    for (let i = 0; i < product.volumeTiers.length; i += 1) {
      const vt = product.volumeTiers[i];
      if (
        totalBaseUnits >= vt.minQty &&
        (vt.maxQty === null || vt.maxQty === undefined || totalBaseUnits <= vt.maxQty)
      ) {
        matchedBracketPrice = vt.unitPrice;
      }
    }
    if (matchedBracketPrice && matchedBracketPrice > 0) {
      const bracketPrice = Math.round((matchedBracketPrice * multiplier) / 100) * 100;
      finalPrice = Math.min(standardPrice, bracketPrice);
    }
  }

  return {
    price: finalPrice,
    originalPrice: roundedOriginal,
  };
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; dotColor: string; chipBg: string; chipText: string }
> = {
  pending: {
    label: "Chờ xác nhận",
    dotColor: "#D97706",
    chipBg: "#FEF3C7",
    chipText: "#92400E",
  },
  confirmed: {
    label: "Đã xác nhận",
    dotColor: "#0284C7",
    chipBg: "#E0F2FE",
    chipText: "#075985",
  },
  shipping: {
    label: "Đang giao",
    dotColor: "#0201FD",
    chipBg: "#D6E2FF",
    chipText: "#0201FD",
  },
  completed: {
    label: "Hoàn thành",
    dotColor: "#15803D",
    chipBg: "#DCFCE7",
    chipText: "#166534",
  },
  cancelled: {
    label: "Đã hủy",
    dotColor: "#DC2626",
    chipBg: "#FEE2E2",
    chipText: "#991B1B",
  },
};
