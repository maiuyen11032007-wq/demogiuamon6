# Báo cáo EDA & Đề xuất Giả thuyết (Đề 01)

- Tổng số giao dịch `COMPLETED`: **39,745**
## 1. Thống kê mô tả Doanh thu / Giao dịch (`ddof=1`)
- `count`: 39,745
- `mean`: 12,314,638.59 VNĐ
- `median`: 10,643,325.00 VNĐ
- `std (ddof=1)`: 18,939,476.13 VNĐ
- `min`: 1,686,250 VNĐ | `P25`: 5,795,000 VNĐ | `P75`: 16,102,500 VNĐ | `max`: 887,550,000 VNĐ

## 2. Tương quan `discount_rate` vs `gross_margin`
- Số cặp hợp lệ (`revenue > 0`, đủ hai giá trị): **39,745**
- Phương pháp chọn: **Spearman** (`rho = -0.8724`, `p = 0.000e+00`)
- Tham chiếu Pearson: `r = -0.8821`, `p = 0.000e+00`
- Lý do: Phân phối doanh thu/biên lợi nhuận lệch, biến discount_rate bị chặn trong [0,1] và có ngoại lai; Spearman đo quan hệ đơn điệu bền vững với ngoại lai.

## 3. Kiểm tra Ngoại lai (>= 2 bản ghi)
- `D01-008336` (2025-06-17, PHONE, WEB): qty=150, unit_price=6,100,000, discount=3.00%, revenue=887,550,000 VNĐ, margin=19.59%
- `D01-011462` (2025-03-03, HOME_DEVICE, MARKETPLACE): qty=150, unit_price=5,795,000, discount=5.00%, revenue=825,787,500 VNĐ, margin=13.57%
- `D01-028655` (2025-06-20, ACCESSORY, STORE): qty=150, unit_price=5,650,000, discount=8.00%, revenue=779,700,000 VNĐ, margin=15.22%
- Kết luận ngoại lai: Giữ lại toàn bộ ngoại lai hợp lệ vì đều thỏa mãn quy tắc nghiệp vụ (quantity nguyên > 0, giá >= 0, discount_rate trong [0,1], mã tham chiếu hợp lệ).

## 4. Hai giả thuyết kiểm chứng
- **H1**: Mức giảm giá (discount_rate) tăng cao trong Q4/2025 (hoặc ở các nhóm/kênh cụ thể) làm nén biên lợi nhuận gộp từng giao dịch. *(Kiểm chứng: So sánh phân phối discount_rate và gross_margin giữa Q3 và Q4/2025 bằng kiểm định Mann-Whitney U và phân tích tương quan Spearman.)*
- **H2**: Sự dịch chuyển cơ cấu doanh thu theo nhóm sản phẩm (category) và/hoặc kênh bán (channel) giữa Q3 và Q4/2025 đóng góp đáng kể vào biến động lợi nhuận gộp tổng. *(Kiểm chứng: Phân rã biến động lợi nhuận gộp Q4 - Q3 theo chiều category và channel (mix effect vs rate/volume effect) và đối soát khớp biến động tổng.)*