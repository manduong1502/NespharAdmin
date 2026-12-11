import React, { useCallback, useEffect, useRef } from "react";
import { useAtom, useSetAtom } from "jotai";
import { getAccessToken, getUserInfo } from "zmp-sdk/apis";
import {
  addressesAtom,
  articlesAtom,
  backendSyncedAtom,
  bannersAtom,
  categoriesAtom,
  companyInfoAtom,
  customerIdAtom,
  loyaltyHistoryAtom,
  notificationsAtom,
  ordersAtom,
  paymentConfigAtom,
  productsAtom,
  productTagsAtom,
  selectedAddressIdAtom,
  tierDiscountsAtom,
  userProfileAtom,
  vouchersAtom,
  zaloIdAtom,
} from "@/state/store";
import { NESPHAR_INFO, PRODUCT_TAGS } from "@/data/mockData";
import { fetchMiniAppBootstrap, loginWithZaloApi } from "@/services/api";

function computeInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export const BackendSyncBridge: React.FC = () => {
  const [customerId, setCustomerId] = useAtom(customerIdAtom);
  const [zaloId, setZaloId] = useAtom(zaloIdAtom);
  const [user, setUser] = useAtom(userProfileAtom);
  const setProducts = useSetAtom(productsAtom);
  const setCategories = useSetAtom(categoriesAtom);
  const setProductTags = useSetAtom(productTagsAtom);
  const setBanners = useSetAtom(bannersAtom);
  const setVouchers = useSetAtom(vouchersAtom);
  const setArticles = useSetAtom(articlesAtom);
  const setCompanyInfo = useSetAtom(companyInfoAtom);
  const setPaymentConfig = useSetAtom(paymentConfigAtom);
  const setTierDiscounts = useSetAtom(tierDiscountsAtom);
  const setAddresses = useSetAtom(addressesAtom);
  const setSelectedAddressId = useSetAtom(selectedAddressIdAtom);
  const setOrders = useSetAtom(ordersAtom);
  const setLoyaltyHistory = useSetAtom(loyaltyHistoryAtom);
  const setNotifications = useSetAtom(notificationsAtom);
  const setBackendSynced = useSetAtom(backendSyncedAtom);

  const userRef = useRef(user);
  userRef.current = user;
  const customerIdRef = useRef(customerId);
  customerIdRef.current = customerId;
  const zaloIdRef = useRef(zaloId);
  zaloIdRef.current = zaloId;
  const autoAuthDoneRef = useRef(false);

  // Official Zalo Default Authentication Flow (https://miniapp.zaloplatforms.com/intro/authen-user/):
  // Silently authenticates the user by default using Access Token (NEVER requests phone permission on login, NEVER prompts popup).
  useEffect(() => {
    if (autoAuthDoneRef.current) return;
    autoAuthDoneRef.current = true;
    let active = true;

    (async () => {
      let accessToken = "";
      let sdkZaloId = "";
      let sdkName = "";
      let sdkAvatar = "";

      try {
        const [tokenRes, infoRes] = await Promise.all([
          getAccessToken({}).catch(() => ""),
          getUserInfo({ autoRequestPermission: false }).catch(() => null),
        ]);
        if (typeof tokenRes === "string") {
          accessToken = tokenRes.trim();
        }
        if (infoRes?.userInfo) {
          sdkZaloId = String(infoRes.userInfo.id || "").trim();
          sdkName = String(infoRes.userInfo.name || "").trim();
          sdkAvatar = String(infoRes.userInfo.avatar || "").trim();
        }
      } catch {
        // Running outside Zalo native container (e.g., desktop preview)
      }

      if (!active) return;

      if (sdkZaloId && sdkZaloId !== zaloIdRef.current) {
        setZaloId(sdkZaloId);
      }

      try {
        const authRes = await loginWithZaloApi({
          customerId: customerIdRef.current,
          zaloId: sdkZaloId || zaloIdRef.current || undefined,
          name: sdkName || undefined,
          avatarUrl: sdkAvatar || undefined,
          accessToken: accessToken || undefined,
        });

        if (!active || !authRes?.customer) return;

        if (authRes.customer.id !== customerIdRef.current) {
          setCustomerId(authRes.customer.id);
        }
        if (authRes.customer.zaloId && authRes.customer.zaloId !== zaloIdRef.current) {
          setZaloId(authRes.customer.zaloId);
        }
        setUser({
          name: authRes.customer.name || sdkName || userRef.current.name,
          avatarUrl:
            authRes.customer.avatarUrl || sdkAvatar || userRef.current.avatarUrl || "",
          avatarInitials: computeInitials(
            authRes.customer.name || sdkName || userRef.current.name
          ),
          zaloLoggedIn: true,
          welcomeBonusClaimed: Boolean(authRes.customer.welcomeBonusClaimed),
          phone: authRes.customer.phone,
          phoneLinked: Boolean(authRes.customer.phoneLinked),
          loyaltyPoints: authRes.customer.loyaltyPoints,
          customerTier: authRes.customer.customerTier,
          customDiscountPercent: authRes.customer.customDiscountPercent ?? null,
          businessName: authRes.customer.businessName,
          birthday: authRes.customer.birthday || userRef.current.birthday || "",
        });
        if (authRes.addresses?.length) {
          setAddresses(authRes.addresses);
          const def =
            authRes.addresses.find((a) => a.isDefault) || authRes.addresses[0];
          if (def) setSelectedAddressId(def.id);
        }
        if (authRes.orders) setOrders(authRes.orders);
        if (authRes.loyaltyHistory) setLoyaltyHistory(authRes.loyaltyHistory);
      } catch {
        // Offline fallback keeps default member profile active
        if (sdkName) {
          setUser({
            name: sdkName,
            avatarUrl: sdkAvatar || userRef.current.avatarUrl || "",
            avatarInitials: computeInitials(sdkName),
            zaloLoggedIn: true,
          });
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [
    setAddresses,
    setCustomerId,
    setLoyaltyHistory,
    setOrders,
    setSelectedAddressId,
    setUser,
    setZaloId,
  ]);

  const syncNow = useCallback(async () => {
    try {
      const curUser = userRef.current;
      const curCustId = customerIdRef.current;
      const curZid = zaloIdRef.current;

      const data = await fetchMiniAppBootstrap(
        curCustId,
        curUser.phoneLinked ? curUser.phone : undefined,
        curZid || undefined
      );
      if (!data) return;

      if (data.products?.length) setProducts(data.products);
      if (data.categories?.length) {
        const biocareList = data.categories.filter((c) => c.id === "cty-biocare");
        const khacList = data.categories.filter((c) => c.id === "khac");
        const mainCompanies = data.categories.filter(
          (c) => c.id !== "cty-biocare" && c.id !== "khac"
        );
        setCategories([...mainCompanies, ...biocareList, ...khacList]);
      }
      if (data.productTags?.length) {
        const canonicalIds = new Set(PRODUCT_TAGS.map((t) => t.id));
        const extraServerTags = data.productTags.filter(
          (t) => !canonicalIds.has(t.id)
        );
        setProductTags([...PRODUCT_TAGS, ...extraServerTags]);
      }
      if (Array.isArray(data.banners)) setBanners(data.banners);
      if (Array.isArray(data.vouchers)) setVouchers(data.vouchers);
      if (data.articles?.length) setArticles(data.articles);

      if (data.companyInfo && Object.keys(data.companyInfo).length > 0) {
        setCompanyInfo({
          ...NESPHAR_INFO,
          companyName: data.companyInfo.companyName || NESPHAR_INFO.companyName,
          shortName: data.companyInfo.shortName || NESPHAR_INFO.shortName,
          taxCode: data.companyInfo.taxCode || NESPHAR_INFO.taxCode,
          representative:
            data.companyInfo.representative || NESPHAR_INFO.representative,
          address: data.companyInfo.address || NESPHAR_INFO.address,
          hotline: data.companyInfo.hotline || NESPHAR_INFO.hotline,
          hotlineDisplay:
            data.companyInfo.hotlineDisplay || NESPHAR_INFO.hotlineDisplay,
          secondaryHotline:
            data.companyInfo.secondaryHotline || NESPHAR_INFO.secondaryHotline,
          email: data.companyInfo.email || NESPHAR_INFO.email,
          zaloOaId: data.companyInfo.zaloOaId || NESPHAR_INFO.zaloOaId,
          workingHours:
            data.companyInfo.workingHours || NESPHAR_INFO.workingHours,
        });
      }

      if (data.paymentConfig) {
        setPaymentConfig(data.paymentConfig);
      }

      if (data.tierDiscounts) {
        setTierDiscounts({
          retail: Number(data.tierDiscounts.retail ?? 0),
          clinic: Number(data.tierDiscounts.clinic ?? 8),
          pharmacy: Number(data.tierDiscounts.pharmacy ?? 12),
          distributor: Number(data.tierDiscounts.distributor ?? 18),
        });
      }

      if (data.customer) {
        if (data.customer.id !== customerIdRef.current) {
          setCustomerId(data.customer.id);
        }
        if (data.customer.zaloId && data.customer.zaloId !== zaloIdRef.current) {
          setZaloId(data.customer.zaloId);
        }
        setUser({
          name: data.customer.name,
          avatarUrl: data.customer.avatarUrl || curUser.avatarUrl || "",
          zaloLoggedIn: true,
          welcomeBonusClaimed:
            Boolean(data.customer.welcomeBonusClaimed) ||
            Boolean(curUser.welcomeBonusClaimed),
          phone: data.customer.phone,
          phoneLinked: data.customer.phoneLinked || curUser.phoneLinked,
          avatarInitials: computeInitials(data.customer.name),
          loyaltyPoints: data.customer.loyaltyPoints,
          customerTier: data.customer.customerTier,
          customDiscountPercent: data.customer.customDiscountPercent ?? null,
          businessName: data.customer.businessName,
          birthday: data.customer.birthday || curUser.birthday || "",
        });
        setAddresses(data.addresses || []);
        const def =
          (data.addresses || []).find((a) => a.isDefault) || data.addresses?.[0];
        if (def) setSelectedAddressId(def.id);
        setOrders(data.orders || []);
        if (Array.isArray(data.loyaltyHistory)) {
          setLoyaltyHistory(data.loyaltyHistory);
        }
      }

      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }

      setBackendSynced(true);
    } catch {
      // Keep local fallback seamlessly
    }
  }, [
    setAddresses,
    setArticles,
    setBackendSynced,
    setBanners,
    setCategories,
    setCompanyInfo,
    setCustomerId,
    setLoyaltyHistory,
    setNotifications,
    setOrders,
    setPaymentConfig,
    setProductTags,
    setProducts,
    setSelectedAddressId,
    setTierDiscounts,
    setUser,
    setVouchers,
    setZaloId,
  ]);

  useEffect(() => {
    void syncNow();
  }, [syncNow, customerId, zaloId, user.customerTier]);

  useEffect(() => {
    const onFocus = () => {
      void syncNow();
    };
    const onCustomRefresh = () => {
      void syncNow();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("nesphar:refresh-bootstrap", onCustomRefresh);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("nesphar:refresh-bootstrap", onCustomRefresh);
    };
  }, [syncNow]);

  return null;
};
