-- 006 · back office finance + settings (AdminDashboard / AdminFinance / AdminSettings, docs/08)
--   order_refunds   one row per refund made in AdminFinance: full (all runs of the order) or by unused group seats.
--                   amount in THB, the staff member, the reason, the gateway refund reference and the GP taken back
--                   from the refunded runs (gp_ledger rows reason 'staff_adjust', ref_type 'refund', ref_id = this id).
--   settings.admin  numbers of the back office (proposals, editable in AdminSettings):
--                     busy_players            a station with this many players at once is "แน่น แนะนำจุดอื่น"
--                     bar_max_players         full width of the dashboard density bar
--                     camera_issue_pct        share of plays today on the fallback game (not forced) that raises
--                     camera_issue_min_plays  "เปิดกล้องไม่ได้บ่อย" (only with at least this many plays today)
--                     gp_adjust_max           largest manual GP change in one adjustment (±)
--                     avg_step_min_plays      plays needed before "ขั้นเฉลี่ยจากผู้เล่นจริง" shows a number
--                     avg_step_days           window of that average (days back from today)
--   settings.payment how long an unpaid order stays pending before the job marks it failed (DECISIONS: order ค้าง pending):
--                     promptpay_qr_minutes    lifetime of the PromptPay QR (the Payment page counts it down)
--                     card_pending_minutes    a card checkout left open this long is given up
--                   A gateway "paid" that arrives later still fulfils a failed order (orders/fulfil.ts).
-- Settings rows: INSERT IGNORE keeps values staff already edited. settings_history exists since 001.
-- Works on MariaDB 10.4+ and MySQL 8.0.16+.

CREATE TABLE IF NOT EXISTS order_refunds (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id     BIGINT UNSIGNED NOT NULL,
  kind         ENUM('full','seats') NOT NULL,
  seats        SMALLINT UNSIGNED NOT NULL COMMENT 'seats refunded (full = every seat of the order)',
  amount       DECIMAL(10,2) NOT NULL,
  reason       VARCHAR(255) NOT NULL,
  outage       TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = system outage (refund allowed after the first check-in)',
  runs         JSON NULL COMMENT 'ids of the runs set to refunded',
  gp_reversed  INT NOT NULL DEFAULT 0 COMMENT 'GP taken back (negative ledger total)',
  provider     VARCHAR(40) NOT NULL COMMENT 'mock | http | invoice (no money moved)',
  refund_ref   VARCHAR(100) NULL COMMENT 'gateway refund id',
  staff_id     BIGINT UNSIGNED NOT NULL COMMENT 'staff_users.id (no FK, like gp_ledger.staff_id)',
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_refund_order (order_id),
  KEY ix_refund_time (created_at),
  CONSTRAINT fk_refund_order FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('admin', '{"busy_players":25,"bar_max_players":40,"camera_issue_pct":20,"camera_issue_min_plays":5,"gp_adjust_max":5000,"avg_step_min_plays":20,"avg_step_days":30}',
 'หลังบ้าน: เกณฑ์สถานีแน่น/กล้องมีปัญหา ความยาวแถบ เพดานปรับ GP ต่อครั้ง ขั้นเฉลี่ยจากผู้เล่นจริง (ค่าเสนอ)'),
('payment', '{"promptpay_qr_minutes":10,"card_pending_minutes":30}',
 'อายุ QR พร้อมเพย์ / หน้าจ่ายบัตร ก่อนคำสั่งซื้อที่ยังไม่จ่ายเปลี่ยนเป็นไม่สำเร็จ (รอ gateway จริง)');

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.5');
