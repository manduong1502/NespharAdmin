import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Bell,
  Building2,
  Cake,
  CheckCircle2,
  Download,
  Edit3,
  Gift,
  MessageSquare,
  Plus,
  Search,
  Send,
  Users,
} from "lucide-react";
import { apiRequest, downloadAdminCsv } from "../api/client";
import { SlideDrawer } from "../components/OverlayPortal";
import { useAuth } from "../context/AuthContext";
import { AdminCustomer, CustomerTier, StaffUser, SupportTicket } from "../types";
import { formatDateTimeVi, formatVnd, TIER_META } from "../utils/format";

type CrmView = "customers" | "birthdays" | "tickets";

export const CustomersCrmPage: React.FC = () => {
  const { hasPermission, showToast } = useAuth();
  const [searchParams] = useSearchParams();
  const [view, setView] = useState<CrmView>(() => {
    const v = searchParams.get("view");
    if (v === "tickets" || v === "birthdays") return v;
    return "customers";
  });
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [tierFilter, setTierFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");

  useEffect(() => {
    const v = searchParams.get("view");
    const q = searchParams.get("q");
    if (v === "tickets" || v === "customers" || v === "birthdays") setView(v);
    if (q !== null) setSearchQuery(q);
  }, [searchParams]);

  const [birthdayFilter, setBirthdayFilter] = useState<"due" | "30days" | "all">("due");
  const [greetTarget, setGreetTarget] = useState<AdminCustomer | null>(null);
  const [greetBonusPoints, setGreetBonusPoints] = useState<number>(50);
  const [greetMessage, setGreetMessage] = useState<string>("");

  const [ticketFilter, setTicketFilter] = useState<"all" | "open" | "replied">("all");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Customer Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomer | null>(null);
  const [custForm, setCustForm] = useState({
    name: "",
    phone: "",
    email: "",
    birthday: "",
    birthdayReminderEnabled: true,
    birthdayReminderDays: 7,
    birthdayNote: "",
    customerTier: "retail" as CustomerTier,
    customDiscountPercent: "" as string | number,
    businessName: "",
    taxCode: "",
    gppLicenseNo: "",
    loyaltyPoints: 0,
    assignedStaffId: "",
    notes: "",
  });

  const canManage = hasPermission("manage_crm");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [custRes, tickRes, stfRes] = await Promise.all([
        apiRequest<{ customers: AdminCustomer[] }>("/customers"),
        apiRequest<{ tickets: SupportTicket[] }>("/support-tickets"),
        apiRequest<{ staff: StaffUser[] }>("/staff"),
      ]);
      setCustomers(custRes.customers);
      setTickets(tickRes.tickets);
      setStaffList(stfRes.staff);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Lỗi tải dữ liệu khách hàng", "negative");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (tierFilter !== "all" && c.customerTier !== tierFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          c.name.toLowerCase().includes(q) ||
          c.businessName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.taxCode.toLowerCase().includes(q) ||
          c.gppLicenseNo.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [customers, tierFilter, searchQuery]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (ticketFilter === "open" && t.status !== "open") return false;
      if (ticketFilter === "replied" && t.status === "open") return false;
      return true;
    });
  }, [tickets, ticketFilter]);

  const openCreateCustomer = () => {
    setEditingCustomer(null);
    setCustForm({
      name: "",
      phone: "",
      email: "",
      birthday: "",
      birthdayReminderEnabled: true,
      birthdayReminderDays: 7,
      birthdayNote: "",
      customerTier: "pharmacy",
      customDiscountPercent: "",
      businessName: "",
      taxCode: "",
      gppLicenseNo: "",
      loyaltyPoints: 0,
      assignedStaffId: staffList[0]?.id || "",
      notes: "",
    });
    setDrawerOpen(true);
  };

  const openEditCustomer = (c: AdminCustomer) => {
    setEditingCustomer(c);
    setCustForm({
      name: c.name,
      phone: c.phone,
      email: c.email,
      birthday: c.birthday || "",
      birthdayReminderEnabled:
        c.birthdayReminderEnabled === undefined ? true : c.birthdayReminderEnabled,
      birthdayReminderDays:
        typeof c.birthdayReminderDays === "number" ? c.birthdayReminderDays : 7,
      birthdayNote: c.birthdayNote || "",
      customerTier: c.customerTier,
      customDiscountPercent:
        c.customDiscountPercent !== null ? c.customDiscountPercent : "",
      businessName: c.businessName,
      taxCode: c.taxCode,
      gppLicenseNo: c.gppLicenseNo,
      loyaltyPoints: c.loyaltyPoints,
      assignedStaffId: c.assignedStaffId || "",
      notes: c.notes,
    });
    setDrawerOpen(true);
  };

  const openGreetModal = (c: AdminCustomer) => {
    const label = c.businessName || c.name;
    setGreetTarget(c);
    setGreetBonusPoints(50);
    setGreetMessage(
      `Dược Phẩm NESPHAR kính chúc ${label} sinh nhật thật nhiều sức khỏe, hạnh phúc và hồng phát! NESPHAR gửi tặng bạn điểm thưởng tri ân vào Ví thành viên.`
    );
  };

  const handleSendBirthdayGreet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!greetTarget) return;
    setSaving(true);
    try {
      await apiRequest(`/customers/${greetTarget.id}/birthday-greet`, {
        method: "POST",
        body: JSON.stringify({
          bonusPoints: greetBonusPoints,
          message: greetMessage,
          markGreeted: true,
        }),
      });
      showToast(
        `Đã gửi lời chúc mừng sinh nhật tới ${greetTarget.businessName || greetTarget.name}`
      );
      setGreetTarget(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Không thể gửi lời chúc sinh nhật",
        "negative"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...custForm,
        customDiscountPercent:
          custForm.customDiscountPercent === ""
            ? null
            : Number(custForm.customDiscountPercent),
      };
      if (editingCustomer) {
        await apiRequest(`/customers/${editingCustomer.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        showToast(`Đã cập nhật ${custForm.businessName || custForm.name}`);
      } else {
        await apiRequest("/customers", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast(`Đã thêm ${custForm.businessName || custForm.name}`);
      }
      setDrawerOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể lưu hồ sơ khách hàng", "negative");
    } finally {
      setSaving(false);
    }
  };

  const handleReplyTicket = async (t: SupportTicket) => {
    const reply = (replyDrafts[t.id] ?? t.staffReply).trim();
    if (!reply) {
      showToast("Vui lòng nhập nội dung phản hồi.", "negative");
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/support-tickets/${t.id}/reply`, {
        method: "PATCH",
        body: JSON.stringify({ staffReply: reply, status: "replied" }),
      });
      showToast(`Đã gửi phản hồi cho ${t.customerName}`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gửi phản hồi thất bại", "negative");
    } finally {
      setSaving(false);
    }
  };

  const openCount = tickets.filter((t) => t.status === "open").length;
  const b2bPartnersCount = customers.filter((c) => c.customerTier !== "retail").length;
  const totalCrmSpent = customers.reduce((s, c) => s + c.totalSpent, 0);

  const customersWithBirthday = useMemo(() => {
    return [...customers]
      .filter((c) => Boolean(c.birthday))
      .sort(
        (a, b) =>
          (a.daysUntilBirthday ?? 999) - (b.daysUntilBirthday ?? 999)
      );
  }, [customers]);

  const dueBirthdayCustomers = useMemo(
    () =>
      customersWithBirthday.filter(
        (c) => Boolean(c.isBirthdayDue) && !c.greetedThisYear
      ),
    [customersWithBirthday]
  );

  const filteredBirthdayCustomers = useMemo(() => {
    if (birthdayFilter === "due") {
      return customersWithBirthday.filter((c) => Boolean(c.isBirthdayDue));
    }
    if (birthdayFilter === "30days") {
      return customersWithBirthday.filter(
        (c) =>
          typeof c.daysUntilBirthday === "number" && c.daysUntilBirthday <= 30
      );
    }
    return customersWithBirthday;
  }, [customersWithBirthday, birthdayFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="text-[22px] font-bold tracking-tight text-ink-primary">Khách hàng</h1>
          <span className="rounded-full bg-[#EEF0FD] px-2.5 py-0.5 text-[12px] font-semibold text-pharma-600 tabular-nums">
            {customers.length} hồ sơ · Doanh số {formatVnd(totalCrmSpent)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPermission("export_data") && (
            <button
              type="button"
              onClick={() => downloadAdminCsv("customers")}
              className="btn-press inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#DCE2F0] bg-white px-3 text-[13px] font-medium text-ink-secondary hover:bg-[#F5F7FC]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất CSV</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openCreateCustomer}
              className="btn-press inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#3E4095] to-[#2F317B] px-4 text-[13px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(62,64,149,0.55)] hover:from-[#343683] hover:to-[#252766]"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm khách hàng</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Metric Ribbon */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setView("customers");
            setTierFilter("all");
          }}
          className={`admin-card anim-kpi-interactive flex items-center justify-between p-4 text-left ${
            view === "customers" && tierFilter === "all"
              ? "border-pharma-600 ring-1 ring-pharma-600/20"
              : ""
          }`}
        >
          <div>
            <div className="text-[12px] font-medium text-ink-muted">Tổng khách hàng</div>
            <div className="mt-1 text-[22px] font-bold text-ink-primary tabular-nums">
              {customers.length}
            </div>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF0FD] text-pharma-600">
            <Users className="h-[18px] w-[18px]" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setView("customers");
            setTierFilter("pharmacy");
          }}
          className={`admin-card anim-kpi-interactive flex items-center justify-between p-4 text-left ${
            view === "customers" && tierFilter !== "all"
              ? "border-[#136C3E] ring-1 ring-[#136C3E]/20"
              : ""
          }`}
        >
          <div>
            <div className="text-[12px] font-medium text-ink-muted">Đối tác sỉ B2B</div>
            <div className="mt-1 text-[22px] font-bold text-[#136C3E] tabular-nums">
              {b2bPartnersCount}
            </div>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F8EE] text-[#136C3E]">
            <Building2 className="h-[18px] w-[18px]" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setView("tickets")}
          className={`admin-card anim-kpi-interactive flex items-center justify-between p-4 text-left ${
            view === "tickets" ? "border-[#D97706] ring-1 ring-[#D97706]/25" : ""
          }`}
        >
          <div>
            <div className="text-[12px] font-medium text-ink-muted">Tin chờ tư vấn</div>
            <div className="mt-1 text-[22px] font-bold text-[#B45309] tabular-nums">
              {openCount}
            </div>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF6E5] text-[#B45309]">
            <MessageSquare className="h-[18px] w-[18px]" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setView("birthdays")}
          className={`admin-card anim-kpi-interactive flex items-center justify-between p-4 text-left ${
            view === "birthdays" ? "border-[#E11D48] ring-1 ring-[#E11D48]/25" : ""
          }`}
        >
          <div className="min-w-0">
            <div className="text-[12px] font-medium text-ink-muted">
              Nhắc hẹn sinh nhật
            </div>
            <div className="mt-1 truncate text-[21px] font-bold text-[#BE123C] tabular-nums">
              {dueBirthdayCustomers.length}{" "}
              <span className="text-[12px] font-medium text-ink-muted">
                / {customersWithBirthday.length} cài đặt
              </span>
            </div>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFE4E6] text-[#BE123C]">
            <Cake className="h-[18px] w-[18px]" />
          </span>
        </button>
      </div>

      {/* Upcoming Birthday Alert Banner */}
      {dueBirthdayCustomers.length > 0 && view !== "birthdays" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3">
          <div className="flex items-center gap-2.5 text-[13px] text-[#9F1239]">
            <Cake className="h-4 w-4 shrink-0 text-[#E11D48]" />
            <span>
              Có <strong>{dueBirthdayCustomers.length} khách hàng</strong> đang đến kỳ nhắc hẹn sinh nhật (
              {dueBirthdayCustomers
                .slice(0, 3)
                .map(
                  (c) =>
                    `${c.businessName || c.name} (${
                      c.isBirthdayToday
                        ? "Hôm nay!"
                        : `còn ${c.daysUntilBirthday} ngày`
                    })`
                )
                .join(", ")}
              ).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setView("birthdays")}
            className="rounded-xl bg-[#E11D48] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#BE123C]"
          >
            Xem &amp; gửi lời chúc ({dueBirthdayCustomers.length})
          </button>
        </div>
      )}

      {/* Main White Card */}
      <div className="admin-card space-y-4 p-5">
        <div className="overflow-x-auto">
          <div className="admin-tabs">
            <button
              type="button"
              onClick={() => setView("customers")}
              className={`admin-tab-btn ${view === "customers" ? "admin-tab-active" : ""}`}
            >
              Danh sách khách hàng ({customers.length})
            </button>

            <button
              type="button"
              onClick={() => setView("birthdays")}
              className={`admin-tab-btn ${view === "birthdays" ? "admin-tab-active" : ""}`}
            >
              <span>Nhắc hẹn sinh nhật ({customersWithBirthday.length})</span>
              {dueBirthdayCustomers.length > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums"
                  style={{ backgroundColor: "#FFE4E6", color: "#BE123C" }}
                >
                  {dueBirthdayCustomers.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setView("tickets")}
              className={`admin-tab-btn ${view === "tickets" ? "admin-tab-active" : ""}`}
            >
              <span>Tin nhắn tư vấn ({tickets.length})</span>
              {openCount > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums"
                  style={{ backgroundColor: "#FFF6E5", color: "#9A5B00" }}
                >
                  {openCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* VIEW 1: CUSTOMERS CRM */}
        {view === "customers" && (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-[310px]">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên nhà thuốc, SĐT, MST, số GPP..."
                    className="h-9 w-full pl-9 pr-3 text-[13.5px]"
                  />
                </div>

                <select
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value)}
                  className="h-9 pl-3 text-[13.5px]"
                >
                  <option value="all">Tất cả hạng khách ({customers.length})</option>
                  <option value="retail">Khách lẻ (0%)</option>
                  <option value="clinic">Phòng khám (-8%)</option>
                  <option value="pharmacy">Nhà thuốc (-12%)</option>
                  <option value="distributor">Đại lý (-18%)</option>
                </select>
              </div>

              <div className="text-[13px] text-ink-muted tabular-nums">
                {filteredCustomers.length} kết quả
              </div>
            </div>

            <div className="table-shell">
              {loading ? (
                <div className="py-12 text-center text-[13.5px] text-ink-muted">
                  Đang tải danh sách khách hàng...
                </div>
              ) : filteredCustomers.length === 0 ? (
                <div className="py-12 text-center text-[13.5px] text-ink-muted">
                  Không tìm thấy khách hàng phù hợp.
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Khách hàng / Đơn vị</th>
                      <th>Điện thoại</th>
                      <th>Hạng giá</th>
                      <th>GPP / MST</th>
                      <th>Phụ trách</th>
                      <th className="text-right">Điểm</th>
                      <th className="text-right">Tổng mua</th>
                      <th className="text-right">Sửa</th>
                    </tr>
                  </thead>
                  <tbody className="anim-rows">
                    {filteredCustomers.map((c) => {
                      const tierMeta = TIER_META[c.customerTier] || TIER_META.retail;
                      const displayLabel = c.businessName || c.name;
                      const initial =
                        displayLabel
                          .replace(/\([^)]*\)/g, "")
                          .trim()
                          .split(/\s+/)
                          .pop()?.[0]
                          ?.toUpperCase() || "K";
                      return (
                        <tr key={c.id}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12.5px] font-bold"
                                style={{ backgroundColor: tierMeta.bg, color: tierMeta.ink }}
                              >
                                {initial}
                              </span>
                              <div className="min-w-0 max-w-[205px]">
                                <div className="truncate font-semibold text-ink-primary">
                                  {displayLabel}
                                </div>
                                {c.businessName && (
                                  <div className="truncate text-[11.5px] text-ink-muted">
                                    {c.name}
                                  </div>
                                )}
                                {c.birthdayDisplay && (
                                  <div className="mt-0.5 flex items-center gap-1 text-[11px]">
                                    <Cake className="h-3 w-3 shrink-0 text-[#E11D48]" />
                                    <span className="tabular-nums text-ink-secondary">
                                      {c.birthdayDisplay.slice(0, 5)}
                                    </span>
                                    {c.isBirthdayToday ? (
                                      <span className="rounded bg-[#FFE4E6] px-1.5 py-0.5 text-[10px] font-bold text-[#BE123C]">
                                        Hôm nay!
                                      </span>
                                    ) : c.isBirthdayDue ? (
                                      <span className="rounded bg-[#FFF6E5] px-1.5 py-0.5 text-[10px] font-semibold text-[#9A5B00]">
                                        Còn {c.daysUntilBirthday} ngày
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="whitespace-nowrap">
                            <code className="text-[12.5px] font-medium text-pharma-600">
                              {c.phone || "Chưa có"}
                            </code>
                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted">
                              <span>{c.phoneLinked ? "Đã xác thực" : "Chưa xác thực"}</span>
                              {c.zaloLoggedIn && (
                                <span
                                  className="whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                  style={{ backgroundColor: "#EEF0FD", color: "#3E4095" }}
                                >
                                  Zalo
                                </span>
                              )}
                            </div>
                          </td>

                          <td>
                            <span
                              className="inline-block whitespace-nowrap rounded-lg px-2 py-0.5 text-[11.5px] font-medium"
                              style={{ backgroundColor: tierMeta.bg, color: tierMeta.ink }}
                            >
                              {tierMeta.label}
                            </span>
                            {c.customDiscountPercent !== null && (
                              <div className="mt-0.5 whitespace-nowrap text-[11px] text-ink-muted tabular-nums">
                                CK -{c.customDiscountPercent}%
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap text-[12px] text-ink-secondary">
                            {c.gppLicenseNo ? (
                              <div className="truncate max-w-[140px]">
                                <code>{c.gppLicenseNo}</code>
                              </div>
                            ) : (
                              <span className="text-ink-muted">Cá nhân</span>
                            )}
                            {c.taxCode && (
                              <div className="text-[11px] text-ink-muted tabular-nums">
                                MST: {c.taxCode}
                              </div>
                            )}
                          </td>

                          <td className="max-w-[130px] truncate text-[12.5px] text-ink-secondary">
                            {c.assignedStaffName.replace(/\([^)]*\)/g, "").trim()}
                          </td>

                          <td className="whitespace-nowrap text-right text-[13px] font-medium text-ink-secondary tabular-nums">
                            {c.loyaltyPoints.toLocaleString("vi-VN")}
                          </td>

                          <td className="whitespace-nowrap text-right tabular-nums">
                            <div className="font-semibold text-ink-primary">
                              {formatVnd(c.totalSpent)}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {c.orderCount} đơn
                            </div>
                          </td>

                          <td className="whitespace-nowrap text-right">
                            <button
                              type="button"
                              onClick={() => openEditCustomer(c)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-pharma-600 hover:bg-[#EEF0FD]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Sửa</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* VIEW 1B: CUSTOMER BIRTHDAY REMINDERS */}
        {view === "birthdays" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  {
                    id: "due" as const,
                    label: `Đến hẹn nhắc (${
                      customersWithBirthday.filter((c) => c.isBirthdayDue).length
                    })`,
                  },
                  {
                    id: "30days" as const,
                    label: `Trong 30 ngày tới (${
                      customersWithBirthday.filter(
                        (c) =>
                          typeof c.daysUntilBirthday === "number" &&
                          c.daysUntilBirthday <= 30
                      ).length
                    })`,
                  },
                  {
                    id: "all" as const,
                    label: `Tất cả có ngày sinh (${customersWithBirthday.length})`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setBirthdayFilter(f.id)}
                    className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                      birthdayFilter === f.id
                        ? "border-[#E11D48] bg-[#FFF1F2] text-[#BE123C]"
                        : "border-borderline bg-white text-ink-muted"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="text-[12.5px] text-ink-muted">
                Bấm <strong>Sửa</strong> ở từng khách hàng để cài ngày sinh &amp; số ngày nhắc trước
              </div>
            </div>

            {filteredBirthdayCustomers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-borderline bg-[#FAFBFE] px-4 py-10 text-center">
                <Cake className="mx-auto h-8 w-8 text-[#E11D48]/60" />
                <p className="mt-2 text-[14px] font-semibold text-ink-primary">
                  {customersWithBirthday.length === 0
                    ? "Chưa có khách hàng nào được cài đặt ngày sinh nhật"
                    : "Không có khách hàng nào đến kỳ sinh nhật trong bộ lọc này"}
                </p>
                <p className="mt-1 text-[12.5px] text-ink-muted">
                  Mở thông tin một khách hàng bất kỳ &rarr; nhập Ngày sinh &amp; chọn Nhắc trước (VD: 3 ngày, 7 ngày) để hệ thống tự động báo nhắc.
                </p>
                {customersWithBirthday.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setView("customers")}
                    className="mt-3 rounded-xl bg-pharma-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-pharma-700"
                  >
                    Chọn khách hàng để cài ngày sinh
                  </button>
                )}
              </div>
            ) : (
              <div className="table-shell">
                <table>
                  <thead>
                    <tr>
                      <th>Khách hàng / Nhà thuốc</th>
                      <th>Điện thoại</th>
                      <th>Ngày sinh</th>
                      <th>Đếm ngược &amp; Cài nhắc</th>
                      <th>Ghi chú chăm sóc</th>
                      <th>Trạng thái</th>
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="anim-rows">
                    {filteredBirthdayCustomers.map((c) => (
                      <tr key={`bday-${c.id}`}>
                        <td>
                          <div className="font-semibold text-ink-primary">
                            {c.businessName || c.name}
                          </div>
                          {c.businessName && (
                            <div className="text-[11.5px] text-ink-muted">{c.name}</div>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          <code className="text-[12.5px] font-medium text-pharma-600">
                            {c.phone || "Chưa có"}
                          </code>
                        </td>
                        <td className="whitespace-nowrap font-semibold text-ink-primary tabular-nums">
                          {c.birthdayDisplay}
                        </td>
                        <td className="whitespace-nowrap">
                          {c.isBirthdayToday ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFE4E6] px-2.5 py-0.5 text-[11.5px] font-bold text-[#BE123C]">
                              <Cake className="h-3.5 w-3.5" />
                              <span>Sinh nhật hôm nay!</span>
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums ${
                                c.isBirthdayDue
                                  ? "bg-[#FFF6E5] text-[#9A5B00]"
                                  : "bg-[#F3F5FB] text-ink-secondary"
                              }`}
                            >
                              <Bell className="h-3 w-3" />
                              <span>Còn {c.daysUntilBirthday} ngày</span>
                            </span>
                          )}
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            {c.birthdayReminderEnabled
                              ? `Nhắc trước ${c.birthdayReminderDays ?? 7} ngày`
                              : "Đang tắt nhắc"}
                          </div>
                        </td>
                        <td className="max-w-[200px] truncate text-[12.5px] text-ink-secondary">
                          {c.birthdayNote || "—"}
                        </td>
                        <td className="whitespace-nowrap">
                          {c.greetedThisYear ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F8EE] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#136C3E]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Đã chúc mừng</span>
                            </span>
                          ) : (
                            <span className="text-[12px] text-ink-muted">Chưa gửi</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => openGreetModal(c)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#FFF1F2] px-2.5 py-1 text-[12px] font-semibold text-[#BE123C] hover:bg-[#FFE4E6]"
                              >
                                <Gift className="h-3.5 w-3.5" />
                                <span>Chúc mừng</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditCustomer(c)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-pharma-600 hover:bg-[#EEF0FD]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Cài nhắc</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: PHARMACIST SUPPORT & B2B TICKETS */}
        {view === "tickets" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "all" as const, label: `Tất cả (${tickets.length})` },
                { id: "open" as const, label: `Chờ phản hồi (${openCount})` },
                {
                  id: "replied" as const,
                  label: `Đã trả lời (${tickets.length - openCount})`,
                },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTicketFilter(f.id)}
                  className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    ticketFilter === f.id
                      ? "border-pharma-600 bg-[#EEF0FD] text-pharma-700"
                      : "border-borderline bg-white text-ink-muted"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredTickets.length === 0 ? (
              <div className="py-12 text-center text-[13.5px] text-ink-muted">
                Không có tin nhắn tư vấn nào trong mục này.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTickets.map((t) => {
                  const topicLabel =
                    t.topic === "bao-gia-si"
                      ? "Đăng ký giá sỉ"
                      : t.topic === "gop-y"
                        ? "Góp ý dịch vụ"
                        : "Tư vấn Dược sĩ";
                  return (
                    <div key={t.id} className="admin-card space-y-3 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <MessageSquare className="h-4 w-4 text-pharma-600" />
                          <span className="font-semibold text-ink-primary">{t.customerName}</span>
                          <code className="rounded bg-[#F3F5FB] px-2 py-0.5 text-[12px] text-pharma-600">
                            {t.phone}
                          </code>
                          <span
                            className="whitespace-nowrap rounded-md px-2 py-0.5 text-[11.5px] font-medium"
                            style={{ backgroundColor: "#EEF0FD", color: "#3E4095" }}
                          >
                            {topicLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="whitespace-nowrap text-[12px] text-ink-muted tabular-nums">
                            {formatDateTimeVi(t.createdAt)}
                          </span>
                          <span
                            className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
                            style={
                              t.status === "open"
                                ? { backgroundColor: "#FFF6E5", color: "#9A5B00" }
                                : { backgroundColor: "#E8F8EE", color: "#136C3E" }
                            }
                          >
                            {t.status === "open" ? "Chờ phản hồi" : `Đã trả lời (${t.repliedBy})`}
                          </span>
                        </div>
                      </div>

                      <p className="rounded-xl bg-[#F8F9FC] p-3 text-[13.5px] text-ink-primary">
                        {t.content}
                      </p>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={replyDrafts[t.id] ?? t.staffReply}
                          onChange={(e) =>
                            setReplyDrafts({ ...replyDrafts, [t.id]: e.target.value })
                          }
                          placeholder="Nhập nội dung tư vấn hoặc báo giá cho khách..."
                          className="h-9 flex-1 px-3 text-[13px]"
                        />
                        {canManage && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleReplyTicket(t)}
                            className="btn-press inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-pharma-600 px-4 text-[12.5px] font-semibold text-white hover:bg-pharma-700"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Gửi phản hồi</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* PORTALED CUSTOMER CRM DRAWER */}
      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        widthClass="max-w-xl"
        title={
          editingCustomer
            ? editingCustomer.businessName || editingCustomer.name
            : "Thêm khách hàng mới"
        }
        subtitle={
          editingCustomer
            ? `SĐT: ${editingCustomer.phone || "Chưa liên kết"}`
            : "Phân hạng khách lẻ hoặc đối tác nhà thuốc / phòng khám"
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="h-9 rounded-xl border border-borderline bg-white px-4 text-[13px] font-medium text-ink-secondary hover:bg-frame"
            >
              Đóng
            </button>
            {canManage && (
              <button
                type="submit"
                form="customer-crm-form"
                disabled={saving}
                className="btn-press h-9 rounded-xl bg-pharma-600 px-5 text-[13px] font-semibold text-white hover:bg-pharma-700 disabled:opacity-60"
              >
                {saving ? "Đang lưu..." : "Lưu khách hàng"}
              </button>
            )}
          </>
        }
      >
        <form id="customer-crm-form" onSubmit={handleSaveCustomer} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[13px] font-medium text-ink-secondary">
                Họ tên người liên hệ *
              </label>
              <input
                type="text"
                required
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className="mt-1 h-9 w-full px-3"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-ink-secondary">
                Số điện thoại Zalo *
              </label>
              <input
                type="text"
                required
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                placeholder="0912345678"
                className="mt-1 h-9 w-full px-3 tabular-nums"
              />
            </div>
          </div>

          {/* Birthday & Annual Reminder Configuration Panel */}
          <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF8F9] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#9F1239]">
                <Cake className="h-4 w-4 text-[#E11D48]" />
                <span>Ngày sinh &amp; Cài đặt nhắc hẹn sinh nhật</span>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-[#9F1239]">
                <input
                  type="checkbox"
                  checked={custForm.birthdayReminderEnabled}
                  onChange={(e) =>
                    setCustForm({
                      ...custForm,
                      birthdayReminderEnabled: e.target.checked,
                    })
                  }
                />
                <span>Bật nhắc hẹn hàng năm</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Ngày sinh nhật
                </label>
                <input
                  type="date"
                  value={custForm.birthday}
                  onChange={(e) =>
                    setCustForm({ ...custForm, birthday: e.target.value })
                  }
                  className="mt-1 h-9 w-full bg-white px-3 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Thời điểm nhắc hẹn trước
                </label>
                <select
                  value={custForm.birthdayReminderDays}
                  disabled={!custForm.birthdayReminderEnabled}
                  onChange={(e) =>
                    setCustForm({
                      ...custForm,
                      birthdayReminderDays: Number(e.target.value),
                    })
                  }
                  className="mt-1 h-9 w-full bg-white pl-3 disabled:opacity-50"
                >
                  <option value={0}>Nhắc đúng ngày sinh nhật</option>
                  <option value={1}>Nhắc trước 1 ngày</option>
                  <option value={3}>Nhắc trước 3 ngày</option>
                  <option value={7}>Nhắc trước 7 ngày (1 tuần)</option>
                  <option value={14}>Nhắc trước 14 ngày (2 tuần)</option>
                  <option value={30}>Nhắc trước 30 ngày (1 tháng)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-ink-secondary">
                Ghi chú quà tặng / kịch bản chăm sóc sinh nhật
              </label>
              <input
                type="text"
                value={custForm.birthdayNote}
                onChange={(e) =>
                  setCustForm({ ...custForm, birthdayNote: e.target.value })
                }
                placeholder="VD: Gọi chúc mừng chủ nhà thuốc, tặng +50 điểm hoặc quà tri ân..."
                className="mt-1 h-9 w-full bg-white px-3"
              />
            </div>

            {editingCustomer && editingCustomer.birthday && canManage && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#FECDD3]/70 pt-2.5 text-[12px]">
                <span className="text-[#9F1239]">
                  {editingCustomer.isBirthdayToday
                    ? "🎂 Hôm nay là sinh nhật của khách hàng!"
                    : typeof editingCustomer.daysUntilBirthday === "number"
                      ? `Còn ${editingCustomer.daysUntilBirthday} ngày nữa tới sinh nhật (${editingCustomer.birthdayDisplay})`
                      : ""}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    openGreetModal(editingCustomer);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E11D48] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#BE123C]"
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>Gửi lời chúc &amp; Tặng điểm ngay</span>
                </button>
              </div>
            )}
          </div>

          <div className="admin-subtle-panel space-y-3 p-4">
            <div className="text-[13px] font-semibold text-ink-primary">
              Hạng khách hàng & Hồ sơ nhà thuốc
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Hạng khách hàng
                </label>
                <select
                  value={custForm.customerTier}
                  onChange={(e) =>
                    setCustForm({
                      ...custForm,
                      customerTier: e.target.value as CustomerTier,
                    })
                  }
                  className="mt-1 h-9 w-full pl-3"
                >
                  <option value="retail">Khách lẻ (0%)</option>
                  <option value="clinic">Phòng khám (-8%)</option>
                  <option value="pharmacy">Nhà thuốc (-12%)</option>
                  <option value="distributor">Đại lý (-18%)</option>
                </select>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Chiết khấu riêng (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={custForm.customDiscountPercent}
                  onChange={(e) =>
                    setCustForm({ ...custForm, customDiscountPercent: e.target.value })
                  }
                  placeholder="Mặc định theo hạng"
                  className="mt-1 h-9 w-full px-3 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-ink-secondary">
                Tên Nhà thuốc / Phòng khám / Công ty
              </label>
              <input
                type="text"
                value={custForm.businessName}
                onChange={(e) =>
                  setCustForm({ ...custForm, businessName: e.target.value })
                }
                placeholder="VD: Nhà thuốc Minh Tâm GPP"
                className="mt-1 h-9 w-full px-3"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Mã số thuế (MST)
                </label>
                <input
                  type="text"
                  value={custForm.taxCode}
                  onChange={(e) => setCustForm({ ...custForm, taxCode: e.target.value })}
                  className="mt-1 h-9 w-full px-3"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Số giấy phép GPP / GDP
                </label>
                <input
                  type="text"
                  value={custForm.gppLicenseNo}
                  onChange={(e) =>
                    setCustForm({ ...custForm, gppLicenseNo: e.target.value })
                  }
                  placeholder="VD: 089/GPP-SYT-HT"
                  className="mt-1 h-9 w-full px-3"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[13px] font-medium text-ink-secondary">
                Nhân viên phụ trách
              </label>
              <select
                value={custForm.assignedStaffId}
                onChange={(e) =>
                  setCustForm({ ...custForm, assignedStaffId: e.target.value })
                }
                className="mt-1 h-9 w-full pl-3"
              >
                <option value="">Chưa phân công</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-ink-secondary">
                Điểm thưởng tích lũy
              </label>
              <input
                type="number"
                min={0}
                value={custForm.loyaltyPoints}
                onChange={(e) =>
                  setCustForm({ ...custForm, loyaltyPoints: Number(e.target.value) })
                }
                className="mt-1 h-9 w-full px-3 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-ink-secondary">
              Ghi chú giao nhận / chăm sóc
            </label>
            <textarea
              rows={2}
              value={custForm.notes}
              onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
              className="mt-1 w-full p-2.5 text-[13px]"
            />
          </div>

          {editingCustomer && editingCustomer.recentOrders.length > 0 && (
            <div className="admin-card p-3.5">
              <div className="text-[13px] font-semibold text-ink-primary">
                Đơn hàng gần đây ({editingCustomer.orderCount} đơn)
              </div>
              <div className="mt-2 space-y-1.5">
                {editingCustomer.recentOrders.map((ro, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-[12.5px] tabular-nums"
                  >
                    <span>
                      <code className="text-pharma-600">#{String(ro.code)}</code> ·{" "}
                      {formatDateTimeVi(String(ro.created_at))}
                    </span>
                    <span className="font-semibold text-ink-primary">
                      {formatVnd(Number(ro.total_amount))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </SlideDrawer>

      {/* BIRTHDAY GREETING & BONUS POINTS MODAL */}
      {greetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setGreetTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleSendBirthdayGreet}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFE4E6] text-[#BE123C]">
                <Cake className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-ink-primary">
                  Chúc mừng sinh nhật khách hàng
                </h3>
                <p className="text-[12.5px] text-ink-muted">
                  {greetTarget.businessName || greetTarget.name} · Sinh nhật:{" "}
                  {greetTarget.birthdayDisplay}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-ink-secondary">
                Quà tặng điểm thưởng cộng vào Ví Mini App (1 điểm = 1.000đ)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {[0, 20, 50, 100, 200].map((pts) => (
                  <button
                    key={pts}
                    type="button"
                    onClick={() => setGreetBonusPoints(pts)}
                    className={`rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold tabular-nums ${
                      greetBonusPoints === pts
                        ? "border-[#E11D48] bg-[#FFF1F2] text-[#BE123C]"
                        : "border-borderline bg-white text-ink-secondary"
                    }`}
                  >
                    {pts === 0 ? "Chỉ gửi lời chúc" : `+${pts} điểm`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-ink-secondary">
                Nội dung lời chúc hiển thị trên Thông báo Mini App của khách
              </label>
              <textarea
                rows={3}
                required
                value={greetMessage}
                onChange={(e) => setGreetMessage(e.target.value)}
                className="mt-1 w-full p-2.5 text-[13px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setGreetTarget(null)}
                className="h-9 rounded-xl border border-borderline bg-white px-4 text-[13px] font-medium text-ink-secondary"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-xl bg-[#E11D48] px-4 text-[13px] font-semibold text-white hover:bg-[#BE123C] disabled:opacity-60"
              >
                {saving ? "Đang gửi..." : "Gửi lời chúc & Đánh dấu hoàn tất"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
