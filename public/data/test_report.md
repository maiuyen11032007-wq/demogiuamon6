# Báo cáo Kiểm thử Độc lập (`qa-independent-check`) — Đề 01

- **Công cụ**: `pytest 9.2.0` (Python 3.14.7)
- **Tệp kiểm thử**: `tests/test_de01_qa.py`, `tests/independent_kpi_check.py`
- **Tổng kết**: **8/8 test cases PASSED** (thời gian chạy toàn bộ suite: `4.88s`), đối soát độc lập 4 KPI khớp **100%** (`diff = 0.0`).

---

## 1. Bảng chi tiết 8 Test Cases

| ID | Tên Test Case | Input | Expected | Actual | Kết luận |
|---|---|---|---|---|---|
| TC01 | Chuẩn hóa & làm tròn `ROUND_HALF_UP` | Chuỗi mã có khoảng trắng/chữ thường (`"  d01-000001 "`), ngày `15/03/2025`, số `"1,000.5"`, đơn giá `10.5` và `2.5` | Chuẩn hóa chữ hoa + `YYYY-MM-DD`; `10.5 -> 11`, `2.5 -> 3` | Khớp đúng chuẩn hóa; doanh thu `11` và `3` | **PASS** |
| TC02 | Bản ghi lặp (`duplicates.csv`) | `outputs/duplicates.csv`, `outputs/clean.csv` | Khử trùng theo `record_id`, giữ 1 bản, bản dư có đủ `source_file`, `source_row`, `reason`; `clean.csv` không trùng `record_id` | 480 dòng trong `duplicates.csv` đủ 3 cột truy vết; `clean.csv` có 45.120 `record_id` duy nhất | **PASS** |
| TC03 | Cách ly & đối soát số dòng | `outputs/reconcile_summary.json`, `outputs/quarantine.csv` | `raw_rows (48.480) == clean + quarantine + duplicates`; mọi dòng cách ly có đủ 3 cột truy vết | `45.120 + 2.880 + 480 = 48.480`; 100% dòng trong `quarantine.csv` không rỗng ở 3 cột truy vết | **PASS** |
| TC04 | Giữ ngoại lai hợp lệ | `outputs/clean.csv` (lọc `COMPLETED`) | Các giao dịch giá trị lớn (`> P99`) thỏa quy tắc (`quantity > 0`, `unit_price >= 0`) không bị xóa (>= 2 dòng) | Tồn tại >= 2 giao dịch ngoại lai hợp lệ (đỉnh `887.550.000` VNĐ, `quantity = 150`) được giữ lại | **PASS** |
| TC05 | Nối bảng (`events`, danh mục, `targets`) | `clean.csv`, `clean_enriched.csv`, `monthly_unit_kpi.csv` | Số giao dịch (`45.120`) và tổng doanh thu (`489.445.310.800`) không đổi sau nối; dòng `event_count == 0` có `event_score_mean = NaN` | Khớp tuyệt đối 45.120 dòng và `489.445.310.800` VNĐ; 11.260 dòng không sự kiện đều có `event_score_mean = NaN` | **PASS** |
| TC06 | Đối soát KPI độc lập (Python thuần `csv` + `Decimal`) | `outputs/clean.csv`, `outputs/kpi_diagnostic_summary.json` | 4 KPI tính độc lập (không dùng `pandas`) khớp 100% với `kpi-diagnostic` | `diff = 0.0` cho cả 4 KPI | **PASS** |
| TC07 | Nạp lại `replay_batch.csv` 2 lần trên bản sao trạng thái | `Du_lieu/De_01/replay_batch.csv` (1.050 dòng) chạy 2 lần độc lập (`run1`, `run2`) | Cùng tập khóa `record_id` hợp lệ, không tăng trùng khóa, cùng tổng doanh thu; tháng `2026-01` có `revenue_target = NaN` | Lần 1: **1.050** dòng, `11.501.598.250` VNĐ; Lần 2: **1.050** dòng, `11.501.598.250` VNĐ; `2026-01` không bị điền 0 | **PASS** |
| TC08 | Thiếu cột bắt buộc | CSV thiếu cột `unit_price` chạy vào thư mục có sẵn `clean.csv` | Báo lỗi thiếu cột, exit code != 0, giữ nguyên tệp `clean.csv` hợp lệ trước đó | Exit code != 0 (`Missing required columns`), `clean.csv` cũ giữ nguyên nội dung | **PASS** |

---

## 2. Thời gian chạy 2 lần `replay_batch.csv`
- **Lần chạy 1 (`replay_run1`)**: **1,165 giây** (`1.050` dòng sạch, `1.050` khóa `record_id` duy nhất, tổng doanh thu = `11.501.598.250` VNĐ).
- **Lần chạy 2 (`replay_run2`)**: **1,149 giây** (`1.050` dòng sạch, `1.050` khóa `record_id` duy nhất, tổng doanh thu = `11.501.598.250` VNĐ).

---

## 3. Đối soát độc lập 4 KPI (Python thuần `csv` + `decimal.Decimal`)

| KPI | Công thức độc lập (`csv` + `Decimal`) | Kết quả Pipeline (`kpi-diagnostic`) | Chênh lệch (`diff`) |
|---|---|---|---|
| Tổng doanh thu (`SUM(r)`) | `489.445.310.800` VNĐ | `489.445.310.800` VNĐ | `0.0` |
| Tổng lợi nhuận gộp (`SUM(g)`) | `74.006.516.800` VNĐ | `74.006.516.800` VNĐ | `0.0` |
| Biên lợi nhuận gộp (`SUM(g)/SUM(r)`) | `0.1512048745119983` (`15,12%`) | `0.1512048745119983` (`15,12%`) | `0.0` |
| AOV (`SUM(r)/COUNT(COMPLETED)`) | `12.314.638,5910` VNĐ | `12.314.638,5910` VNĐ | `0.0` |
