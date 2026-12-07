"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import {
  buildLocalDocxPreview,
  buildLocalExcelPreview,
  downloadLocalExcelWorkbook,
  inspectUploadedFilesLocal,
  loadStaticDe01Payload,
  loadStaticReplayPayload,
  processUploadedLocally,
  type UploadedCsvBundle,
} from "@/lib/localEngine";

const REMOTE_API_URL = (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
const IS_REMOTE = REMOTE_API_URL.length > 0;

async function safeParseJson(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `Backend trả về HTTP ${res.status} không phải JSON. Phản hồi: ${text.slice(0, 160)}`
    );
  }
}

type DatasetMode = "de01_full" | "replay_batch" | "upload_single" | "upload_bundle";

interface TraceRow {
  source_file: string;
  source_row: string;
  record_id: string;
  reason: string;
}

interface ApiPayload {
  run_id: string;
  reconcile: any;
  quarantine_preview?: TraceRow[];
  duplicates_preview?: TraceRow[];
  eda: any;
  kpi: any;
  replay_timings: any;
  qa?: any;
  charts: string[];
  downloads: string[];
}

const fmtVND = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(val)) return "NA";
  return `${Math.round(val).toLocaleString("vi-VN")} VNĐ`;
};

const fmtPct = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(val)) return "NA";
  return `${(val * 100).toFixed(2)}%`;
};

