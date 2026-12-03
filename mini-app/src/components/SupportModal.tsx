import React, { useEffect, useState } from "react";
import { useAtom, useAtomValue } from "jotai";
import {
  CheckCircle2,
  MessageCircle,
  PhoneCall,
  Send,
  X,
} from "lucide-react";
import {
  companyInfoAtom,
  customerIdAtom,
  supportDefaultTopicAtom,
  supportModalOpenAtom,
  userProfileAtom,
} from "@/state/store";
import { useAppActions } from "@/hooks/useAppActions";
import { IS_LIVE_BACKEND, submitSupportTicketApi } from "@/services/api";

export const SupportModal: React.FC = () => {
  const [open, setOpen] = useAtom(supportModalOpenAtom);
  const defaultTopic = useAtomValue(supportDefaultTopicAtom);
  const [user] = useAtom(userProfileAtom);
  const customerId = useAtomValue(customerIdAtom);
  const companyInfo = useAtomValue(companyInfoAtom);
  const { callHotline, chatZaloOA, showToast } = useAppActions();

  const [topic, setTopic] = useState<"tu-van" | "bao-gia-si" | "gop-y">("tu-van");
  const [phoneInput, setPhoneInput] = useState(user.phoneLinked ? user.phone : "");
  const [content, setContent] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (open) {
      setTopic(defaultTopic);
      if (user.phone && !phoneInput) setPhoneInput(user.phone);
    }
  }, [open, defaultTopic, user.phone, phoneInput]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = (phoneInput.trim() || user.phone || "").replace(/\D/g, "");
    if (cleanPhone.length < 9) {
      showToast("Vui lòng nhập số điện thoại để Dược sĩ liên hệ lại");
      return;
    }
    if (!content.trim()) {
      showToast("Vui lòng nhập nội dung cần Dược sĩ hỗ trợ");
      return;
    }
    try {
      const res = await submitSupportTicketApi({
        customerId,
        customerName: user.name,
        phone: cleanPhone,
        topic,
        content: content.trim(),
      });
      if (IS_LIVE_BACKEND && !res) {
        showToast("Mạng chập chờn, chưa gửi được yêu cầu. Vui lòng thử lại!");
        return;
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Chưa gửi được yêu cầu. Vui lòng thử lại!"
      );
      return;
    }
    setSubmitted(true);
    setTimeout(() => {
      setSubmitted(false);
      setContent("");
      setOpen(false);
      showToast("Đã gửi phản hồi tới bộ phận Dược sĩ NESPHAR!");
    }, 1300);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hỗ trợ & Tư vấn Dược sĩ NESPHAR"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#121536]/50"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] rounded-t-2xl bg-white p-4 zmp-safe-bottom"
      >
        <div className="flex items-center justify-between border-b border-[#DCE1F0] pb-3">
          <div>
            <h2 className="text-[17px] font-extrabold text-[#121833]">
              Trung tâm Hỗ trợ & Tư vấn Dược sĩ
            </h2>
            <p className="mt-0.5 text-[13px] font-medium text-[#323C5E]">
              {companyInfo.workingHours}
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng hộp thoại hỗ trợ"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3F5FB] text-[#323C5E] hover:bg-[#E3EAFF]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Direct Hotline & Zalo OA Buttons (Contract Item 8) */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={callHotline}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#0201FD] px-3 py-2.5 text-[14px] font-bold text-white hover:bg-[#0200CC]"
          >
            <PhoneCall size={16} />
            <span>Gọi {companyInfo.hotlineDisplay}</span>
          </button>

          <button
            type="button"
            onClick={() => chatZaloOA()}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#0201FD] bg-[#EDF2FF] px-3 py-2.5 text-[14px] font-bold text-[#0201FD] hover:bg-[#D6E2FF]"
          >
            <MessageCircle size={16} />
            <span>Chat Zalo OA</span>
          </button>
        </div>

        {/* Feedback / Pharmacist Question Form */}
        {submitted ? (
          <div className="my-6 flex flex-col items-center text-center">
            <CheckCircle2 size={40} className="text-[#0201FD]" />
            <p className="mt-2 text-[16px] font-bold text-[#121833]">
              Đã tiếp nhận yêu cầu!
            </p>
            <p className="mt-1 text-[13.5px] font-medium text-[#323C5E]">
              Dược sĩ phụ trách NESPHAR sẽ phản hồi qua Zalo của bạn trong ít phút.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <label className="block text-[13.5px] font-semibold text-[#121833]">
                Chủ đề cần hỗ trợ
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {[
                  { id: "tu-van", label: "Tư vấn sản phẩm" },
                  { id: "bao-gia-si", label: "Mở tài khoản sỉ" },
                  { id: "gop-y", label: "Góp ý dịch vụ" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTopic(t.id as typeof topic)}
                    className={`rounded-lg border px-2 py-1.5 text-[12.5px] font-semibold transition-colors ${
                      topic === t.id
                        ? "border-[#0201FD] bg-[#E3EAFF] text-[#0201FD]"
                        : "border-[#DCE1F0] bg-[#FAFBFF] text-[#323C5E]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="support-phone"
                className="block text-[13.5px] font-semibold text-[#121833]"
              >
                Số điện thoại nhận phản hồi (Tùy chọn)
              </label>
              <input
                id="support-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Nhập SĐT để Dược sĩ gọi lại khi cần"
                className="mt-1 w-full rounded-xl border border-[#DCE1F0] bg-[#FAFBFF] px-3 py-2 text-[14.5px] font-medium text-[#121833] placeholder:text-[#4B5678]"
              />
            </div>

            <div>
              <label
                htmlFor="support-message"
                className="block text-[13.5px] font-semibold text-[#121833]"
              >
                Nội dung câu hỏi / Phản hồi
              </label>
              <textarea
                id="support-message"
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Mô tả triệu chứng, sản phẩm quan tâm hoặc thông tin nhà thuốc muốn đăng ký đại lý..."
                className="mt-1 w-full rounded-xl border border-[#DCE1F0] bg-[#FAFBFF] px-3 py-2 text-[14.5px] font-medium text-[#121833] placeholder:text-[#4B5678]"
              />
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0201FD] py-2.5 text-[15px] font-bold text-white hover:bg-[#0200CC]"
            >
              <Send size={15} />
              <span>Gửi phản hồi cho NESPHAR</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
