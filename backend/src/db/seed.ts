import fs from "node:fs";
import path from "node:path";
import { db, UPLOADS_DIR } from "./database";
import { ROLE_DEFAULT_PERMISSIONS } from "../middleware/auth";
import { hashPassword } from "../utils/security";

interface RealCatalogBatch {
  batchCode: string;
  mfgDate: string;
  expDate: string;
  qty: number;
  costPrice: number;
  shelfLocation: string;
}

interface RealCatalogProduct {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  tags: string[];
  isPrescription: boolean;
  promoBadge: string;
  volumeTiers: Array<{
    minQty: number;
    maxQty: number | null;
    unitPrice: number;
    label: string;
  }>;
  brand: string;
  manufacturer: string;
  supplier: string;
  origin: string;
  registrationNo: string;
  baseUnit: string;
  specification: string;
  costPrice: number;
  retailPrice: number;
  originalPrice: number;
  imageFile: string;
  isNew: boolean;
  isBestSeller: boolean;
  isFlashPromo: boolean;
  soldCount: number;
  shortSummary: string;
  ingredients: string;
  benefits: string[];
  dosage: string;
  targetUsers: string;
  storageNote: string;
  disclaimer: string;
  unitOptions: Array<{
    id: string;
    unitName: string;
    specificationLabel: string;
    multiplier: number;
    extraSavePercent?: number;
  }>;
  batches: RealCatalogBatch[];
}

interface RealCatalogDataset {
  categories: Array<{
    id: string;
    name: string;
    shortName: string;
    iconKey: string;
    description: string;
    sortOrder: number;
  }>;
  productTags: Array<{
    id: string;
    name: string;
    shortName: string;
    iconKey: string;
    description: string;
  }>;
  products: RealCatalogProduct[];
}

function loadRealCatalogDataset(): RealCatalogDataset {
  const candidates = [
    path.resolve(__dirname, "../../assets/realCatalogData.json"),
    path.resolve(__dirname, "./realCatalogData.json"),
    path.resolve(__dirname, "../../src/db/realCatalogData.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8")) as RealCatalogDataset;
    }
  }
  throw new Error("Missing realCatalogData.json in backend assets/db");
}

function formatDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateTimeOffset(daysOffset: number, timeStr = "09:30:00"): string {
  return `${formatDateOffset(daysOffset)} ${timeStr}`;
}

function buildMinimalPdfBuffer(lines: string[]): Buffer {
  const safeLines = lines.map((l) =>
    l
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[()\\]/g, "")
  );

  const textOps = [
    "BT",
    "/F1 16 Tf",
    "50 760 Td",
    `(${safeLines[0] || "CONG TY TNHH DUOC PHAM NESPHAR"}) Tj`,
    "/F1 11 Tf",
  ];
  for (let i = 1; i < safeLines.length; i += 1) {
    textOps.push("0 -22 Td");
    textOps.push(`(${safeLines[i]}) Tj`);
  }
  textOps.push("ET");
  const streamContent = textOps.join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "utf8")} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

function copyDirFilesIfMissing(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirFilesIfMissing(srcPath, dstPath);
    } else if (!fs.existsSync(dstPath)) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function ensureMediaAndDocs(): void {
  const mediaTarget = path.join(UPLOADS_DIR, "media");
  fs.mkdirSync(mediaTarget, { recursive: true });

  const baseMediaCandidates = [
    path.resolve(__dirname, "../../assets/media"),
    path.resolve(__dirname, "../../../mini-app/src/static/images"),
  ];
  for (const srcDir of baseMediaCandidates) {
    if (fs.existsSync(srcDir)) {
      copyDirFilesIfMissing(srcDir, mediaTarget);
      break;
    }
  }

  const catalogMediaCandidates = [
    path.resolve(__dirname, "../../assets/media/catalog"),
    path.resolve(__dirname, "../../../mini-app/src/static/catalog"),
  ];
  for (const srcCat of catalogMediaCandidates) {
    if (fs.existsSync(srcCat)) {
      copyDirFilesIfMissing(srcCat, path.join(mediaTarget, "catalog"));
      break;
    }
  }

  const docsTarget = path.join(UPLOADS_DIR, "docs");
  fs.mkdirSync(docsTarget, { recursive: true });

  const genericDocs: Array<{ fileName: string; regNo: string; supplier: string }> = [
    {
      fileName: "HoSoCongBo-BioCare-DKSP.pdf",
      regNo: "2401/2025/DKSP",
      supplier: "Cong ty BioCare (TPBVSK Nhap khau USA / Italy / Turkey)",
    },
    {
      fileName: "HoSoCongBo-AnThien-GMP.pdf",
      regNo: "VD-31001-24",
      supplier: "Cong ty CP Duoc pham An Thien (Chuan GMP-WHO)",
    },
    {
      fileName: "HoSoCongBo-Dapharco-BYT.pdf",
      regNo: "DPC-202601/BYT",
      supplier: "Cong ty CP Duoc - Thiet bi Y te Da Nang (Dapharco)",
    },
  ];

  for (const doc of genericDocs) {
    const filePath = path.join(docsTarget, doc.fileName);
    if (!fs.existsSync(filePath)) {
      const pdfBuf = buildMinimalPdfBuffer([
        "HO SO PHAP LY & CONG BO LUU HANH SAN PHAM - NESPHAR",
        "------------------------------------------------------------",
        "Don vi phan phoi: CONG TY TNHH DUOC PHAM NESPHAR",
        "Ma so doanh nghiep (MST): 3002297464",
        "Dia chi: So 90 Duong Ha Hoang, P. Tran Phu, Tinh Ha Tinh",
        "Nguoi dai dien phap luat: Ba Nguyen Thi Huong - Giam doc",
        "------------------------------------------------------------",
        `Nha cung cap / Hang san xuat: ${doc.supplier}`,
        `So Dang ky / Ho so tham chieu: ${doc.regNo}`,
        "Tieu chuan bao quan kho: GSP / GDP - Kiem soat So lo & HSD (FEFO)",
        "Hotline Duoc si phu trach chuyen mon: 0926.090.668 - 0978.420.766",
      ]);
      fs.writeFileSync(filePath, pdfBuf);
    }
  }
}