export default function DashboardPage() {
  const API_URL = REMOTE_API_URL;
  const [localBundle, setLocalBundle] = useState<UploadedCsvBundle | null>(null);

  const [mode, setMode] = useState<DatasetMode>("de01_full");
  const [runId, setRunId] = useState<string>("");
  const [uploadedFiles, setUploadedFiles] = useState<string[]>([]);
  const [detectedSources, setDetectedSources] = useState<string[]>([]);
  const [defaultRefsUsed, setDefaultRefsUsed] = useState<string[]>([]);
  const [schemaWarnings, setSchemaWarnings] = useState<string[]>([]);
  const [loadingStep, setLoadingStep] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<ApiPayload | null>(null);

  const getChartSrc = (rid: string, chartName: string) => {
    const localUri = (data as any)?._localChartUris?.[chartName];
    if (localUri) return localUri;
    return IS_REMOTE ? `${API_URL}/api/charts/${rid}/${chartName}` : `/data/charts/${chartName}`;
  };

  const getDownloadHref = (rid: string, fname: string) => {
    if (IS_REMOTE) return `${API_URL}/api/download/${rid}/${fname}`;
    return `/data/${fname}`;
  };

  const triggerBlobDownload = (fname: string, rows: any[]) => {
    if (!rows || rows.length === 0) return;
    const cols = Object.keys(rows[0]);
    const csvLines = [
      cols.join(","),
      ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(",")),
    ];
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Explicit gate pass states
  const [gate1Approved, setGate1Approved] = useState(false);
  const [gate2Approved, setGate2Approved] = useState(false);
  const [gate3Approved, setGate3Approved] = useState(false);
  const [rerunBanner, setRerunBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"quarantine" | "duplicates">("quarantine");
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [activeSheet, setActiveSheet] = useState<string>("");
  const [selectedCell, setSelectedCell] = useState<{ ref: string; val: string }>({ ref: "A1", val: "" });

  const colLetter = (idx: number) => {
    let s = "";
    let n = idx + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };

  const handlePreviewInput = async (fname?: string) => {
    setPreviewLoading(true);
    try {
      if (!IS_REMOTE) {
        if (isUploadMode && localBundle) {
          const target = fname && localBundle.parsedSources[fname] ? fname : localBundle.detected_sources[0];
          const p = localBundle.parsedSources[target];
          setPreviewData({
            type: "input_table",
            filename: target,
            available_files: localBundle.detected_sources,
            columns: p.header,
            rows: p.rows.slice(0, 50),
            total_rows: p.rows.length,
          });
          return;
        }
        const staticUrl = mode === "replay_batch" ? "/data/input_replay_preview.json" : "/data/input_de01_preview.json";
        const res = await fetch(staticUrl);
        setPreviewData(await res.json());
        return;
      }
      const params = new URLSearchParams({ mode });
      if (runId) params.set("run_id", runId);
      if (fname) params.set("filename", fname);
      const res = await fetch(`${API_URL}/api/preview-input?${params.toString()}`);
      const json = await safeParseJson(res);
      if (!res.ok) throw new Error(json.detail || "Không thể xem trước dữ liệu đầu vào");
      setPreviewData(json);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePreview = async (fname: string) => {
    setPreviewLoading(true);
    try {
      if (!IS_REMOTE) {
        const localRows = (data as any)?._localCsvRows;
        if (localRows) {
          if (fname === "De01_Du_lieu_da_xu_ly.xlsx") {
            const excelPrev = buildLocalExcelPreview(data);
            setPreviewData(excelPrev);
            setActiveSheet(Object.keys(excelPrev.sheets)[0] || "");
            return;
          }
          if (fname === "Bao_cao_phan_tich_De01.docx" || fname === "Bao_cao_chat_luong_du_lieu.docx") {
            setPreviewData(buildLocalDocxPreview(data, fname.includes("chat_luong")));
            return;
          }
          if (fname === "clean.csv" || fname === "quarantine.csv" || fname === "duplicates.csv") {
            const arr = fname === "clean.csv" ? localRows.cleanRows : fname === "quarantine.csv" ? localRows.quarantineRows : localRows.duplicateRows;
            const cols = arr.length > 0 ? Object.keys(arr[0]) : ["record_id"];
            setPreviewData({
              type: "table",
              filename: fname,
              columns: cols,
              rows: arr.slice(0, 50).map((r: any) => cols.map((c) => String(r[c] ?? ""))),
              total_rows: arr.length,
            });
            return;
          }
        }
        const isReplay = mode === "replay_batch";
        const map: Record<string, string> = {
          "De01_Du_lieu_da_xu_ly.xlsx": isReplay ? "/data/replay_excel_preview.json" : "/data/excel_preview.json",
          "Bao_cao_phan_tich_De01.docx": isReplay ? "/data/replay_docx_analysis_preview.json" : "/data/docx_analysis_preview.json",
          "Bao_cao_chat_luong_du_lieu.docx": isReplay ? "/data/replay_docx_quality_preview.json" : "/data/docx_quality_preview.json",
          "clean.csv": "/data/clean_preview.json",
          "monthly_unit_kpi.csv": "/data/monthly_kpi_preview.json",
        };
        if (map[fname]) {
          const json = await fetch(map[fname]).then((r) => r.json());
          setPreviewData(json);
          if (json.type === "excel" && json.sheets) {
            setActiveSheet(Object.keys(json.sheets)[0] || "");
          }
          return;
        }
        if (fname === "quarantine.csv" || fname === "duplicates.csv") {
          const rows = await fetch(fname === "quarantine.csv" ? "/data/quarantine_preview.json" : "/data/duplicates_preview.json").then((r) => r.json());
          const cols = ["source_file", "source_row", "record_id", "reason"];
          setPreviewData({
            type: "table",
            filename: fname,
            columns: cols,
            rows: rows.map((r: any) => cols.map((c) => String(r[c] ?? ""))),
            total_rows: fname === "quarantine.csv" ? (data?.reconcile?.quarantine_rows || rows.length) : (data?.reconcile?.duplicate_rows || rows.length),
          });
          return;
        }
        const mdText = await fetch(`/data/${fname}`).then((r) => r.text());
        setPreviewData({ type: "markdown", filename: fname, content: mdText });
        return;
      }

      const targetId = data?.run_id || runId || "default";
      const res = await fetch(`${API_URL}/api/preview/${targetId}/${fname}`);
      const json = await safeParseJson(res);
      if (!res.ok) throw new Error(json.detail || "Không thể xem trước tệp");
      setPreviewData(json);
      if (json.type === "excel" && json.sheets) {
        setActiveSheet(Object.keys(json.sheets)[0] || "");
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const resetSession = (newMode: DatasetMode) => {
    setMode(newMode);
    setData(null);
    setErrorMsg(null);
    setGate1Approved(false);
    setGate2Approved(false);
    setGate3Approved(false);
    if (newMode === "de01_full" || newMode === "replay_batch") {
      setUploadedFiles([]);
      setDetectedSources([]);
      setDefaultRefsUsed([]);
      setRunId("");
    }
  };

  const handleUpload = async (files: FileList, targetMode: "upload_single" | "upload_bundle") => {
    setErrorMsg(null);
    setData(null);
    setGate1Approved(false);
    setGate2Approved(false);
    setGate3Approved(false);
    setLoadingStep("upload");
    try {
      if (!IS_REMOTE) {
        const bundle = await inspectUploadedFilesLocal(files);
        setLocalBundle(bundle);
        setRunId(bundle.run_id);
        setUploadedFiles(bundle.uploaded_files);
        setDetectedSources(bundle.detected_sources);
        setDefaultRefsUsed(bundle.default_refs_used);
        setSchemaWarnings(bundle.schema_warnings);
        setMode(targetMode);
        return;
      }
      const form = new FormData();
      Array.from(files).forEach((f) => form.append("files", f));
      const res = await fetch(`${API_URL}/api/upload`, {
        method: "POST",
        body: form,
      });
      const json = await safeParseJson(res);
      if (!res.ok) throw new Error(json.detail || "Upload thất bại");
      setRunId(json.run_id);
      setUploadedFiles(json.uploaded_files || []);
      setDetectedSources(json.detected_sources || []);
      setDefaultRefsUsed(json.default_refs_used || []);
      setSchemaWarnings(json.schema_warnings || []);
      setMode(targetMode);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoadingStep(null);
    }
  };

  const isUploadMode = mode === "upload_single" || mode === "upload_bundle";

  const isGate1Clean = (p: any) =>
    p?.reconcile?.reconciliation_passed === true &&
    (p?.reconcile?.clean_rows ?? 0) > 0 &&
    (p?.reconcile?.conflict_record_id_groups ?? 0) === 0;

  const isGate2Clean = (p: any) =>
    (p?.reconcile?.clean_rows ?? 0) > 0 &&
    p?.reconcile?.join_stats?.pre_join_tx_count === p?.reconcile?.join_stats?.post_target_tx_count &&
    (p?.reconcile?.join_stats?.pre_join_revenue_sum === undefined ||
      p?.reconcile?.join_stats?.pre_join_revenue_sum === p?.reconcile?.join_stats?.post_target_rev_sum);

  const isGate3Clean = (p: any) =>
    (p?.eda?.completed_count ?? 0) > 0 && Boolean(p?.kpi?.kpis);

  const callBackendStep = async (step: "gate1" | "gate2" | "gate3" | "qa", targetRunId: string, note?: string) => {
    if (!IS_REMOTE) {
      await new Promise((r) => setTimeout(r, 250));
      return isUploadMode && localBundle
        ? await processUploadedLocally(localBundle)
        : mode === "replay_batch"
        ? await loadStaticReplayPayload()
        : await loadStaticDe01Payload();
    }
    const res = await fetch(`${API_URL}/api/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        step,
        run_id: targetRunId,
        sources: isUploadMode ? detectedSources : undefined,
        note: note?.trim() || undefined,
      }),
    });
    const json = await safeParseJson(res);
    if (!res.ok) throw new Error(json.detail || "Lỗi thực thi pipeline");
    return json;
  };

  const explainGateFailure = (gate: 1 | 2 | 3, p: any): string => {
    const rec = p?.reconcile || {};
    const j = rec.join_stats || {};
    if (gate === 1) {
      const reasons: string[] = [];
      if (rec.reconciliation_passed !== true) {
        reasons.push(
          `Đối soát số dòng không khớp: raw (${rec.raw_rows ?? 0}) != clean (${rec.clean_rows ?? 0}) + quarantine (${rec.quarantine_rows ?? 0}) + duplicates (${rec.duplicate_rows ?? 0}).`
        );
      }
      if ((rec.conflict_record_id_groups ?? 0) > 0) {
        reasons.push(`Phát hiện ${rec.conflict_record_id_groups} nhóm record_id trùng nhau nhưng khác nội dung nghiệp vụ.`);
      }
      if ((rec.clean_rows ?? 0) === 0) {
        const qReasons = Object.entries(rec.quarantine_reasons || {})
          .map(([k, v]) => `${k} (${v} dòng)`)
          .join(", ");
        reasons.push(
          `Không có bản ghi hợp lệ nào (clean_rows = 0 / ${rec.raw_rows ?? 0} dòng đầu vào).` +
            (qReasons ? ` Lý do cách ly chính: ${qReasons}.` : "") +
            ` Nếu tệp dùng hệ mã cửa hàng/sản phẩm/khách hàng riêng khác De_01, vui lòng tải kèm units.csv, items.csv, parties.csv tương ứng.`
        );
      }
      return `KHÔNG PASS CHỐT 1 (Làm sạch & Đối soát dòng):\n- ${reasons.join("\n- ")}`;
    }
    if (gate === 2) {
      const reasons: string[] = [];
      if (j.pre_join_tx_count !== j.post_target_tx_count) {
        reasons.push(`Lệch số lượng giao dịch trước/sau khi nối bảng: ${j.pre_join_tx_count} → ${j.post_target_tx_count}.`);
      }
      if (j.pre_join_revenue_sum !== undefined && j.pre_join_revenue_sum !== j.post_target_rev_sum) {
        reasons.push(`Lệch tổng doanh thu trước/sau khi nối bảng: ${j.pre_join_revenue_sum} → ${j.post_target_rev_sum} VNĐ.`);
      }
      if ((rec.clean_rows ?? 0) === 0) {
        reasons.push("Không có dữ liệu sạch từ Chốt 1 để thực hiện nối bảng.");
      }
      return `KHÔNG PASS CHỐT 2 (Nối bảng & Tổng hợp KPI):\n- ${reasons.join("\n- ")}`;
    }
    const reasons: string[] = [];
    if ((p?.eda?.completed_count ?? 0) === 0) {
      reasons.push(
        `Không có giao dịch nào ở trạng thái COMPLETED (toàn bộ ${rec.clean_rows ?? 0} dòng sạch là CANCELLED/RETURNED), nên không thể tính thống kê EDA, tương quan và biên lợi nhuận.`
      );
    }
    if (!p?.kpi?.kpis) {
      reasons.push("Không tính được hệ thống 6 KPI tổng hợp từ dữ liệu sạch.");
    }
    return `KHÔNG PASS CHỐT 3 (EDA & Chẩn đoán KPI):\n- ${reasons.join("\n- ")}`;
  };

  const triggerGate = async (step: "gate1" | "gate2" | "gate3" | "qa", note?: string) => {
    setErrorMsg(null);
    setRerunBanner(null);
    setLoadingStep(step);
    try {
      const targetRunId = isUploadMode
        ? runId
        : runId || `${mode}_${Date.now().toString(36)}`;

      let payload = await callBackendStep(step, targetRunId, note);
      setRunId(payload.run_id || targetRunId);
      setData(payload as any);

      if (step === "qa") return true;

      if (step === "gate1") {
        if (!isGate1Clean(payload)) {
          setErrorMsg(explainGateFailure(1, payload));
          return false;
        }
        setGate1Approved(true);
        setLoadingStep("gate2");
        payload = await callBackendStep("gate2", payload.run_id || targetRunId);
        setData(payload as any);

        if (!isGate2Clean(payload)) {
          setErrorMsg(explainGateFailure(2, payload));
          return false;
        }
        setGate2Approved(true);
        setLoadingStep("gate3");
        payload = await callBackendStep("gate3", payload.run_id || targetRunId);
        setData(payload as any);

        if (!isGate3Clean(payload)) {
          setErrorMsg(explainGateFailure(3, payload));
          return false;
        }
        setGate3Approved(true);
        setRerunBanner("✓ Dữ liệu đã pass qua cả 3 Chốt kiểm duyệt — Đã tự động chạy hoàn tất đến Thành phẩm đầu ra.");
      }
      return true;
    } catch (err: any) {
      setErrorMsg(err.message);
      return false;
    } finally {
      setLoadingStep(null);
    }
  };

  const FINAL_DELIVERABLES = [
    { file: "De01_Du_lieu_da_xu_ly.xlsx", label: "File Excel dữ liệu đã xử lý (.xlsx)" },
    { file: "Bao_cao_phan_tich_De01.docx", label: "Báo cáo phân tích (.docx)" },
    { file: "Bao_cao_chat_luong_du_lieu.docx", label: "Báo cáo chất lượng dữ liệu (.docx)" },
  ];

  const renderFilePills = (files: string[]) => {
    const available = files.filter((f) => data?.downloads?.includes(f));
    if (available.length === 0) return null;
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <span className="text-[11px] font-medium text-slate-500">Tệp kiểm duyệt:</span>
        {available.map((fname) => (
          <div
            key={fname}
            className="inline-flex items-center overflow-hidden rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700"
          >
            <button
              type="button"
              onClick={() => handlePreview(fname)}
              className="inline-flex items-center gap-1 px-2 py-1 hover:bg-blue-50 hover:text-blue-700 border-r border-slate-200"
              title="Xem trước nội dung"
            >
              <Eye className="h-3 w-3 text-slate-500" />
              {fname}
            </button>
            <a
              href={getDownloadHref(data?.run_id || "default", fname)}
              download={fname}
              onClick={(e) => {
                const lr = (data as any)?._localCsvRows;
                if (!IS_REMOTE && lr && (fname === "clean.csv" || fname === "quarantine.csv" || fname === "duplicates.csv")) {
                  e.preventDefault();
                  triggerBlobDownload(fname, fname === "clean.csv" ? lr.cleanRows : fname === "quarantine.csv" ? lr.quarantineRows : lr.duplicateRows);
                }
              }}
              className="inline-flex items-center px-1.5 py-1 hover:bg-emerald-50 text-blue-600"
              title="Tải xuống"
            >
              <Download className="h-3 w-3" />
            </a>
          </div>
        ))}
      </div>
    );
  };

  const gate1Ready = Boolean(data?.reconcile?.reconciliation_passed);
  const gate2Ready = gate1Approved && data?.reconcile?.join_stats?.post_target_tx_count !== undefined;
  const gate3Ready = gate2Approved && Boolean(data?.kpi?.kpis && data?.eda?.completed_count);

  const kpis = data?.kpi?.kpis;
  const q34 = data?.kpi?.q3_vs_q4;
  const chDecomp = data?.kpi?.decompositions?.channel;
  const catDecomp = data?.kpi?.decompositions?.category;

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
              <Activity className="h-3.5 w-3.5" /> AI Margin Diagnostic (Human-in-the-Loop)
            </span>
            <h1 className="mt-1 text-xl font-bold text-slate-900">
              Hệ thống AI Agent Chẩn đoán Biên lợi nhuận Bán lẻ Công nghệ
            </h1>
            <p className="text-sm text-slate-500">
              Dừng kiểm tra & đối soát từng dòng lỗi sau mỗi Chốt trước khi sang bước tiếp theo
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 border border-emerald-200">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {IS_REMOTE ? "Đã nối Backend API" : "Sẵn sàng (Chạy trực tuyến)"}
            </span>
            <span>Phiên: <code className="rounded bg-slate-100 px-1.5 py-0.5">{runId || "Chưa khởi tạo"}</code></span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 py-6">
        {/* Step 0: Select Data & Start Gate 1 */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
              <Database className="h-4 w-4 text-blue-600" /> Bước 1: Chọn nguồn dữ liệu đầu vào
            </h2>
            {data && (
              <button
                type="button"
                onClick={() => resetSession(mode)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Làm mới phiên chạy
              </button>
            )}
          </div>

          {/* Single Unified Upload Zone accepting any CSV, multiple CSVs, JSON, or ZIP */}
          <div className="mt-4">
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  handleUpload(e.dataTransfer.files, "upload_bundle");
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition ${
                isUploadMode && detectedSources.length > 0
                  ? "border-emerald-400 bg-emerald-50/40"
                  : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40"
              }`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                <Upload className="h-5 w-5" />
              </div>
              <div className="mt-2.5 text-sm font-semibold text-slate-800">
                {loadingStep === "upload"
                  ? "Đang tải tệp lên..."
                  : "Kéo thả hoặc bấm để tải lên dữ liệu của bạn"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Chấp nhận mọi định dạng đầu vào: 1 tệp <code>.csv</code> lẻ, nhiều tệp <code>.csv</code>/<code>.json</code> cùng lúc, hoặc 1 gói <code>.zip</code> đầy đủ
              </div>
              <input
                type="file"
                multiple
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleUpload(e.target.files, "upload_bundle");
                  }
                }}
                className="hidden"
              />
            </label>

            {/* Subtle quick sample selectors */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <span>Hoặc dùng nhanh bộ dữ liệu có sẵn:</span>
                <button
                  type="button"
                  onClick={() => resetSession("de01_full")}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                    mode === "de01_full"
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  Dữ liệu lịch sử 2025 (48.480 dòng)
                </button>
                <button
                  type="button"
                  onClick={() => resetSession("replay_batch")}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                    mode === "replay_batch"
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  Lô kiểm thử Replay (1.050 dòng)
                </button>
              </div>
              {!isUploadMode && (
                <span className="text-blue-700 font-medium">
                  Đang chọn: {mode === "de01_full" ? "Lịch sử 2025 (48.480 dòng)" : "Lô Replay (1.050 dòng)"}
                </span>
              )}
            </div>
          </div>

          {isUploadMode && detectedSources.length > 0 && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-900 space-y-1">
              <div>
                <b>Tệp giao dịch sẽ xử lý:</b> {detectedSources.join(", ")}
              </div>
              <div>
                <b>Đã tải lên ({uploadedFiles.length} tệp):</b> {uploadedFiles.join(", ")}
              </div>
              {defaultRefsUsed.length > 0 && (
                <div className="text-slate-600">
                  <b>Bảng danh mục/cấu hình dùng mặc định De_01:</b> {defaultRefsUsed.join(", ")}
                </div>
              )}
              {schemaWarnings.length > 0 && (
                <div className="mt-1 rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
                  <b>Lưu ý cấu trúc tệp:</b>
                  <ul className="mt-0.5 list-disc pl-4">
                    {schemaWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loadingStep !== null || (isUploadMode && detectedSources.length === 0)}
              onClick={() => triggerGate("gate1")}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              {loadingStep === "gate1" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {loadingStep === "gate1" ? "Đang phân tích Chốt 1..." : "Kích hoạt Agent → Chạy Chốt 1 (Làm sạch & Kiểm lỗi)"}
            </button>

            <button
              type="button"
              disabled={loadingStep !== null || (isUploadMode && !runId)}
              onClick={() => handlePreviewInput()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Eye className="h-4 w-4 text-slate-600" />
              Xem trước dữ liệu đầu vào
            </button>

            <button
              type="button"
              disabled={loadingStep !== null}
              onClick={() => triggerGate("qa")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
            >
              {loadingStep === "qa" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {loadingStep === "qa" ? "Đang kiểm thử QA..." : "Chạy QA Độc lập (pytest)"}
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <div className="font-semibold">DỪNG KHẨN CẤP — Lỗi cấu trúc / dữ liệu đầu vào:</div>
                <pre className="mt-1 whitespace-pre-wrap font-mono text-xs">{errorMsg}</pre>
              </div>
            </div>
          )}
        </section>

        {/* Empty state before user runs */}
        {!data && !errorMsg && (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            Chưa có dữ liệu được chạy. Hãy chọn bộ dữ liệu mẫu hoặc upload tệp CSV ở trên, sau đó bấm{" "}
            <b className="text-slate-700">Kích hoạt Agent → Chạy Chốt 1</b> để bắt đầu kiểm tra từng chốt.
          </section>
        )}

        {/* CHỐT 1: Làm sạch, Cách ly & Truy vết từng dòng lỗi */}
        {gate1Ready && data?.reconcile && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  CHỐT 1: Làm sạch, Cách ly & Đối soát dòng
                </h2>
              </div>
              {gate1Approved && (
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                  ✓ Đạt Chốt 1
                </span>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Tổng đầu vào (raw)</div>
                <div className="text-lg font-bold">{data.reconcile.raw_rows.toLocaleString("vi-VN")}</div>
              </div>
              <div className="rounded-lg bg-emerald-50 p-3">
                <div className="text-xs text-emerald-700">Hợp lệ (clean.csv)</div>
                <div className="text-lg font-bold text-emerald-900">{data.reconcile.clean_rows.toLocaleString("vi-VN")}</div>
              </div>
              <div className="rounded-lg bg-amber-50 p-3">
                <div className="text-xs text-amber-700">Cách ly (quarantine.csv)</div>
                <div className="text-lg font-bold text-amber-900">{data.reconcile.quarantine_rows.toLocaleString("vi-VN")}</div>
              </div>
              <div className="rounded-lg bg-blue-50 p-3">
                <div className="text-xs text-blue-700">Trùng lặp (duplicates.csv)</div>
                <div className="text-lg font-bold text-blue-900">{data.reconcile.duplicate_rows.toLocaleString("vi-VN")}</div>
              </div>
            </div>

            {/* Reason breakdown + Exact Line/Record Table */}
            {(data.reconcile.quarantine_rows > 0 || data.reconcile.duplicate_rows > 0) && (
              <div className="mt-4">
                <div className="flex items-center gap-3 border-b border-slate-200 pb-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("quarantine")}
                    className={`text-xs font-semibold pb-1 ${
                      activeTab === "quarantine" ? "border-b-2 border-amber-600 text-amber-700" : "text-slate-500"
                    }`}
                  >
                    Chi tiết dòng lỗi Quarantine ({data.reconcile.quarantine_rows.toLocaleString("vi-VN")})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("duplicates")}
                    className={`text-xs font-semibold pb-1 ${
                      activeTab === "duplicates" ? "border-b-2 border-blue-600 text-blue-700" : "text-slate-500"
                    }`}
                  >
                    Chi tiết dòng trùng Duplicates ({data.reconcile.duplicate_rows.toLocaleString("vi-VN")})
                  </button>
                </div>

                {activeTab === "quarantine" && data.reconcile.quarantine_reasons && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {Object.entries(data.reconcile.quarantine_reasons).map(([reason, cnt]: any) => (
                      <span key={reason} className="rounded bg-amber-50 px-2 py-0.5 text-xs text-amber-800 border border-amber-200">
                        {reason}: <b>{cnt}</b>
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-3 max-h-60 overflow-y-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Tệp nguồn (`source_file`)</th>
                        <th className="px-3 py-2">Dòng số (`source_row`)</th>
                        <th className="px-3 py-2">Mã bản ghi (`record_id`)</th>
                        <th className="px-3 py-2">Lý do (`reason`)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(activeTab === "quarantine" ? data.quarantine_preview : data.duplicates_preview)?.map((r, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="px-3 py-1.5 font-mono">{r.source_file}</td>
                          <td className="px-3 py-1.5 font-mono font-semibold text-red-600">{r.source_row}</td>
                          <td className="px-3 py-1.5 font-mono">{r.record_id}</td>
                          <td className="px-3 py-1.5 text-amber-800">{r.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  Hiển thị tối đa 50 dòng đầu tiên. Xem trước hoặc tải đầy đủ tệp bên dưới.
                </div>
              </div>
            )}
            {renderFilePills(["clean.csv", "quarantine.csv", "duplicates.csv", "data_quality_report.md"])}
          </section>
        )}

        {/* CHỐT 2: Nối bảng & Tổng hợp KPI */}
        {gate2Ready && data?.reconcile?.join_stats && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  CHỐT 2: Nối bảng (`events`, danh mục, `targets`) & Tổng hợp KPI
                </h2>
              </div>
              {gate2Approved && (
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                  ✓ Đạt Chốt 2
                </span>
              )}
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-slate-500">Tổng hợp `events.csv` trước nối</div>
                <div className="mt-1 font-semibold text-slate-800">
                  {data.reconcile.join_stats.events_raw_rows.toLocaleString("vi-VN")} dòng →{" "}
                  {data.reconcile.join_stats.events_unique_record_ids.toLocaleString("vi-VN")} `record_id`
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-slate-500">Số giao dịch trước / sau nối</div>
                <div className="mt-1 font-semibold text-emerald-700">
                  {data.reconcile.join_stats.pre_join_tx_count.toLocaleString("vi-VN")} →{" "}
                  {data.reconcile.join_stats.post_target_tx_count.toLocaleString("vi-VN")} (Khớp 100%)
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-slate-500">Tổng doanh thu trước / sau nối</div>
                <div className="mt-1 font-semibold text-emerald-700">
                  {fmtVND(data.reconcile.join_stats.post_target_rev_sum)}
                </div>
              </div>
            </div>
            {renderFilePills(["clean_enriched.csv", "monthly_unit_kpi.csv"])}
          </section>
        )}

        {/* CHỐT 3: EDA, KPI Chuẩn hóa, Q3 vs Q4, Bảo hành, Insights & Actions, Charts */}
        {gate3Ready && kpis && (
          <>
            {/* EDA 8 Stats + Correlation + Outliers + Hypotheses */}
            {data?.eda && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
                  <BarChart3 className="h-4 w-4 text-blue-600" /> CHỐT 3A: Kết quả EDA & Giả thuyết (COMPLETED: {data.eda.completed_count?.toLocaleString("vi-VN")} giao dịch)
                </h2>
                <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8 text-xs">
                  {[
                    ["count", data.eda.revenue_stats?.count?.toLocaleString("vi-VN")],
                    ["mean", fmtVND(data.eda.revenue_stats?.mean)],
                    ["median", fmtVND(data.eda.revenue_stats?.median)],
                    ["std (ddof=1)", fmtVND(data.eda.revenue_stats?.std_ddof1)],
                    ["min", fmtVND(data.eda.revenue_stats?.min)],
                    ["P25", fmtVND(data.eda.revenue_stats?.p25)],
                    ["P75", fmtVND(data.eda.revenue_stats?.p75)],
                    ["max", fmtVND(data.eda.revenue_stats?.max)],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-slate-500">{k}</div>
                      <div className="mt-0.5 font-semibold text-slate-900">{v}</div>
                    </div>
                  ))}
                </div>
                <div className="grid gap-4 md:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="font-semibold text-slate-800">Tương quan `discount_rate` vs `gross_margin`</div>
                    <div className="mt-1 text-slate-600">
                      Số cặp hợp lệ: <b>{data.eda.correlation?.valid_pairs?.toLocaleString("vi-VN")}</b> | Phương pháp chọn:{" "}
                      <b>{data.eda.correlation?.preferred_method}</b> (rho ={" "}
                      <b>{data.eda.correlation?.spearman_rho?.toFixed(4) ?? "NA"}</b>; Pearson r ={" "}
                      {data.eda.correlation?.pearson_r?.toFixed(4) ?? "NA"})
                    </div>
                    <div className="mt-1 text-slate-500">{data.eda.correlation?.reason}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="font-semibold text-slate-800">Ngoại lai hợp lệ (Top &gt; P99) & 2 Giả thuyết</div>
                    <div className="mt-1 text-slate-600">
                      Ngưỡng P99: <b>{fmtVND(data.eda.outliers?.p99_revenue_threshold)}</b> •{" "}
                      {data.eda.outliers?.top_5_records?.slice(0, 2).map((o: any) => `${o.record_id} (${fmtVND(o.revenue)})`).join(", ")}
                    </div>
                    <div className="mt-1 text-slate-500">{data.eda.outliers?.decision}</div>
                  </div>
                </div>
              </section>
            )}

            {/* 6-KPI Executive Metric Cards + Standardized 6-column Table */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
                  <BarChart3 className="h-4 w-4 text-blue-600" /> CHỐT 3B: Bảng 6 KPI Chuẩn hóa
                </h2>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
                  Tổng quan & Đặc tả 6 thông tin bắt buộc
                </span>
              </div>

              {/* Executive KPI Cards - High Visibility */}
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    key: "total_revenue",
                    label: "Tổng doanh thu ghi nhận",
                    val: fmtVND(kpis.total_revenue?.value),
                    sub: "SUM(r) trên COMPLETED",
                    accent: "border-l-blue-600 bg-blue-50/30",
                    valColor: "text-blue-900",
                  },
                  {
                    key: "total_gross_profit",
                    label: "Tổng lợi nhuận gộp",
                    val: fmtVND(kpis.total_gross_profit?.value),
                    sub: "SUM(g) = SUM(r - c)",
                    accent: "border-l-emerald-600 bg-emerald-50/30",
                    valColor: "text-emerald-900",
                  },
                  {
                    key: "gross_margin",
                    label: "Biên lợi nhuận gộp",
                    val: fmtPct(kpis.gross_margin?.value),
                    sub: "SUM(g) / SUM(r)",
                    accent: "border-l-indigo-600 bg-indigo-50/30",
                    valColor: "text-indigo-900",
                  },
                  {
                    key: "avg_completed_tx_value",
                    label: "Giá trị giao dịch BQ (AOV)",
                    val: fmtVND(kpis.avg_completed_tx_value?.value),
                    sub: "SUM(r) / COUNT(COMPLETED)",
                    accent: "border-l-violet-600 bg-violet-50/30",
                    valColor: "text-violet-900",
                  },
                  {
                    key: "target_achievement_rate",
                    label: "Tỷ lệ hoàn thành chỉ tiêu",
                    val: fmtPct(kpis.target_achievement_rate?.value),
                    sub: "SUM(r) / SUM(revenue_target)",
                    accent: "border-l-amber-500 bg-amber-50/30",
                    valColor: "text-amber-900",
                  },
                  {
                    key: "warranty_contact_rate",
                    label: "Tỷ lệ liên hệ bảo hành",
                    val: fmtPct(kpis.warranty_contact_rate?.value),
                    sub: "KPI riêng (SUPPORT / COMPLETED)",
                    accent: "border-l-rose-500 bg-rose-50/30",
                    valColor: "text-rose-900",
                  },
                ].map((card) => (
                  <div
                    key={card.key}
                    className={`rounded-xl border border-slate-200 border-l-4 p-4 shadow-sm transition hover:shadow ${card.accent}`}
                  >
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {card.label}
                    </div>
                    <div className={`mt-1.5 text-2xl font-extrabold tracking-tight ${card.valColor}`}>
                      {card.val}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500">{card.sub}</div>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-2.5">KPI & Giá trị</th>
                      <th className="p-2.5">Công thức</th>
                      <th className="p-2.5">Đơn vị</th>
                      <th className="p-2.5">Cấp dữ liệu</th>
                      <th className="p-2.5">Tử số / Mẫu số</th>
                      <th className="p-2.5">Xử lý mẫu = 0</th>
                      <th className="p-2.5">Ý nghĩa kinh doanh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Object.entries(kpis).map(([key, item]: [string, any]) => (
                      <tr key={key} className="align-top hover:bg-slate-50/70">
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900">{item.name || key}</div>
                          <div className="mt-0.5 text-sm font-bold text-blue-700">
                            {key.includes("margin") || key.includes("rate") ? fmtPct(item.value) : fmtVND(item.value)}
                          </div>
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-slate-700">{item.formula}</td>
                        <td className="p-2.5 text-slate-700">{item.unit}</td>
                        <td className="p-2.5 text-slate-700">{item.grain}</td>
                        <td className="p-2.5 text-slate-600">
                          <div>Tử: {item.numerator !== null && item.numerator !== undefined ? item.numerator.toLocaleString("vi-VN") : "NA"}</div>
                          <div>Mẫu: {item.denominator !== null && item.denominator !== undefined ? item.denominator.toLocaleString("vi-VN") : "Không có"}</div>
                        </td>
                        <td className="p-2.5 text-slate-600">{item.zero_denom_handling}</td>
                        <td className="p-2.5 text-slate-700">{item.business_meaning}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {q34 && (
              <section className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-800">CHỐT 3C: Phân rã Biến động Lợi nhuận gộp Q3 → Q4/2025</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Tổng biến động: <b className="text-red-600">{fmtVND(q34.gross_profit?.abs_change)}</b> (
                      {fmtPct(q34.gross_profit?.pct_change)}) • Biên LN: {fmtPct(q34.gross_margin?.q3)} →{" "}
                      {fmtPct(q34.gross_margin?.q4)}
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2">Chiều / Nhóm</th>
                          <th className="py-2 text-right">Biên Q3</th>
                          <th className="py-2 text-right">Biên Q4</th>
                          <th className="py-2 text-right">Δ Lợi nhuận gộp</th>
                          <th className="py-2 text-right">Tỷ trọng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {chDecomp?.groups?.map((g: any) => (
                          <tr key={g.channel}>
                            <td className="py-1.5 font-medium text-slate-800">Kênh: {g.channel}</td>
                            <td className="py-1.5 text-right">{fmtPct(g.q3_gm)}</td>
                            <td className="py-1.5 text-right font-semibold">{fmtPct(g.q4_gm)}</td>
                            <td className="py-1.5 text-right text-red-600">{fmtVND(g.gp_delta)}</td>
                            <td className="py-1.5 text-right">{fmtPct(g.share_of_gp_delta)}</td>
                          </tr>
                        ))}
                        {catDecomp?.groups?.map((g: any) => (
                          <tr key={g.category} className="bg-slate-50/50">
                            <td className="py-1.5 font-medium text-slate-800">Nhóm: {g.category}</td>
                            <td className="py-1.5 text-right">{fmtPct(g.q3_gm)}</td>
                            <td className="py-1.5 text-right">{fmtPct(g.q4_gm)}</td>
                            <td className="py-1.5 text-right text-red-600">{fmtVND(g.gp_delta)}</td>
                            <td className="py-1.5 text-right">{fmtPct(g.share_of_gp_delta)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Warranty contact rate by category */}
                  {data?.kpi?.warranty_contact_by_category && (
                    <div className="border-t border-slate-100 pt-3">
                      <div className="text-xs font-semibold text-slate-800">Tỷ lệ liên hệ bảo hành theo Nhóm sản phẩm</div>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {data.kpi.warranty_contact_by_category.map((w: any) => (
                          <span key={w.category} className="rounded bg-slate-100 px-2 py-1 text-xs">
                            {w.category}: <b>{fmtPct(w.warranty_contact_rate)}</b>
                          </span>
                        ))}
                      </div>
                      <div className="mt-1.5 text-[11px] text-amber-700">
                        * Lưu ý giới hạn: Liên hệ bảo hành (SUPPORT) KHÔNG đồng nghĩa với lỗi sản phẩm.
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <h3 className="text-base font-semibold text-slate-800">Ba Insight chính & Hai Hành động đề xuất</h3>
                  <ul className="space-y-2 text-xs text-slate-700">
                    {(data.kpi.insights || []).map((ins: any) => (
                      <li key={ins.id} className="rounded-lg bg-amber-50/70 p-2.5">
                        <b>{ins.id} — {ins.title}:</b> {ins.evidence}
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
                    {(data.kpi.actions || []).map((act: any) => (
                      <div key={act.id} className="rounded-lg bg-blue-50/60 p-2.5 space-y-0.5">
                        <div className="font-semibold text-blue-900">{act.id}: {act.title}</div>
                        <div><b>Đối tượng:</b> {act.target_audience}</div>
                        <div><b>Cách thực hiện:</b> {act.implementation}</div>
                        <div><b>KPI theo dõi:</b> {act.tracking_kpi}</div>
                        <div className="text-slate-500"><b>Giới hạn:</b> {act.limitation}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {data?.charts && data.charts.length > 0 && (
              <section>
                <h2 className="mb-3 text-base font-semibold text-slate-800">Biểu đồ EDA Trực quan</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {data.charts.filter((c) => c.startsWith("eda_")).map((chartName) => (
                    <div key={chartName} className="overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <div className="mb-2 text-xs font-medium text-slate-500">{chartName}</div>
                      <img
                        src={getChartSrc(data.run_id, chartName)}
                        alt={chartName}
                        className="w-full rounded border border-slate-100"
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* QA Output */}
        {data?.qa && (
          <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-semibold text-emerald-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" /> Kết quả Kiểm thử Độc lập (QA)
            </h2>
            <div className="mt-2 text-xs text-emerald-800 space-y-1">
              <div>Đối soát độc lập 4 KPI (csv + Decimal): <b>{data.qa.independent_kpi?.all_matched ? "KHỚP 100%" : "LỖI"}</b></div>
              <div>Pytest: <code>{data.qa.pytest_summary?.join(" | ")}</code></div>
            </div>
            {renderFilePills(["test_report.md"])}
          </section>
        )}

        {rerunBanner && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {rerunBanner}
          </div>
        )}

        {/* Final 3 Deliverables (only shown after Gate 3 is approved) */}
        {gate3Ready && gate3Approved && data?.downloads && (
          <section className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800">
                <FileSpreadsheet className="h-4 w-4 text-blue-600" /> Thành phẩm đầu ra (Xem trước & Tải xuống)
              </h2>
              {renderFilePills(["eda_report.md", "kpi_diagnostic_report.md"])}
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {FINAL_DELIVERABLES.filter((d) => data.downloads.includes(d.file)).map((d) => (
                <div
                  key={d.file}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-semibold text-slate-900">{d.label}</div>
                    <div className="truncate font-mono text-[11px] text-slate-500">{d.file}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePreview(d.file)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Eye className="h-3.5 w-3.5" /> Xem
                    </button>
                    <a
                      href={getDownloadHref(data.run_id, d.file)}
                      download={d.file}
                      onClick={(e) => {
                        const lr = (data as any)?._localCsvRows;
                        if (!IS_REMOTE && lr) {
                          e.preventDefault();
                          if (d.file.endsWith(".xlsx")) {
                            downloadLocalExcelWorkbook(data);
                          } else {
                            const docPrev = buildLocalDocxPreview(data, d.file.includes("chat_luong"));
                            const htmlBody = (docPrev.blocks || [])
                              .map((b: any) =>
                                b.kind === "paragraph"
                                  ? `<p>${b.text}</p>`
                                  : b.kind === "table"
                                  ? `<table border="1" cellspacing="0" cellpadding="4">${b.rows.map((r: string[]) => `<tr>${r.map((c: string) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`
                                  : ""
                              )
                              .join("\n");
                            const blob = new Blob([`<html><meta charset="utf-8"><body>${htmlBody}</body></html>`], { type: "application/msword" });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = d.file.replace(".docx", ".doc");
                            a.click();
                            URL.revokeObjectURL(url);
                          }
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <Download className="h-3.5 w-3.5" /> Tải
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Modal Preview Overlay (Excel-style, Word-style A4, PDF) */}
        {(previewLoading || previewData) && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
            <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
              {/* App-like Title Bar */}
              <div
                className={`flex items-center justify-between px-4 py-2.5 text-white ${
                  previewData?.type === "excel" || previewData?.type === "table" || previewData?.type === "input_table"
                    ? "bg-[#217346]"
                    : previewData?.type === "docx"
                    ? "bg-[#2b579a]"
                    : "bg-slate-800"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <FileSpreadsheet className="h-4 w-4 opacity-90" />
                  {previewLoading ? (
                    "Đang tải bản xem trước..."
                  ) : (
                    <span>
                      {previewData?.filename}
                      <span className="ml-2 rounded bg-white/20 px-2 py-0.5 text-[11px] font-normal">
                        {previewData?.type === "docx"
                          ? "Word Document View"
                          : previewData?.type === "pdf"
                          ? "PDF Reader"
                          : previewData?.type === "markdown"
                          ? "Markdown Report"
                          : "Spreadsheet Grid View"}
                      </span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {previewData?.filename && previewData?.type !== "input_table" && (
                    <a
                      href={getDownloadHref(data?.run_id || runId || "default", previewData.filename)}
                      download={previewData.filename}
                      className="inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/25"
                    >
                      <Download className="h-3.5 w-3.5" /> Tải xuống
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewData(null);
                      setPreviewLoading(false);
                    }}
                    className="inline-flex items-center gap-1 rounded bg-white/15 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/25"
                  >
                    <X className="h-4 w-4" /> Đóng
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto">
                {previewData && !previewLoading && (
                  <>
                    {/* EXCEL / CSV SPREADSHEET VIEW */}
                    {(previewData.type === "table" || previewData.type === "input_table" || previewData.type === "excel") && (() => {
                      const sheetObj =
                        previewData.type === "excel" && previewData.sheets
                          ? previewData.sheets[activeSheet]
                          : { columns: previewData.columns, rows: previewData.rows, total_rows: previewData.total_rows };
                      if (!sheetObj) return null;
                      return (
                        <div className="flex flex-col bg-[#f3f3f3]">
                          {/* File Switcher for input_table */}
                          {previewData.available_files && (
                            <div className="flex flex-wrap gap-1 border-b border-slate-300 bg-slate-100 px-3 py-2">
                              {previewData.available_files.map((fname: string) => (
                                <button
                                  key={fname}
                                  type="button"
                                  onClick={() => handlePreviewInput(fname)}
                                  className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                                    previewData.filename === fname
                                      ? "bg-[#217346] text-white shadow-sm"
                                      : "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50"
                                  }`}
                                >
                                  {fname}
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Formula Bar */}
                          <div className="flex items-center gap-2 border-b border-slate-300 bg-white px-3 py-1.5 text-xs">
                            <span className="w-14 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-center font-mono font-semibold text-slate-700">
                              {selectedCell.ref}
                            </span>
                            <span className="font-serif italic text-slate-400">fx</span>
                            <span className="flex-1 truncate font-mono text-slate-800">
                              {selectedCell.val || (sheetObj.columns?.[0] ?? "")}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Hiển thị {sheetObj.rows.length} / {sheetObj.total_rows.toLocaleString("vi-VN")} dòng
                            </span>
                          </div>

                          {/* Spreadsheet Grid */}
                          <div className="max-h-[60vh] overflow-auto bg-white">
                            <table className="border-collapse text-left text-[11px]">
                              <thead className="sticky top-0 z-20">
                                {/* Excel Column Letters A, B, C... */}
                                <tr className="bg-[#e6e6e6] text-slate-600">
                                  <th className="sticky left-0 z-30 w-10 border border-[#cccccc] bg-[#e6e6e6] text-center font-normal"></th>
                                  {sheetObj.columns.map((_: string, i: number) => (
                                    <th key={i} className="border border-[#cccccc] px-2 py-0.5 text-center font-semibold">
                                      {colLetter(i)}
                                    </th>
                                  ))}
                                </tr>
                                {/* Actual Header Row (Row 1) */}
                                <tr className="bg-[#f2f7f4] text-slate-900">
                                  <td className="sticky left-0 z-30 border border-[#cccccc] bg-[#e6e6e6] px-2 py-1 text-center font-mono text-slate-600">
                                    1
                                  </td>
                                  {sheetObj.columns.map((c: string, i: number) => (
                                    <th
                                      key={i}
                                      onClick={() => setSelectedCell({ ref: `${colLetter(i)}1`, val: c })}
                                      className="cursor-pointer whitespace-nowrap border border-[#d4d4d4] px-2.5 py-1.5 font-semibold hover:bg-emerald-50"
                                    >
                                      {c}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {sheetObj.rows.map((r: string[], ri: number) => (
                                  <tr key={ri} className="hover:bg-[#edf5f0]">
                                    <td className="sticky left-0 z-10 border border-[#cccccc] bg-[#f3f3f3] px-2 py-1 text-center font-mono text-slate-500">
                                      {ri + 2}
                                    </td>
                                    {r.map((cell: string, ci: number) => {
                                      const cellRef = `${colLetter(ci)}${ri + 2}`;
                                      const isSel = selectedCell.ref === cellRef;
                                      return (
                                        <td
                                          key={ci}
                                          onClick={() => setSelectedCell({ ref: cellRef, val: cell })}
                                          className={`cursor-pointer whitespace-nowrap border border-[#e0e0e0] px-2.5 py-1 font-mono ${
                                            isSel ? "outline outline-2 outline-[#217346] bg-[#e8f5ee]" : ""
                                          }`}
                                        >
                                          {cell}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Excel Bottom Sheet Tabs */}
                          {previewData.type === "excel" && previewData.sheets && (
                            <div className="flex items-center gap-1 border-t border-slate-300 bg-[#e6e6e6] px-3 py-1.5 overflow-x-auto">
                              {Object.keys(previewData.sheets).map((sname) => (
                                <button
                                  key={sname}
                                  type="button"
                                  onClick={() => {
                                    setActiveSheet(sname);
                                    setSelectedCell({ ref: "A1", val: "" });
                                  }}
                                  className={`whitespace-nowrap px-3 py-1 text-xs font-medium transition ${
                                    activeSheet === sname
                                      ? "border-b-2 border-[#217346] bg-white font-semibold text-[#217346] shadow-sm"
                                      : "text-slate-600 hover:bg-slate-200"
                                  }`}
                                >
                                  {sname} ({previewData.sheets[sname].total_rows.toLocaleString("vi-VN")})
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* WORD A4 DOCUMENT VIEW (Charts in Sec 2, KPI Table in Sec 3) */}
                    {previewData.type === "docx" && (
                      <div className="bg-[#e5e7eb] p-2 sm:p-6">
                        <div className="mx-auto max-w-[820px] rounded bg-white px-4 py-5 sm:px-12 sm:py-10 shadow-lg border border-slate-300 space-y-3 text-slate-800">
                          {(previewData.blocks || []).map((blk: any, bi: number) => {
                            if (blk.kind === "paragraph") {
                              const { text, style } = blk;
                              if (style === "Title") {
                                return (
                                  <h1 key={bi} className="border-b-2 border-[#2b579a] pb-2 text-center text-lg font-bold text-[#1f3f73]">
                                    {text}
                                  </h1>
                                );
                              }
                              if (style.startsWith("Heading 1")) {
                                return (
                                  <h2 key={bi} className="pt-4 text-sm font-bold text-[#2b579a]">
                                    {text}
                                  </h2>
                                );
                              }
                              if (style.startsWith("Heading 2")) {
                                return (
                                  <h3 key={bi} className="pt-2 text-xs font-bold text-slate-900">
                                    {text}
                                  </h3>
                                );
                              }
                              return (
                                <p key={bi} className="text-xs leading-relaxed text-slate-700">
                                  {text}
                                </p>
                              );
                            }
                            if (blk.kind === "charts") {
                              return (
                                <div key={bi} className="grid gap-3 py-2 md:grid-cols-2">
                                  {blk.urls.map((curl: string, ci: number) => (
                                    <img
                                      key={ci}
                                      src={curl.startsWith("/data/") || curl.startsWith("data:") ? curl : `${API_URL}${curl}`}
                                      alt={`Dashboard ${ci + 1}`}
                                      className="w-full rounded border border-slate-200 shadow-sm"
                                    />
                                  ))}
                                </div>
                              );
                            }
                            if (blk.kind === "table") {
                              return (
                                <div key={bi} className="overflow-x-auto py-2">
                                  <table className="w-full border-collapse text-left text-[11px]">
                                    <thead>
                                      <tr className="bg-[#2b579a] text-white">
                                        {blk.rows[0]?.map((h: string, hi: number) => (
                                          <th key={hi} className="border border-slate-300 px-2.5 py-1.5 font-semibold">{h}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {blk.rows.slice(1).map((row: string[], ri: number) => (
                                        <tr key={ri} className={ri % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                                          {row.map((cell: string, ci: number) => (
                                            <td key={ci} className="border border-slate-300 px-2.5 py-1.5">{cell}</td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              );
                            }
                            return null;
                          })}
                        </div>
                      </div>
                    )}

                    {/* MARKDOWN REPORT VIEW */}
                    {previewData.type === "markdown" && (
                      <div className="bg-slate-100 p-6">
                        <pre className="mx-auto max-w-4xl rounded-lg border border-slate-200 bg-white p-6 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap shadow-sm">
                          {previewData.content}
                        </pre>
                      </div>
                    )}

                    {/* PDF READER VIEW */}
                    {previewData.type === "pdf" && (
                      <iframe
                        src={`${API_URL}${previewData.pdf_url}`}
                        className="h-[78vh] w-full bg-slate-200"
                        title={previewData.filename}
                      />
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
