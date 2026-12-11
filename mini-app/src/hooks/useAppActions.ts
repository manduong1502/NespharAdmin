import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  addressesAtom,
  cartAtom,
  companyInfoAtom,
  customerIdAtom,
  loyaltyHistoryAtom,
  ordersAtom,
  quickAddProductAtom,
  selectedAddressIdAtom,
  supportDefaultTopicAtom,
  supportModalOpenAtom,
  toastMessageAtom,
  userProfileAtom,
  zaloIdAtom,
  zaloLoginModalAtom,
} from "@/state/store";
import { Product } from "@/types";
import { getProductRegulatoryMeta } from "@/utils/format";
import { loginWithZaloApi, syncMiniAppPhoneApi } from "@/services/api";
import {
  authorize,
  createShortcut,
  getAccessToken,
  getPhoneNumber,
  getUserInfo,
  openChat,
  openPhone,
  openShareSheet,
} from "zmp-sdk/apis";

let toastTimer: ReturnType<typeof setTimeout> | null = null;

function computeInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export function useAppActions() {
  const [cart, setCart] = useAtom(cartAtom);
  const [customerId, setCustomerId] = useAtom(customerIdAtom);
  const [zaloId, setZaloId] = useAtom(zaloIdAtom);
  const [user, setUser] = useAtom(userProfileAtom);
  const [, setAddresses] = useAtom(addressesAtom);
  const [, setSelectedAddressId] = useAtom(selectedAddressIdAtom);
  const [, setOrders] = useAtom(ordersAtom);
  const [, setLoyaltyHistory] = useAtom(loyaltyHistoryAtom);
  const setZaloLoginModal = useSetAtom(zaloLoginModalAtom);
  const setQuickAddProduct = useSetAtom(quickAddProductAtom);
  const companyInfo = useAtomValue(companyInfoAtom);
  const setToast = useSetAtom(toastMessageAtom);
  const setSupportOpen = useSetAtom(supportModalOpenAtom);
  const setSupportTopic = useSetAtom(supportDefaultTopicAtom);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      setToast(null);
    }, 2400);
  };

  const openQuickAdd = (product: Product) => {
    const regMeta = getProductRegulatoryMeta(product);
    if (!regMeta.canPurchaseOnline) {
      showToast("Sản phẩm thuộc nhóm Thuốc — Chuyển sang Liên hệ Dược sĩ NESPHAR");
      void chatZaloOA(
        `Chào Dược sĩ NESPHAR, tôi cần liên hệ tư vấn sản phẩm ${product.sku} - ${product.name}`
      );
      return;
    }
    if (!product.inStock) {
      showToast("Sản phẩm hiện tạm hết hàng, vui lòng liên hệ Dược sĩ!");
      return;
    }
    setQuickAddProduct(product);
  };

  const addToCart = (
    product: Product,
    unitOptionId?: string,
    qty = 1,
    silent = false
  ) => {
    const regMeta = getProductRegulatoryMeta(product);
    if (!regMeta.canPurchaseOnline) {
      showToast("Sản phẩm thuộc nhóm Thuốc — Chuyển sang Liên hệ Dược sĩ NESPHAR");
      void chatZaloOA(
        `Chào Dược sĩ NESPHAR, tôi cần liên hệ tư vấn sản phẩm ${product.sku} - ${product.name}`
      );
      return false;
    }
    if (!product.inStock) {
      showToast("Sản phẩm hiện tạm hết hàng, vui lòng liên hệ Dược sĩ!");
      return false;
    }
    const targetUnit =
      product.unitOptions.find((u) => u.id === unitOptionId) ||
      product.unitOptions[0] || {
        id: "u-default",
        unitName: product.baseUnit || "Hộp",
      };
    const targetUnitId = targetUnit.id;
    const existingIdx = cart.findIndex(
      (c) => c.productId === product.id && c.unitOptionId === targetUnitId
    );
    if (existingIdx >= 0) {
      const updated = [...cart];
      updated[existingIdx] = {
        ...updated[existingIdx],
        quantity: updated[existingIdx].quantity + qty,
        checked: true,
      };
      setCart(updated);
    } else {
      setCart([
        ...cart,
        {
          productId: product.id,
          unitOptionId: targetUnitId,
          quantity: qty,
          checked: true,
        },
      ]);
    }
    if (!silent) {
      const shortName =
        product.name.length > 32 ? `${product.name.slice(0, 32)}…` : product.name;
      showToast(
        `Đã thêm ${qty} ${targetUnit.unitName || product.baseUnit} "${shortName}" vào giỏ`
      );
    }
    return true;
  };

  const callHotline = async () => {
    try {
      await openPhone({ phoneNumber: companyInfo.hotline });
    } catch {
      window.location.href = `tel:${companyInfo.hotline}`;
      showToast(`Đang kết nối Hotline ${companyInfo.hotlineDisplay}`);
    }
  };

  const chatZaloOA = async (message?: string) => {
    try {
      await openChat({
        type: "oa",
        id: companyInfo.zaloOaId,
        message: message || "Xin chào Dược sĩ NESPHAR, tôi cần tư vấn sản phẩm!",
      });
    } catch {
      setSupportOpen(true);
      showToast("Mở kênh tư vấn Dược sĩ Zalo OA NESPHAR");
    }
  };

  const shareContent = async (title: string, description?: string) => {
    try {
      await openShareSheet({
        type: "link",
        data: {
          link: window.location.href,
          chatOnly: false,
        },
      });
    } catch {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast(`Đã sao chép liên kết chia sẻ: ${title}`);
      } catch {
        showToast(description || `Đã sẵn sàng chia sẻ "${title}" qua Zalo`);
      }
    }
  };

  const pinHomeShortcut = async () => {
    try {
      await createShortcut({
        params: {
          utm_source: "zalo_shortcut",
        },
      });
      showToast("Đã gửi yêu cầu tạo lối tắt NESPHAR ra Màn hình chính");
    } catch {
      showToast("Tính năng tạo lối tắt hoạt động trực tiếp trên ứng dụng Zalo điện thoại");
    }
  };

  // Optional Profile Personalization (scope.userInfo + Access Token ONLY — NEVER requests phone)
  const syncZaloDisplayProfile = async () => {
    try {
      await authorize({ scopes: ["scope.userInfo"] }).catch(() => null);
      const [uRes, aRes] = await Promise.all([
        getUserInfo({ autoRequestPermission: true }).catch(() => null),
        getAccessToken({}).catch(() => ""),
      ]);
      const sdkUserId = String(uRes?.userInfo?.id || "").trim();
      const sdkName = String(uRes?.userInfo?.name || "").trim();
      const sdkAvatar = String(uRes?.userInfo?.avatar || "").trim();
      const accessToken = typeof aRes === "string" ? aRes.trim() : "";

      if (!sdkName && !accessToken) {
        showToast("Bạn có thể nhập trực tiếp họ tên hiển thị bên dưới");
        return null;
      }

      const apiRes = await loginWithZaloApi({
        customerId,
        zaloId: sdkUserId || zaloId || undefined,
        name: sdkName || undefined,
        avatarUrl: sdkAvatar || undefined,
        accessToken: accessToken || undefined,
      });

      if (apiRes?.customer) {
        setCustomerId(apiRes.customer.id);
        if (apiRes.customer.zaloId) setZaloId(apiRes.customer.zaloId);
        setUser({
          name: apiRes.customer.name || sdkName || user.name,
          avatarUrl: apiRes.customer.avatarUrl || sdkAvatar || user.avatarUrl || "",
          avatarInitials: computeInitials(
            apiRes.customer.name || sdkName || user.name
          ),
          zaloLoggedIn: true,
          welcomeBonusClaimed: Boolean(apiRes.customer.welcomeBonusClaimed),
          phone: apiRes.customer.phone,
          phoneLinked: apiRes.customer.phoneLinked,
          loyaltyPoints: apiRes.customer.loyaltyPoints,
          customerTier: apiRes.customer.customerTier,
          customDiscountPercent: apiRes.customer.customDiscountPercent ?? null,
          businessName: apiRes.customer.businessName,
          birthday: apiRes.customer.birthday || user.birthday || "",
        });
        showToast("Đã cập nhật tên & ảnh đại diện từ Zalo");
        return {
          name: apiRes.customer.name || sdkName,
          avatarUrl: apiRes.customer.avatarUrl || sdkAvatar,
        };
      }

      if (sdkName) {
        setUser({
          name: sdkName,
          avatarUrl: sdkAvatar || user.avatarUrl || "",
          avatarInitials: computeInitials(sdkName),
          zaloLoggedIn: true,
        });
        showToast("Đã cập nhật tên & ảnh đại diện");
        return { name: sdkName, avatarUrl: sdkAvatar };
      }
    } catch {
      // Ignore outside Zalo container
    }
    return null;
  };

  // Official Zalo Policy 6.5 ("Liên kết tài khoản"):
  // Performed ONLY after the user is already logged in by default via Access Token,
  // linking their Zalo phone number with an existing NESPHAR customer / GPP pharmacy account.
  const linkZaloPhone = async (fallbackPhone?: string) => {
    let phoneToken = "";
    let accessToken = "";
    let directSdkPhone = "";
    try {
      await authorize({ scopes: ["scope.userPhonenumber"] }).catch(() => null);
      const [pVal, aVal] = await Promise.all([
        getPhoneNumber({}).catch(() => null),
        getAccessToken({}).catch(() => ""),
      ]);
      if (pVal) {
        phoneToken = pVal.token || "";
        directSdkPhone = pVal.number || "";
      }
      if (typeof aVal === "string") {
        accessToken = aVal;
      }
    } catch {
      // Fallback to manual account-linking dialog
    }

    const candidatePhone = directSdkPhone || fallbackPhone || "";
    if (!candidatePhone && !phoneToken) {
      setZaloLoginModal({ open: true, mode: "phone" });
      return false;
    }

    try {
      const synced = await syncMiniAppPhoneApi({
        customerId,
        zaloId: zaloId || undefined,
        phone: candidatePhone || undefined,
        name: user.name,
        accessToken: accessToken || undefined,
        phoneToken: phoneToken || undefined,
      });
      if (synced?.customer) {
        setCustomerId(synced.customer.id);
        setUser({
          name: synced.customer.name,
          avatarUrl: synced.customer.avatarUrl || user.avatarUrl || "",
          avatarInitials: computeInitials(synced.customer.name),
          zaloLoggedIn: true,
          welcomeBonusClaimed: Boolean(synced.customer.welcomeBonusClaimed),
          phone: synced.customer.phone,
          phoneLinked: true,
          loyaltyPoints: synced.customer.loyaltyPoints,
          customerTier: synced.customer.customerTier,
          customDiscountPercent: synced.customer.customDiscountPercent ?? null,
          businessName: synced.customer.businessName,
          birthday: synced.customer.birthday || user.birthday || "",
        });
        if (synced.addresses.length > 0) {
          setAddresses(synced.addresses);
          const def =
            synced.addresses.find((a) => a.isDefault) || synced.addresses[0];
          if (def) setSelectedAddressId(def.id);
        }
        if (synced.orders.length > 0) setOrders(synced.orders);
        if (synced.loyaltyHistory) setLoyaltyHistory(synced.loyaltyHistory);
        showToast("Liên kết tài khoản NESPHAR thành công!");
        return true;
      }
    } catch {
      // If server needs phone input when ZALO_APP_SECRET is not set, open Linking modal
    }

    setZaloLoginModal({ open: true, mode: "phone" });
    return false;
  };

  return {
    addToCart,
    openQuickAdd,
    showToast,
    callHotline,
    chatZaloOA,
    shareContent,
    pinHomeShortcut,
    syncZaloDisplayProfile,
    linkZaloPhone,
    openAccountLinkModal: () => setZaloLoginModal({ open: true, mode: "phone" }),
    openSupportSheet: (defaultTopicOrEvent?: unknown) => {
      if (
        defaultTopicOrEvent === "tu-van" ||
        defaultTopicOrEvent === "bao-gia-si" ||
        defaultTopicOrEvent === "gop-y"
      ) {
        setSupportTopic(defaultTopicOrEvent);
      } else {
        setSupportTopic("tu-van");
      }
      setSupportOpen(true);
    },
  };
}
