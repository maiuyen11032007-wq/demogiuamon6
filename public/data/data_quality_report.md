# Báo cáo Chất lượng Dữ liệu & Đối soát (Chốt 1 & Chốt 2)

## 1. Chốt 1: Tổng hợp đầu vào & Đối soát số dòng
- Tổng dòng đầu vào (`raw_rows`): **48,480**
  - `source_A.csv`: 24,000 dòng
  - `source_B.csv`: 24,480 dòng
- `clean.csv`: **45,120** dòng
- `quarantine.csv`: **2,880** dòng
- `duplicates.csv`: **480** dòng
- Kiểm tra `raw_rows == clean + quarantine + duplicates`: **True**
- Nhóm `record_id` trùng nhưng khác nội dung: **0**

### Phân bố trạng thái trong `clean.csv`
- `COMPLETED`: 39,745
- `CANCELLED`: 3,070
- `RETURNED`: 2,305

### Lý do cách ly trong `quarantine.csv`
- `invalid_foreign_key_product_id`: 480
- `invalid_number_unit_price`: 480
- `discount_rate_out_of_range`: 480
- `quantity_non_positive`: 480
- `invalid_calendar_date`: 480
- `missing_store_id`: 480

## 2. Chốt 2: Đối soát nối `events.csv`, danh mục và `targets.csv`
- `events.csv` gốc: 72,202 dòng -> tổng hợp về **36,016** `record_id` duy nhất.
- Giao dịch sạch có sự kiện (`event_count > 0`): **33,860**; không có sự kiện (`event_count = 0`, `event_score_mean = NA`): **11,260**.
- Trước khi nối: **45,120** giao dịch (`COMPLETED`: 39,745), tổng doanh thu = **489,445,310,800 VNĐ**.
- Sau khi nối `events_agg` & danh mục (`clean_enriched.csv`): **45,120** giao dịch, tổng doanh thu = **489,445,310,800 VNĐ**.
- Tổng hợp theo tháng & đơn vị (`monthly_unit_kpi.csv`): **360** dòng; sau khi nối `targets.csv` & `context.csv`: **45,120** giao dịch, tổng doanh thu = **489,445,310,800 VNĐ**.