function resolveDocForCategory(categoryId: string): { url: string; name: string } {
  if (categoryId === "cty-biocare") {
    return {
      url: "/uploads/docs/HoSoCongBo-BioCare-DKSP.pdf",
      name: "HoSoCongBo-BioCare-DKSP.pdf",
    };
  }
  if (categoryId === "cty-an-thien") {
    return {
      url: "/uploads/docs/HoSoCongBo-AnThien-GMP.pdf",
      name: "HoSoCongBo-AnThien-GMP.pdf",
    };
  }
  return {
    url: "/uploads/docs/HoSoCongBo-Dapharco-BYT.pdf",
    name: "HoSoCongBo-Dapharco-BYT.pdf",
  };
}

function resolveFallbackImageForCategory(categoryId: string): string {
  if (categoryId === "cty-biocare") return "/uploads/media/prod-omega.jpg";
  if (categoryId === "cty-an-thien") return "/uploads/media/prod-kids-syrup.jpg";
  return "/uploads/media/prod-medical-kit.jpg";
}

function populateCatalogOnly(dataset: RealCatalogDataset, createdNow: string): void {
  // 1. Save official Multi-Tags definition in system_settings
  db.prepare(`
    INSERT INTO system_settings (key, value_json)
    VALUES ('product_tags', ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
  `).run(JSON.stringify(dataset.productTags));

  // 2. Categories (9 Partner Companies)
  const insertCat = db.prepare(`
    INSERT INTO categories (id, name, short_name, icon_key, description, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      short_name = excluded.short_name,
      icon_key = excluded.icon_key,
      description = excluded.description,
      sort_order = excluded.sort_order,
      is_active = 1
  `);
  for (const c of dataset.categories) {
    insertCat.run(c.id, c.name, c.shortName, c.iconKey, c.description, c.sortOrder);
  }

  // 3. Real Products (367 items from BioCare, An Thiên, Dapharco) + Real GSP/ERP Batches (sold_count = 0)
  const insertProd = db.prepare(`
    INSERT INTO products (
      id, sku, name, category_id, brand, manufacturer, supplier, origin,
      registration_no, declaration_doc_url, declaration_doc_name, base_unit, specification,
      cost_price, retail_price, original_price, min_stock_alert, image_url, gallery_json,
      unit_options_json, allowed_tiers_json, channels_json,
      tags_json, is_prescription, promo_badge, volume_tiers_json,
      is_visible, is_new, is_best_seller, is_flash_promo, has_video_preview, sold_count,
      short_summary, ingredients, benefits_json, dosage, target_users, storage_note, disclaimer, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, '["retail","clinic","pharmacy","distributor"]', '["zalo_mini_app","wholesale_portal"]',
      ?, ?, ?, ?,
      1, ?, ?, ?, 0, 0,
      ?, ?, ?, ?, ?, ?, ?, ?
    )
  `);

  const insertBatch = db.prepare(`
    INSERT INTO inventory_batches (
      id, product_id, batch_code, mfg_date, exp_date, cost_price,
      initial_qty, remaining_qty, shelf_location, supplier_invoice, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `);

  let batchSeq = 1;
  for (const p of dataset.products) {
    const doc = resolveDocForCategory(p.categoryId);
    const imgUrl = p.imageFile
      ? `/uploads/media/catalog/${p.imageFile}`
      : resolveFallbackImageForCategory(p.categoryId);

    insertProd.run(
      p.id,
      p.sku,
      p.name,
      p.categoryId,
      p.brand,
      p.manufacturer,
      p.supplier,
      p.origin,
      p.registrationNo,
      doc.url,
      doc.name,
      p.baseUnit,
      p.specification,
      p.costPrice,
      p.retailPrice,
      p.originalPrice,
      20,
      imgUrl,
      JSON.stringify([imgUrl]),
      JSON.stringify(p.unitOptions),
      JSON.stringify(p.tags || []),
      p.isPrescription ? 1 : 0,
      p.promoBadge || "",
      JSON.stringify(p.volumeTiers || []),
      p.isNew ? 1 : 0,
      p.isBestSeller ? 1 : 0,
      p.isFlashPromo ? 1 : 0,
      p.shortSummary,
      p.ingredients,
      JSON.stringify(p.benefits || []),
      p.dosage,
      p.targetUsers,
      p.storageNote,
      p.disclaimer,
      createdNow
    );

    for (const b of p.batches) {
      const bId = `bat-${p.id}-${batchSeq++}`;
      insertBatch.run(
        bId,
        p.id,
        b.batchCode,
        b.mfgDate,
        b.expDate,
        b.costPrice,
        b.qty,
        b.qty,
        b.shelfLocation,
        `PNK-${p.categoryId.toUpperCase()}-2026`,
        createdNow
      );
    }
  }

  // 4. Update Hero Banners to showcase real partner lines
  db.exec(`DELETE FROM banners;`);
  const insertBanner = db.prepare(`
    INSERT INTO banners (id, badge, title, points_json, image_url, cta_link, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertBanner.run(
    "banner-1",
    "BIOCARE NHẬP KHẨU MỸ · Ý",
    "TPBVSK Nhập khẩu — Giá sỉ bậc thang",
    JSON.stringify([
      "32 mã BioCare nhập khẩu Mỹ, Ý phân phối chính hãng",
      "Giá sỉ tự động: 1–5 · 6–20 · 21+ hộp",
      "Đầy đủ công bố BYT & tư vấn Dược sĩ",
    ]),
    "/uploads/media/hero-banner-1.jpg",
    "/categories?cat=cty-biocare",
    1
  );
  insertBanner.run(
    "banner-2",
    "CTKM DAPHARCO THÁNG 10",
    "Ưu đãi Mua X Tặng Y cho Nhà thuốc & Gia đình",
    JSON.stringify([
      "135 mã Vật tư y tế, Sát khuẩn, Tinh dầu & TPBVSK Dapharco",
      "Khuyến mãi Mua 6 tặng 2, Mua 10 tặng 4 áp dụng toàn tỉnh",
      "Kiểm soát chặt chẽ Số lô & Hạn dùng chuẩn GSP/FEFO",
    ]),
    "/uploads/media/hero-banner-2.jpg",
    "/categories?cat=cty-dapharco",
    2
  );
  insertBanner.run(
    "banner-3",
    "DƯỢC PHẨM AN THIÊN GMP-WHO",
    "191 danh mục Thuốc & Mẹ Bé phân loại chuẩn Bộ Y Tế",
    JSON.stringify([
      "Phân tách minh bạch thẻ Thuốc kê đơn, Không kê đơn & Mẹ Và Bé",
      "Freeship đơn sỉ Nhà thuốc/Quầy thuốc từ 1.200.000đ",
      "Hotline Dược sĩ phụ trách: 0926.090.668",
    ]),
    "/uploads/media/prod-bp-monitor.jpg",
    "/categories?cat=cty-an-thien",
    3
  );
}

const OFFICIAL_COMPANY_INFO = {
  companyName: "CÔNG TY TNHH DƯỢC PHẨM NESPHAR",
  shortName: "Dược Phẩm NESPHAR",
  taxCode: "3002297464",
  gppNumber: "3825/ĐKKDD-HT",
  cchnNumber: "2776/CCHN-D-SYT-HT",
  representative: "Bà Nguyễn Thị Hương",
  address: "Số 90 Đường Hà Hoàng, Tổ dân phố Đoài Thịnh, P. Trần Phú, tỉnh Hà Tĩnh",
  hotline: "0926090668",
  hotlineDisplay: "0926.090.668",
  secondaryHotline: "0978.420.766",
  email: "Duocphamnesphar@gmail.com",
  zaloOaId: "4490716441165809191",
  miniAppId: "1283290697529026891",
  workingHours: "07:30 – 21:30 (Tất cả các ngày trong tuần)",
  freeShipThreshold: 250000,
  defaultShippingFee: 25000,
};

export function seedInitialData(): void {
  ensureMediaAndDocs();
  const dataset = loadRealCatalogDataset();
  const createdNow = formatDateTimeOffset(-14, "08:00:00");

  const existingStaff = db
    .prepare(`SELECT COUNT(*) AS cnt FROM staff_users`)
    .get() as { cnt: number };

  if (existingStaff.cnt > 0) {
    // One-time Go-Live clean purge & official license 3825/ĐKKDD-HT migration
    const alreadyCleaned = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'golive_clean_v1'`)
      .get() as { cnt: number };

    if (alreadyCleaned.cnt === 0) {
      db.exec("BEGIN;");
      try {
        db.exec(`
          DELETE FROM order_items;
          DELETE FROM orders;
          DELETE FROM loyalty_transactions;
          DELETE FROM support_tickets;
          DELETE FROM customer_addresses;
          DELETE FROM customers;
          DELETE FROM notification_reads;
          DELETE FROM notifications;
          DELETE FROM inventory_movements;
          DELETE FROM audit_logs;
          UPDATE products SET sold_count = 0;
          UPDATE vouchers SET used_count = 0;
        `);

        // Sync category sort orders (BioCare at #8) & canonical 7 product tags
        const upsertCat = db.prepare(`
          INSERT INTO categories (id, name, short_name, icon_key, description, sort_order, is_active)
          VALUES (?, ?, ?, ?, ?, ?, 1)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            short_name = excluded.short_name,
            icon_key = excluded.icon_key,
            description = excluded.description,
            sort_order = excluded.sort_order
        `);
        for (const c of dataset.categories) {
          upsertCat.run(c.id, c.name, c.shortName, c.iconKey, c.description, c.sortOrder);
        }

        db.prepare(`
          INSERT INTO system_settings (key, value_json) VALUES ('product_tags', ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
        `).run(JSON.stringify(dataset.productTags));

        db.prepare(`
          INSERT INTO system_settings (key, value_json) VALUES ('company_info', ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
        `).run(JSON.stringify(OFFICIAL_COMPANY_INFO));

        db.prepare(`DELETE FROM system_settings WHERE key IN ('payment_config', 'alert_config')`).run();

        // Update shipping (COD only) & legal (3825/ĐKKDD-HT) articles
        db.prepare(`
          UPDATE articles
          SET summary = ?, sections_json = ?
          WHERE slug = 'chinh-sach-giao-hang'
        `).run(
          "Giao nhanh nội tỉnh Hà Tĩnh trong ngày, giao tuyến huyện/liên tỉnh chuẩn bảo quản GSP/GDP và thanh toán khi nhận hàng (COD).",
          JSON.stringify([
            {
              heading: "Phương thức vận chuyển & Thanh toán",
              paragraphs: [
                "1. Hỗ trợ đồng kiểm tem niêm phong, Số lô (Batch/Lot) và Hạn sử dụng trước khi nhận hàng.",
                "2. Hình thức thanh toán: Thanh toán trực tiếp khi nhận hàng (COD) cho nhân viên giao nhận của Công ty TNHH Dược Phẩm NESPHAR hoặc đơn vị vận chuyển liên kết.",
              ],
            },
          ])
        );

        db.prepare(`
          UPDATE articles
          SET summary = ?, sections_json = ?
          WHERE slug = 'thong-tin-lien-he'
        `).run(
          "Thông tin pháp nhân chính thức, Giấy chứng nhận đủ điều kiện kinh doanh dược và tổng đài Dược sĩ tư vấn NESPHAR.",
          JSON.stringify([
            {
              heading: "Đơn vị chủ quản ứng dụng",
              paragraphs: [
                "Tên doanh nghiệp: CÔNG TY TNHH DƯỢC PHẨM NESPHAR (NESPHAR PHARMACEUTICAL CO., LTD)",
                "Mã số doanh nghiệp: 3002297464 (Sở Tài chính tỉnh Hà Tĩnh cấp ngày 31/07/2025)",
                "Giấy chứng nhận Đủ điều kiện kinh doanh dược số: 3825/ĐKKDD-HT (Sở Y tế Hà Tĩnh cấp ngày 24/11/2025)",
                "Người đại diện pháp luật & Phụ trách chuyên môn Dược: DSĐH. Nguyễn Thị Hương — CCHN Dược số: 2776/CCHN-D-SYT-HT",
                "Trụ sở kinh doanh: Số 90 Đường Hà Hoàng, Tổ dân phố Đoài Thịnh, Phường Trần Phú, tỉnh Hà Tĩnh.",
                "Hotline Dược sĩ: 0926.090.668 – 0978.420.766 | Email: Duocphamnesphar@gmail.com",
              ],
            },
          ])
        );

        db.prepare(`INSERT INTO system_settings (key, value_json) VALUES ('golive_clean_v1', '"done"')`).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }

    // One-time Zalo Regulated Products sync (v21): clean tags_json, is_prescription, TPBVSK disclaimers & BioCare sort_order without touching orders/customers
    const alreadyRegSynced = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'zalo_regulated_v21'`)
      .get() as { cnt: number };

    if (alreadyRegSynced.cnt === 0) {
      db.exec("BEGIN;");
      try {
        const updateProdReg = db.prepare(`
          UPDATE products
          SET tags_json = ?,
              is_prescription = ?,
              disclaimer = ?,
              registration_no = CASE WHEN id = 'bio-014' THEN ? ELSE registration_no END
          WHERE id = ?
        `);
        for (const p of dataset.products) {
          updateProdReg.run(
            JSON.stringify(p.tags || []),
            p.isPrescription ? 1 : 0,
            p.disclaimer,
            p.registrationNo,
            p.id
          );
        }

        const upsertCat = db.prepare(`
          INSERT INTO categories (id, name, short_name, icon_key, description, sort_order, is_active)
          VALUES (?, ?, ?, ?, ?, ?, 1)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            short_name = excluded.short_name,
            icon_key = excluded.icon_key,
            description = excluded.description,
            sort_order = excluded.sort_order
        `);
        for (const c of dataset.categories) {
          upsertCat.run(c.id, c.name, c.shortName, c.iconKey, c.description, c.sortOrder);
        }

        db.prepare(`
          INSERT INTO system_settings (key, value_json) VALUES ('product_tags', ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
        `).run(JSON.stringify(dataset.productTags));

        db.prepare(
          `INSERT INTO system_settings (key, value_json) VALUES ('zalo_regulated_v21', '"done"')`
        ).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }

    // One-time BioCare official Số ĐKSP sync (v22): sync verified Ministry of Health registration_no for 16 BioCare TPBVSK products
    const alreadyDkspV22 = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'zalo_regulated_v22'`)
      .get() as { cnt: number };

    if (alreadyDkspV22.cnt === 0) {
      db.exec("BEGIN;");
      try {
        const verifiedIds = new Set([
          "bio-002",
          "bio-003",
          "bio-005",
          "bio-010",
          "bio-011",
          "bio-013",
          "bio-014",
          "bio-018",
          "bio-019",
          "bio-021",
          "bio-023",
          "bio-024",
          "bio-026",
          "bio-027",
          "bio-028",
          "bio-033",
        ]);
        const updateDksp = db.prepare(`UPDATE products SET registration_no = ? WHERE id = ?`);
        for (const p of dataset.products) {
          if (verifiedIds.has(p.id)) {
            updateDksp.run(p.registrationNo, p.id);
          }
        }
        db.prepare(
          `INSERT INTO system_settings (key, value_json) VALUES ('zalo_regulated_v22', '"done"')`
        ).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }

    // One-time catalog sync (v23): remove 9 discontinued items (1 BioCare FERROVEF + 8 Dapharco) & clear 4 expired Dapharco promo badges per updated supplier sheets
    const alreadyCatalogV23 = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'zalo_regulated_v23'`)
      .get() as { cnt: number };

    if (alreadyCatalogV23.cnt === 0) {
      db.exec("BEGIN;");
      try {
        const removedIds = [
          "bio-020",
          "dp-009",
          "dp-010",
          "dp-013",
          "dp-026",
          "dp-027",
          "dp-028",
          "dp-037",
          "dp-041",
        ];
        const delProd = db.prepare(`DELETE FROM products WHERE id = ?`);
        for (const rid of removedIds) {
          delProd.run(rid);
        }

        const clearPromoIds = ["dp-025", "dp-029", "dp-031", "dp-032"];
        const clrPromo = db.prepare(`UPDATE products SET promo_badge = '' WHERE id = ?`);
        for (const cid of clearPromoIds) {
          clrPromo.run(cid);
        }

        db.prepare(`
          UPDATE categories
          SET description = 'Thực phẩm bảo vệ sức khỏe & Siro nhập khẩu Mỹ, Ý phân phối chính hãng.'
          WHERE id = 'cty-biocare'
        `).run();

        db.prepare(
          `INSERT INTO system_settings (key, value_json) VALUES ('zalo_regulated_v23', '"done"')`
        ).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }

    // One-time BioCare official Số ĐKSP sync Round 2 (v24): sync all 24 verified BioCare TPBVSK registration_no from CBSP BioCare - Mini App
    const alreadyDkspV24 = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'zalo_regulated_v24'`)
      .get() as { cnt: number };

    if (alreadyDkspV24.cnt === 0) {
      db.exec("BEGIN;");
      try {
        const verifiedIdsV24 = new Set([
          "bio-002",
          "bio-003",
          "bio-005",
          "bio-006",
          "bio-007",
          "bio-008",
          "bio-010",
          "bio-011",
          "bio-012",
          "bio-013",
          "bio-014",
          "bio-017",
          "bio-018",
          "bio-019",
          "bio-021",
          "bio-022",
          "bio-023",
          "bio-024",
          "bio-025",
          "bio-026",
          "bio-027",
          "bio-028",
          "bio-031",
          "bio-033",
        ]);
        const updateDkspV24 = db.prepare(`UPDATE products SET registration_no = ? WHERE id = ?`);
        for (const p of dataset.products) {
          if (verifiedIdsV24.has(p.id)) {
            updateDkspV24.run(p.registrationNo, p.id);
          }
        }
        db.prepare(
          `INSERT INTO system_settings (key, value_json) VALUES ('zalo_regulated_v24', '"done"')`
        ).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }

    // One-time BioCare official name, image & ĐKSP sync (v25): sync all 28 verified BioCare TPBVSK items to exact certificate titles & matching packshots
    const alreadyDkspV25 = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'zalo_regulated_v25'`)
      .get() as { cnt: number };

    if (alreadyDkspV25.cnt === 0) {
      db.exec("BEGIN;");
      try {
        const verifiedIdsV25 = new Set([
          "bio-001",
          "bio-002",
          "bio-003",
          "bio-004",
          "bio-005",
          "bio-006",
          "bio-007",
          "bio-008",
          "bio-010",
          "bio-011",
          "bio-012",
          "bio-013",
          "bio-014",
          "bio-016",
          "bio-017",
          "bio-018",
          "bio-019",
          "bio-021",
          "bio-022",
          "bio-023",
          "bio-024",
          "bio-025",
          "bio-026",
          "bio-027",
          "bio-028",
          "bio-030",
          "bio-031",
          "bio-033",
        ]);
        const updateProdV25 = db.prepare(`
          UPDATE products
          SET name = ?,
              registration_no = ?,
              base_unit = ?,
              specification = ?,
              manufacturer = ?,
              image_url = ?,
              gallery_json = ?,
              unit_options_json = ?,
              short_summary = ?,
              ingredients = ?,
              benefits_json = ?,
              dosage = ?,
              target_users = ?
          WHERE id = ?
        `);
        for (const p of dataset.products) {
          if (verifiedIdsV25.has(p.id)) {
            const imgUrl = p.imageFile
              ? `/uploads/media/catalog/${p.imageFile}`
              : resolveFallbackImageForCategory(p.categoryId);
            updateProdV25.run(
              p.name,
              p.registrationNo,
              p.baseUnit,
              p.specification,
              p.manufacturer,
              imgUrl,
              JSON.stringify([imgUrl]),
              JSON.stringify(p.unitOptions),
              p.shortSummary,
              p.ingredients,
              JSON.stringify(p.benefits || []),
              p.dosage,
              p.targetUsers,
              p.id
            );
          }
        }
        db.prepare(
          `INSERT INTO system_settings (key, value_json) VALUES ('zalo_regulated_v25', '"done"')`
        ).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }

    // One-time complete 37/37 TPBVSK official name, origin, manufacturer & ĐKSP sync (v26): final 4 BioCare + 5 Dapharco + full 37-item alignment
    const alreadyDkspV26 = db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_settings WHERE key = 'zalo_regulated_v26'`)
      .get() as { cnt: number };

    if (alreadyDkspV26.cnt === 0) {
      db.exec("BEGIN;");
      try {
        const updateProdV26 = db.prepare(`
          UPDATE products
          SET name = ?,
              registration_no = ?,
              origin = ?,
              base_unit = ?,
              specification = ?,
              manufacturer = ?,
              image_url = ?,
              gallery_json = ?,
              unit_options_json = ?,
              tags_json = ?,
              short_summary = ?,
              ingredients = ?,
              benefits_json = ?,
              dosage = ?,
              target_users = ?
          WHERE id = ?
        `);
        for (const p of dataset.products) {
          if ((p.tags || []).includes("nhom-tpbvsk-nhap-khau")) {
            const imgUrl = p.imageFile
              ? `/uploads/media/catalog/${p.imageFile}`
              : resolveFallbackImageForCategory(p.categoryId);
            updateProdV26.run(
              p.name,
              p.registrationNo,
              p.origin,
              p.baseUnit,
              p.specification,
              p.manufacturer,
              imgUrl,
              JSON.stringify([imgUrl]),
              JSON.stringify(p.unitOptions),
              JSON.stringify(p.tags || []),
              p.shortSummary,
              p.ingredients,
              JSON.stringify(p.benefits || []),
              p.dosage,
              p.targetUsers,
              p.id
            );
          }
        }
        db.prepare(
          `INSERT INTO system_settings (key, value_json) VALUES ('zalo_regulated_v26', '"done"')`
        ).run();
        db.exec("COMMIT;");
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    }
    return;
  }

  const defaultPassHash = hashPassword("Nesphar@2026");

  db.exec("BEGIN");
  try {
    // 1. System Settings
    const settings: Array<[string, unknown]> = [
      ["company_info", OFFICIAL_COMPANY_INFO],
      ["near_expiry_days", 90],
      [
        "tier_discounts",
        {
          retail: 0,
          clinic: 8,
          pharmacy: 12,
          distributor: 18,
        },
      ],
      ["golive_clean_v1", "done"],
      ["zalo_regulated_v21", "done"],
      ["zalo_regulated_v22", "done"],
      ["zalo_regulated_v23", "done"],
      ["zalo_regulated_v24", "done"],
      ["zalo_regulated_v25", "done"],
      ["zalo_regulated_v26", "done"],
    ];
    const insertSetting = db.prepare(
      `INSERT INTO system_settings (key, value_json) VALUES (?, ?)`
    );
    for (const [key, val] of settings) {
      insertSetting.run(key, JSON.stringify(val));
    }

    // 2. Staff Users (RBAC — default accounts preserved for owner to log in & change passwords)
    const insertStaff = db.prepare(`
      INSERT INTO staff_users
        (id, email, password_hash, full_name, role, phone, status, permissions_json, last_login_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
    `);
    insertStaff.run(
      "staff-admin",
      "admin@nesphar.vn",
      defaultPassHash,
      "Nguyễn Thị Hương (Giám đốc)",
      "ADMIN",
      "0926090668",
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.ADMIN),
      null,
      createdNow
    );
    insertStaff.run(
      "staff-sales",
      "sales@nesphar.vn",
      defaultPassHash,
      "DS. Nguyễn Mai Anh",
      "SALES",
      "0978420766",
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.SALES),
      null,
      createdNow
    );
    insertStaff.run(
      "staff-warehouse",
      "kho@nesphar.vn",
      defaultPassHash,
      "Trần Quốc Bảo (Thủ kho GSP)",
      "WAREHOUSE",
      "0914882310",
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.WAREHOUSE),
      null,
      createdNow
    );

    // 3. Official Vouchers (0 used_count, ready for real orders)
    const insertVoucher = db.prepare(`
      INSERT INTO vouchers
        (id, code, title, description, discount_type, discount_value, max_discount, min_order_value, expiry_date, usage_limit, used_count, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)
    `);
    insertVoucher.run("v-nesphar30", "NESPHAR30", "Giảm 30.000đ đơn từ 299.000đ", "Áp dụng cho tất cả Thực phẩm bảo vệ sức khỏe & Vật tư y tế trên Mini App.", "fixed", 30000, null, 299000, "31/12/2027", 500);
    insertVoucher.run("v-chao20", "BANMOI20", "Giảm 20.000đ Chào bạn mới Zalo", "Ưu đãi dành cho đơn hàng đầu tiên từ 150.000đ trên NESPHAR Mini App.", "fixed", 20000, null, 150000, "31/12/2027", 1000);
    insertVoucher.run("v-giaohang", "FREESHIPHT", "Hỗ trợ 25.000đ phí giao hàng", "Miễn/giảm phí vận chuyển cho đơn từ 250.000đ tại Hà Tĩnh & toàn quốc.", "fixed", 25000, null, 250000, "31/12/2027", 800);
    insertVoucher.run("v-b2b5", "DOITAC5", "Chiết khấu thêm 5% (Tối đa 150.000đ)", "Ưu đãi cộng thêm cho đơn hàng từ 1.000.000đ (Khách lẻ & Đối tác Nhà thuốc).", "percent", 5, 150000, 1000000, "31/12/2027", 300);

    // 4. Mandatory Zalo Legal Articles (COD only + exact 3825/ĐKKDD-HT & 2776/CCHN-D-SYT-HT)
    const articles = [
      {
        slug: "dieu-khoan-chinh-sach",
        group: "policy",
        label: "Điều khoản sử dụng",
        title: "Điều khoản chính sách sử dụng",
        summary: "Quy định chung về quyền và trách nhiệm khi tra cứu thông tin và đặt mua sản phẩm trên Zalo Mini App NESPHAR.",
        tone: "emerald",
        author: "Dược Phẩm NESPHAR",
        sections: [
          {
            heading: "1. Phạm vi danh mục & Quy định Thuốc kê đơn (Rx)",
            paragraphs: [
              "Ứng dụng Zalo Mini App chính thức của CÔNG TY TNHH DƯỢC PHẨM NESPHAR (MST: 3002297464 — Giấy CN ĐĐKKDD số: 3825/ĐKKDD-HT) niêm yết minh bạch Thực phẩm bảo vệ sức khỏe, Vật tư y tế, Thiết bị y tế và Danh mục Dược phẩm phân phối chính hãng.",
              "Đối với mặt hàng thuộc Nhóm thuốc kê đơn (Rx), khách hàng cá nhân chỉ tra cứu thông tin và kết nối Dược sĩ tư vấn; tính năng đặt sỉ trực tuyến chỉ mở cho đối tác Nhà thuốc/Phòng khám đã xác thực chứng chỉ GPP/GPHĐ.",
            ],
          },
        ],
      },
      {
        slug: "chinh-sach-bao-mat",
        group: "policy",
        label: "Điều khoản sử dụng",
        title: "Chính sách bảo mật dữ liệu cá nhân",
        summary: "Cam kết bảo vệ dữ liệu cá nhân người dùng theo Nghị định 13/2023/NĐ-CP và quy chuẩn bảo mật Zalo Mini App.",
        tone: "teal",
        author: "Dược Phẩm NESPHAR",
        sections: [
          {
            heading: "Cam kết bảo mật theo Nghị định 13/2023/NĐ-CP",
            paragraphs: [
              "Thông tin cá nhân và hồ sơ cơ sở dược của Quý khách được bảo mật tuyệt đối trên máy chủ nội bộ NESPHAR, chỉ phục vụ xác nhận và giao nhận đơn hàng.",
            ],
          },
        ],
      },
      {
        slug: "chinh-sach-doi-tra",
        group: "policy",
        label: "Điều khoản sử dụng",
        title: "Chính sách kiểm hàng & đổi trả",
        summary: "Đồng kiểm khi nhận hàng, đổi mới 100% sản phẩm lỗi bao bì, sai quy cách hoặc cận hạn.",
        tone: "mint",
        author: "Dược Phẩm NESPHAR",
        sections: [
          {
            heading: "Quyền đồng kiểm Số lô & Hạn dùng",
            paragraphs: [
              "Tất cả kiện hàng từ NESPHAR đều hỗ trợ đồng kiểm tem niêm phong, Số lô (Batch/Lot) và Hạn sử dụng trước khi thanh toán.",
            ],
          },
        ],
      },
      {
        slug: "chinh-sach-giao-hang",
        group: "policy",
        label: "Điều khoản sử dụng",
        title: "Chính sách giao hàng & thanh toán",
        summary: "Giao nhanh nội tỉnh Hà Tĩnh trong ngày, giao tuyến huyện/liên tỉnh chuẩn bảo quản GSP/GDP và thanh toán khi nhận hàng (COD).",
        tone: "botanical",
        author: "Dược Phẩm NESPHAR",
        sections: [
          {
            heading: "Phương thức vận chuyển & Thanh toán",
            paragraphs: [
              "1. Hỗ trợ đồng kiểm tem niêm phong, Số lô (Batch/Lot) và Hạn sử dụng trước khi nhận hàng.",
              "2. Hình thức thanh toán: Thanh toán trực tiếp khi nhận hàng (COD) cho nhân viên giao nhận của Công ty TNHH Dược Phẩm NESPHAR hoặc đơn vị vận chuyển liên kết.",
            ],
          },
        ],
      },
      {
        slug: "thong-tin-lien-he",
        group: "about",
        label: "VỀ CHÚNG TÔI",
        title: "Thông tin liên hệ & Pháp lý",
        summary: "Thông tin pháp nhân chính thức, Giấy chứng nhận đủ điều kiện kinh doanh dược và tổng đài Dược sĩ tư vấn NESPHAR.",
        tone: "emerald",
        author: "P. Trần Phú, Tỉnh Hà Tĩnh",
        sections: [
          {
            heading: "Đơn vị chủ quản ứng dụng",
            paragraphs: [
              "Tên doanh nghiệp: CÔNG TY TNHH DƯỢC PHẨM NESPHAR (NESPHAR PHARMACEUTICAL CO., LTD)",
              "Mã số doanh nghiệp: 3002297464 (Sở Tài chính tỉnh Hà Tĩnh cấp ngày 31/07/2025)",
              "Giấy chứng nhận Đủ điều kiện kinh doanh dược số: 3825/ĐKKDD-HT (Sở Y tế Hà Tĩnh cấp ngày 24/11/2025)",
              "Người đại diện pháp luật & Phụ trách chuyên môn Dược: DSĐH. Nguyễn Thị Hương — CCHN Dược số: 2776/CCHN-D-SYT-HT",
              "Trụ sở kinh doanh: Số 90 Đường Hà Hoàng, Tổ dân phố Đoài Thịnh, Phường Trần Phú, tỉnh Hà Tĩnh.",
              "Hotline Dược sĩ: 0926.090.668 – 0978.420.766 | Email: Duocphamnesphar@gmail.com",
            ],
          },
        ],
      },
      {
        slug: "gioi-thieu-nesphar",
        group: "about",
        label: "VỀ CHÚNG TÔI",
        title: "Giới thiệu Dược Phẩm NESPHAR",
        summary: "Đối tác phân phối uy tín của Dapharco, Dược TW3, An Thiên, Phú Thái, Minh Cường, Nam Việt, Phenikaa, BioCare tại Miền Trung.",
        tone: "teal",
        author: "Dược Phẩm NESPHAR",
        sections: [
          {
            heading: "Hệ thống phân phối chuẩn GSP / GDP",
            paragraphs: [
              "NESPHAR cung cấp danh mục hơn 360+ mặt hàng thuốc, TPBVSK nhập khẩu và vật tư y tế chính hãng, kiểm soát chặt chẽ Số lô & Hạn dùng theo nguyên tắc FEFO.",
            ],
          },
        ],
      },
      {
        slug: "cam-nang-bao-ve-gan",
        group: "health",
        label: "TIN SỨC KHỎE",
        title: "5 nguyên tắc vàng bảo vệ sức khỏe chủ động mỗi ngày",
        summary: "Cách phối hợp vi chất nhập khẩu và đọc đúng nhãn Thuốc kê đơn / Không kê đơn an toàn cho gia đình.",
        tone: "botanical",
        author: "Ban Dược học NESPHAR",
        sections: [
          {
            heading: "Sử dụng thuốc & TPBVSK đúng phân loại",
            paragraphs: [
              "Luôn kiểm tra kỹ nhãn phân loại Thuốc kê đơn (Rx), Thuốc không kê đơn (OTC) hoặc Thực phẩm bảo vệ sức khỏe và tham vấn Dược sĩ chuyên môn trước khi phối hợp.",
            ],
          },
        ],
      },
    ];
    const insertArt = db.prepare(`
      INSERT INTO articles
        (slug, article_group, category_label, title, summary, banner_tone, author_location, sections_json, is_published, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const a of articles) {
      insertArt.run(a.slug, a.group, a.label, a.title, a.summary, a.tone, a.author, JSON.stringify(a.sections), createdNow);
    }

    // 5. Populate 9 Company Categories + 367 Real Products + Batches + Banners (0 fake orders/customers)
    populateCatalogOnly(dataset, createdNow);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
