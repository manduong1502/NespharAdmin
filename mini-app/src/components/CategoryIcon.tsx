import React from "react";
import {
  Activity,
  HeartHandshake,
  Newspaper,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import catStoreIcon from "@/static/icons/cat-store.png";
import catVoucherIcon from "@/static/icons/cat-voucher.png";
import catVtytIcon from "@/static/icons/cat-vtyt.png";
import catCosmeticsIcon from "@/static/icons/cat-cosmetics.png";
import catImportedIcon from "@/static/icons/cat-imported.png";
import catSupplementIcon from "@/static/icons/cat-supplement.png";
import catRxIcon from "@/static/icons/cat-rx.png";
import catOtcIcon from "@/static/icons/cat-otc.png";
import catMomBabyIcon from "@/static/icons/cat-mom-baby.png";

import biocareLogo from "@/static/brands/biocare.png";
import dapharcoLogo from "@/static/brands/dapharco.png";
import tw3Logo from "@/static/brands/tw3.png";
import anthienLogo from "@/static/brands/anthien.png";
import phuthaiLogo from "@/static/brands/phuthai.png";
import minhcuongLogo from "@/static/brands/minhcuong.png";
import namvietLogo from "@/static/brands/namviet.png";
import phenikaaLogo from "@/static/brands/phenikaa.png";

export const COMPANY_BRAND_LOGOS: Record<string, string> = {
  "cty-biocare": biocareLogo,
  "cty-dapharco": dapharcoLogo,
  "cty-duoc-tw3": tw3Logo,
  "cty-an-thien": anthienLogo,
  "cty-phu-thai": phuthaiLogo,
  "cty-minh-cuong": minhcuongLogo,
  "cty-nam-viet": namvietLogo,
  "cty-phenikaa": phenikaaLogo,
};

export function resolveCompanyBrandLogo(
  categoryId: string,
  nameOrShortName = ""
): string | null {
  if (COMPANY_BRAND_LOGOS[categoryId]) {
    return COMPANY_BRAND_LOGOS[categoryId];
  }
  const key = `${categoryId} ${nameOrShortName}`.toLowerCase();
  if (key.includes("biocare")) return biocareLogo;
  if (key.includes("dapharco")) return dapharcoLogo;
  if (key.includes("tw3") || key.includes("trung ương 3")) return tw3Logo;
  if (key.includes("an thiên") || key.includes("an thien")) return anthienLogo;
  if (key.includes("phú thái") || key.includes("phu thai")) return phuthaiLogo;
  if (key.includes("minh cường") || key.includes("minh cuong")) return minhcuongLogo;
  if (key.includes("nam việt") || key.includes("nam viet") || key.includes("naviphar")) return namvietLogo;
  if (key.includes("phenikaa")) return phenikaaLogo;
  return null;
}

export type ShortcutOrCategoryIconKey =
  | "store"
  | "voucher"
  | "vtyt"
  | "news"
  | "contact"
  | "cosmetics"
  | "imported"
  | "supplement"
  | "rx"
  | "otc"
  | "derma"
  | "medical-supply"
  | "device"
  | "mom-baby"
  | "personal-care";

export function isCustomImageIconKey(iconKey: ShortcutOrCategoryIconKey): boolean {
  return (
    iconKey === "store" ||
    iconKey === "voucher" ||
    iconKey === "vtyt" ||
    iconKey === "cosmetics" ||
    iconKey === "imported" ||
    iconKey === "supplement" ||
    iconKey === "rx" ||
    iconKey === "otc" ||
    iconKey === "mom-baby"
  );
}

interface CategoryIconProps {
  iconKey: ShortcutOrCategoryIconKey;
  active?: boolean;
  size?: number;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  iconKey,
  active = false,
  size = 26,
}) => {
  const strokeColor = active ? "#0201FD" : "#0201FD";
  const commonProps = {
    size,
    strokeWidth: 1.9,
    color: strokeColor,
  };
  const circleImgStyle = { width: size, height: size };
  const squircleImgStyle = {
    width: Math.round(size * 0.96),
    height: Math.round(size * 0.96),
  };
  const storeImgStyle = {
    width: Math.round(size * 0.96),
    height: Math.round(size * 0.96),
  };
  const rectImgStyle = {
    width: Math.round(size * 1.1),
    height: Math.round(size * 0.96),
  };
  const voucherImgStyle = {
    width: Math.round(size * 1.24),
    height: Math.round(size * 1.08),
  };

  switch (iconKey) {
    case "store":
      return (
        <img
          src={catStoreIcon}
          alt="Cửa hàng NESPHAR"
          style={storeImgStyle}
          className="object-contain select-none"
        />
      );
    case "cosmetics":
      return (
        <img
          src={catCosmeticsIcon}
          alt="Mỹ phẩm"
          style={circleImgStyle}
          className="object-contain select-none"
        />
      );
    case "imported":
      return (
        <img
          src={catImportedIcon}
          alt="Nhập khẩu"
          style={circleImgStyle}
          className="object-contain select-none"
        />
      );
    case "supplement":
      return (
        <img
          src={catSupplementIcon}
          alt="Thực phẩm BVSK"
          style={squircleImgStyle}
          className="object-contain select-none"
        />
      );
    case "rx":
    case "medical-supply":
      return (
        <img
          src={catRxIcon}
          alt="Thuốc kê đơn"
          style={circleImgStyle}
          className="object-contain select-none"
        />
      );
    case "otc":
      return (
        <img
          src={catOtcIcon}
          alt="Không kê đơn"
          style={circleImgStyle}
          className="object-contain select-none"
        />
      );
    case "voucher":
      return (
        <img
          src={catVoucherIcon}
          alt="Ưu đãi"
          style={voucherImgStyle}
          className="object-contain select-none"
        />
      );
    case "vtyt":
      return (
        <img
          src={catVtytIcon}
          alt="Thiết bị VTYT"
          style={rectImgStyle}
          className="object-contain select-none"
        />
      );
    case "news":
      return <Newspaper {...commonProps} />;
    case "contact":
      return <HeartHandshake {...commonProps} />;
    case "derma":
      return <Sparkles {...commonProps} />;
    case "device":
      return <Stethoscope {...commonProps} />;
    case "mom-baby":
      return (
        <img
          src={catMomBabyIcon}
          alt="Mẹ Và Bé"
          style={circleImgStyle}
          className="object-contain select-none"
        />
      );
    case "personal-care":
    default:
      return <Activity {...commonProps} />;
  }
};
