import React from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  FileCheck2,
  HeartPulse,
  PhoneCall,
  RefreshCcw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { ArticleItem } from "@/types";

export const ArticleVisualHeader: React.FC<{
  article: ArticleItem;
  heightClass?: string;
}> = ({ article, heightClass = "h-[126px]" }) => {
  const getIcon = () => {
    switch (article.slug) {
      case "chinh-sach-bao-mat":
        return <ShieldCheck size={42} strokeWidth={1.7} className="text-[#0201FD]" />;
      case "chinh-sach-doi-tra":
        return <RefreshCcw size={40} strokeWidth={1.7} className="text-[#0201FD]" />;
      case "chinh-sach-giao-hang":
        return <Truck size={42} strokeWidth={1.7} className="text-[#0201FD]" />;
      case "thong-tin-lien-he":
        return <PhoneCall size={40} strokeWidth={1.7} className="text-[#0201FD]" />;
      case "gioi-thieu-nesphar":
        return <Building2 size={42} strokeWidth={1.7} className="text-[#0201FD]" />;
      case "cam-nang-bao-ve-gan":
        return <HeartPulse size={42} strokeWidth={1.7} className="text-[#0201FD]" />;
      default:
        return <FileCheck2 size={42} strokeWidth={1.7} className="text-[#0201FD]" />;
    }
  };

  const bgMap: Record<ArticleItem["bannerTone"], string> = {
    emerald: "bg-[#E8EFFF]",
    teal: "bg-[#E4EFFB]",
    mint: "bg-[#EAEFFD]",
    botanical: "bg-[#EDF1FC]",
  };

  return (
    <div
      className={`relative flex w-full items-center justify-between gap-2.5 overflow-hidden px-3.5 ${heightClass} ${
        bgMap[article.bannerTone]
      }`}
    >
      <div className="z-10 min-w-0 flex-1">
        <div className="line-clamp-2 text-[15px] font-extrabold uppercase leading-snug text-[#0201FD]">
          {article.title}
        </div>
        <div className="mt-2.5 inline-flex items-center whitespace-nowrap rounded-full bg-[#0201FD] px-2.5 py-0.5 text-[10.5px] font-bold tracking-[-0.01em] text-white">
          Nesphar Pharmaceutical
        </div>
      </div>

      <div className="z-10 flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl border border-[#BACBFF] bg-white">
        {getIcon()}
      </div>
    </div>
  );
};

export const ArticleCard: React.FC<{ article: ArticleItem }> = ({ article }) => {
  const navigate = useNavigate();

  return (
    <article
      onClick={() => navigate(`/policy/${article.slug}`)}
      className="flex w-[264px] shrink-0 cursor-pointer flex-col overflow-hidden rounded-xl border border-[#DCE1F0] bg-white transition-colors hover:border-[#7D9BFF]"
    >
      <ArticleVisualHeader article={article} />
      <div className="p-3">
        <h3 className="line-clamp-1 text-[15px] font-bold text-[#121833]">
          {article.title}
        </h3>
        <p className="mt-1 line-clamp-1 text-[13px] font-medium text-[#323C5E]">
          {article.summary}
        </p>
      </div>
    </article>
  );
};
