// Generated from handoff/design/screens/StyleGuide.dc.html by tools/dc2jsx.mjs, then edited by hand.
// Styles are the design's inline values; `v` holds the page's data (same names as the design's _vals()).
/* eslint-disable @typescript-eslint/no-unused-vars */
import { Fragment } from 'react';
import { Link } from 'react-router';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';


// keyframes used: -
// design css: body{margin:0}

export function StyleGuideView({ v, t }: { v: any; t: (...a: any[]) => any }) {
  return (
    <div style={{ width: "1200px", height: "900px", boxSizing: "border-box", background: "#F7F2E6", fontFamily: "Sarabun, sans-serif", color: "#1B3B2B", padding: "40px 48px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "28px 40px", alignContent: "start" }}>
      <header style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <h1 style={{ margin: "0", fontFamily: "Prompt", fontWeight: "700", fontSize: "34px" }}>
            ระบบดีไซน์ Botanic Card Quest
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "16px", color: "#55685C" }}>
            สีและตัวอักษรจาก GDD v0.2 หัวข้อ 10 · มาสคอตจากองค์การสวนพฤกษศาสตร์
          </p>
        </div>
      </header>
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ margin: "0", fontFamily: "Prompt", fontWeight: "600", fontSize: "20px" }}>
          สี
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "10px" }}>
          {(v.colors ?? []).map((c: any, c_i: number) => (
            <Fragment key={c_i}>
              <div style={{ background: "#FFFDF8", borderRadius: "12px", overflow: "hidden", border: "1px solid #E2DACB" }}>
                <div style={{ height: "56px", background: c.hex }} />
                <div style={{ padding: "8px 10px", fontSize: "12.5px", lineHeight: "1.4" }}>
                  <b style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "14px" }}>
                    {c.name}
                  </b>
                  <br />
                  {c.hex}
                  <br />
                  <span style={{ color: "#55685C" }}>
                    {c.use}
                  </span>
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      </section>
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ margin: "0", fontFamily: "Prompt", fontWeight: "600", fontSize: "20px" }}>
          ตัวอักษร
        </h2>
        <div style={{ background: "#FFFDF8", borderRadius: "14px", padding: "16px 18px", display: "flex", flexDirection: "column", gap: "10px", border: "1px solid #E2DACB" }}>
          <div style={{ fontFamily: "Prompt", fontWeight: "700", fontSize: "30px" }}>
            Prompt 700 · ล่าการ์ดพฤกษ์
          </div>
          <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "20px" }}>
            Prompt 600 · หัวข้อ ชื่อการ์ด ปุ่ม ATK 2,500
          </div>
          <div style={{ fontSize: "16px", lineHeight: "1.6" }}>
            Sarabun 400 · เนื้อหา คำอธิบาย และข้อมูลพืช ขั้นต่ำ 16 px บนมือถือ ข้อความรองไม่เล็กกว่า 12 px
          </div>
          <div style={{ fontSize: "15px", fontStyle: "italic", color: "#55685C" }}>
            ชื่อวิทยาศาสตร์ใช้ตัวเอียงเสมอ · Kroenleinia grusonii
          </div>
        </div>
        <h2 style={{ margin: "6px 0 0", fontFamily: "Prompt", fontWeight: "600", fontSize: "20px" }}>
          ปุ่ม
        </h2>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <span style={{ height: "52px", padding: "0 22px", borderRadius: "16px", background: "#2F7D4A", color: "#FFFFFF", display: "inline-flex", alignItems: "center", fontFamily: "Prompt", fontWeight: "600", fontSize: "16px" }}>
            หลัก
          </span>
          <span style={{ height: "52px", padding: "0 22px", borderRadius: "16px", border: "1.5px solid #2F7D4A", color: "#2F7D4A", display: "inline-flex", alignItems: "center", fontFamily: "Prompt", fontWeight: "600", fontSize: "16px" }}>
            รอง
          </span>
          <span style={{ height: "52px", padding: "0 22px", borderRadius: "16px", background: "#C9A227", color: "#1B3B2B", display: "inline-flex", alignItems: "center", fontFamily: "Prompt", fontWeight: "600", fontSize: "16px" }}>
            เกี่ยวกับ GP
          </span>
          <span style={{ height: "52px", padding: "0 22px", borderRadius: "16px", border: "1.5px solid #C8553D", color: "#A63E2A", display: "inline-flex", alignItems: "center", fontFamily: "Prompt", fontWeight: "600", fontSize: "16px" }}>
            ยกเลิก / ลบ
          </span>
        </div>
      </section>
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ margin: "0", fontFamily: "Prompt", fontWeight: "600", fontSize: "20px" }}>
          ระดับการ์ด (กรอบ + สัญลักษณ์ + ชื่อ ไม่ใช้สีอย่างเดียว)
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "10px" }}>
          {(v.tiers ?? []).map((tier: any, t_i: number) => (
            <Fragment key={t_i}>
              <div style={{ borderRadius: "12px", padding: "3px", background: tier.frame }}>
                <div style={{ background: "#FFFDF8", borderRadius: "9px", padding: "10px 12px" }}>
                  <div style={{ fontSize: "14px", letterSpacing: "1px", color: tier.sym }}>
                    {tier.symbols}
                  </div>
                  <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "15px" }}>
                    {tier.name}
                  </div>
                  <div style={{ fontSize: "12.5px", color: "#55685C" }}>
                    {tier.steps}
                  </div>
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      </section>
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ margin: "0", fontFamily: "Prompt", fontWeight: "600", fontSize: "20px" }}>
          มาสคอตประจำจุด
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "8px", textAlign: "center" }}>
          <div style={{ background: "#FFFDF8", borderRadius: "12px", padding: "8px 4px", border: "1px solid #E2DACB" }}>
            <img src={IMG.mascot_pruk} alt="น้องพฤกษ์" style={{ height: "92px", objectFit: "contain" }} />
            <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "13px" }}>
              พฤกษ์
            </div>
            <div style={{ fontSize: "12px", color: "#55685C" }}>
              ไกด์หลัก · 1 2 8
            </div>
          </div>
          <div style={{ background: "#FFFDF8", borderRadius: "12px", padding: "8px 4px", border: "1px solid #E2DACB" }}>
            <img src={IMG.mascot_kulab} alt="น้องกุหลาบ" style={{ height: "92px", objectFit: "contain" }} />
            <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "13px" }}>
              กุหลาบ
            </div>
            <div style={{ fontSize: "12px", color: "#55685C" }}>
              ต้อนรับ · 7
            </div>
          </div>
          <div style={{ background: "#FFFDF8", borderRadius: "12px", padding: "8px 4px", border: "1px solid #E2DACB" }}>
            <img src={IMG.mascot_cattleya} alt="น้องแคทลียา" style={{ height: "92px", objectFit: "contain" }} />
            <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "13px" }}>
              แคทลียา
            </div>
            <div style={{ fontSize: "12px", color: "#55685C" }}>
              3 4 9
            </div>
          </div>
          <div style={{ background: "#FFFDF8", borderRadius: "12px", padding: "8px 4px", border: "1px solid #E2DACB" }}>
            <img src={IMG.mascot_bua} alt="น้องบัว" style={{ height: "92px", objectFit: "contain" }} />
            <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "13px" }}>
              บัว
            </div>
            <div style={{ fontSize: "12px", color: "#55685C" }}>
              6 10 · เตือน AR
            </div>
          </div>
          <div style={{ background: "#FFFDF8", borderRadius: "12px", padding: "8px 4px", border: "1px solid #E2DACB" }}>
            <img src={IMG.mascot_chompu} alt="น้องชมพูนัชร์" style={{ height: "92px", objectFit: "contain" }} />
            <div style={{ fontFamily: "Prompt", fontWeight: "600", fontSize: "13px" }}>
              ชมพูนัชร์
            </div>
            <div style={{ fontSize: "12px", color: "#55685C" }}>
              5 · รางวัล · ดวล
            </div>
          </div>
        </div>
        <ul style={{ margin: "4px 0 0", paddingLeft: "20px", fontSize: "14px", lineHeight: "1.7" }}>
          <li>
            ปุ่มหลักอยู่ครึ่งล่างของจอ ขนาดอย่างน้อย 48 px ใช้มือเดียวได้
          </li>
          <li>
            คอนทราสต์อย่างน้อย 4.5:1 และมีโหมดแสงจ้าสำหรับกลางแดด
          </li>
          <li>
            เกมใช้กล้องมีทางเลือกไม่ใช้กล้องทุกเกม
          </li>
        </ul>
      </section>
    </div>
  );
}
