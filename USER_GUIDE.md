# คู่มือการใช้งาน FFM NPI Ops (ฉบับอ้างอิงเต็ม)

**แอป:** FFM NPI Ops — NMB-Minebea Thai Ltd.  
**ผู้ใช้หลัก:** NPI engineer ที่เดินโปรแกรมผ่าน 9 gate ของงาน FDB Fan Assembly  
**ภาษาหน้าจอ:** อังกฤษ คู่มือนี้ใช้คำศัพท์หน้าจอเป็นภาษาอังกฤษตามที่แอปแสดงจริง

---

## 1. แอปนี้ทำอะไร

FFM NPI Ops เป็น “command center” เดียวสำหรับงาน NPI: โปรแกรม, งาน (Tasks/AIL), แผนสร้าง (Build Matrix), 9 gate, บันทึกการผลิต, Cpk, ค่าใช้จ่าย, ความคิดเห็นลูกค้า และรายงาน KPI อยู่ในที่เดียวและอัปเดตร่วมกัน ข้อมูลทั้งหมดเก็บใน Google Sheet ที่ชื่อ `_FFM_STATE_STORE` ส่วนแท็บที่อ่านง่าย เช่น `Projects`, `Tasks`, `ProductionRecords`, `MasterSpecs`, `CpkRecords`, `CostProjects`, `CustomerFeedback` เป็น “mirror” ที่สร้างขึ้นจากข้อมูลจริงตามต้องการ ไม่ใช่แหล่งข้อมูลหลัก

เก้า gate คือ `G1 Preparing`, `G2 BBR`, `G3 BRR`, `G4 MBO & OK2B`, `G5 Main Build`, `G6 Final Insp.`, `G7 Shipment`, `G8 FATP MIH`, `G9 PBR`

---

## 2. เริ่มต้นใช้งาน

1. เปิด Web App URL ที่ผู้ดูแลระบบให้มา
2. ลงชื่อเข้าใช้ด้วยบัญชี Google Workspace **@minebea.co.th** และอนุญาตสิทธิ์ที่ขอ (สเปรดชีต, อีเมล, Drive)
3. ถ้าเจอหน้า **“Sign-in required”** แปลว่า Google ไม่ได้ส่งอีเมลของคุณมา — มักเกิดจากบัญชีของคุณอยู่นอกโดเมน Minebea หรือไม่ได้ให้สิทธิ์เข้าถึงอีเมล ให้ลงชื่อใหม่แล้วกด **“Reload FFM NPI Ops”**
4. ถ้าเปิดแล้วขึ้นว่าไม่สามารถเปิด Google Sheet ให้ขอ owner แชร์สเปรดชีต FFM NPI Ops ให้บัญชีของคุณในระดับ **Editor** แล้วรีโหลด

**ตัวตนคือหลักฐาน:** ที่อยู่อีเมลจาก session ของ Google จะถูกประทับบนทุกครั้งที่บันทึกและทุกการเซ็น gate แอปไม่ให้พิมพ์ชื่อแทน และไม่ใช้ตัวตนของผู้ deploy แทนผู้ใช้

---

## 3. หน้าตาและตัวควบคุมทั่วไป

### แถบด้านซ้าย (Sidebar)
มี 17 รายการ คลิกเพื่อเปลี่ยนหน้าได้เลย รวมถึง `Program Setup & Products` (แสดงผลิตภัณฑ์เป็นการ์ดหรือตาราง) บางเมนูมีตัวเลขแสดงจำนวนงาน เช่น `My Actions`, `Tasks & AIL`, `Gate Sign-Off`, `Projects & Cost Saving`, `Customer Feedback`, `Data Quality`, `MIH Risk & Capacity`

### แถบด้านบน (Header)
- `New Task`, `New Program` — สร้างรายการใหม่
- ปุ่มสลับโหมดสีสว่าง/มืด (theme จำต่อ browser)
- ปุ่มซิงก์: **Save now to Google Sheet**, **Reload latest data from Google Sheet**, **State history**, **Change history**

### ตัวกรองขอบเขต (Scope filters)
ใช้กับเกือบทุกหน้า: `Portfolio` (All / NPI / MP), `Family`, `Model`, `Phase`, `Side`, `Process` และ `Reset` ควรตั้งขอบเขตก่อนอ่านตัวเลขหรือรายงานเสมอ

---

## 4. การบันทึกและความปลอดภัยของข้อมูล

- **Autosave:** ทุกการแก้ไขจะบันทึกอัตโนมัติหลังหยุดพิมพ์ประมาณ 2.5 วินาที และจะ flush เมื่อปิด/ซ่อนแท็บ
- **Revision:** ทุกครั้งที่บันทึกจะมีเลข revision แอปตรวจสอบว่าข้อมูลในเครื่องตรงกับบน Sheet หรือไม่
- **Save conflict:** ถ้ามีคนอื่นบันทึกก่อน แอปจะไม่บันทึกทับ แต่จะแจ้งว่าบันทึกไม่สำเร็จพร้อม revision ล่าสุด แอปเก็บสำเนาการแก้ไขไว้ในเบราว์เซอร์นี้หนึ่งชุด เมื่อโหลดหน้าใหม่ สำเนาจะกลับมาบนหน้าจอโดยใช้ revision เดิม การบันทึกจะถูกปฏิเสธอีกครั้ง จะมีแถบแจ้งเตือนค้างไว้พร้อมเวลาที่เก็บสำเนา และปุ่ม **Discard draft and reload latest data** สำหรับทิ้งสำเนาแล้วโหลดข้อมูลล่าสุดจาก Google Sheet จากนั้นแก้ไขที่ต้องการอีกครั้ง การบันทึกสำเร็จจะลบสำเนานี้
- **Reload:** โหลดข้อมูลล่าสุดจาก Sheet **และทิ้งการแก้ไขที่ยังไม่บันทึก** รวมถึงสำเนาที่เก็บไว้ในเบราว์เซอร์ ใช้ด้วยความระวัง
- **State history:** เก็บ revision ก่อนหน้าได้ 5 revision เลือก revision เพื่อดูตัวอย่าง กด restore จะบันทึกกลับเป็น revision ใหม่โดยยังเก็บของเดิมไว้
- **Change history:** ทุกครั้งที่บันทึก ระบบจะเก็บสำเนาของรายการก่อนถูกแก้ไขหรือลบ เก็บได้ 10 สำเนาต่อรายการ รวมสูงสุด 5,000 รายการ เปิดได้จากปุ่ม **History** ท้ายแถวรายการ ปุ่ม **Change history** บน header หรือ **Open change history** ใน Settings หน้าต่างจะเทียบสำเนาเดิมกับรายการปัจจุบันทีละฟิลด์ก่อนยืนยัน **Restore this copy** การกู้คืนเป็นการบันทึกปกติ สำเนาปัจจุบันจึงถูกเก็บไว้และย้อนกลับได้ ครอบคลุม Programs, Tasks, Products, Master processes, Master specs, Production records, Cpk records, Cost initiatives, Customer feedback และ Internal FACA ส่วน sign-off records, settings, team roster และข้อมูลสนับสนุน (holidays, Gantt data) ไม่ได้เก็บใน Change history เจ้าของสเปรดชีตเห็นจำนวนสำเนาในชีตและกด **Clear history** เพื่อล้างสำเนาทั้งหมดได้
- **Backup / Copy / Restore:** ปุ่มใน sidebar ดาวน์โหลด JSON (`FFM_NPI_Ops_Backup_<date>.json`), คัดลอก JSON ที่มี revision กำกับ, หรือกู้คืนจากไฟล์ ก่อน restore แอปจะเขียน snapshot ลง Drive ก่อนเสมอ
- **Daily backup:** ระบบสำรองอัตโนมัติเวลา 01:30 ลงโฟลเดอร์ Drive **“FFM NPI Ops State Backups”** เก็บ 30 ไฟล์รายวันและ 10 pre-restore snapshot
- **Mirror tabs:** สร้างใหม่เมื่อบันทึกแบบ manual หรือกด refresh เท่านั้น ไม่สร้างบน autosave เลข revision และเวลาที่ rebuild ล่าสุดแสดงในเมนูของ Sheet

---

## 5. คู่มือแต่ละหน้า

### 5.1 Program Overview
ชื่อหน้า: *FFM Program Overview & Gate Dependency Matrix*  
สิ่งที่แสดง: `KPI Results Summary` (FPY, Final Yield, Line Efficiency, Customer Claims, Annual Cost Saving, Shipment to MIH พร้อมเป้าหมายและความสดของข้อมูล), ส่วน deep dive แบบ inline, สัดส่วน Cpk ≥ 1.33, `Active NPI Build Progress`, `Recent Production Records`, `Active Gate Tasks & Escalations`

**วิธีใช้:** ตั้ง scope → อ่าน KPI tile → คลิก tile ที่ผิดปกติเพื่อขยายรายละเอียด → ใช้ลิงก์ไปยัง `quality`, `production`, `cpk`, `tasks` → คลิกโปรแกรมเพื่อไปยัง gate ปัจจุบัน หรือคลิกงานเพื่อเปิด drawer

### 5.2 My Actions
ชื่อหน้า: *My Actions — Every Owed Signature, Hold, Late Task, Stale Case & Data Gap*  
คิวงานเรียงตามความรุนแรง แบ่งเป็น `All`, `Blocked gate`, `Owed signature`, `Overdue task`, `Stale case`, `Data gap` filter ตาม `Owner` ได้ แสดง `Open actions`, `Urgent`, `Past due`, `Oldest waiting` และระยะเวลาที่ค้าง

**วิธีใช้:** เลือก Owner → เลือกประเภท → อ่านความเร่งด่วน/อายุงาน → คลิก action link เพื่อไปยังต้นทาง ควรเช็กหน้านี้ก่อนเริ่มงานทุกวัน

### 5.3 Build Plan & Status
ชื่อหน้า: *Projects & Multi-Vendor Split Build Matrix*  
การ์ดโปรแกรมแสดง model, phase, status, family, ช่วง MO, spec, manager, leader, PE, customer, ETD ด้านล่างเป็นตาราง `Multi-Vendor Split Build Matrix` แบบ Config × Side พร้อม APN/Rev, 7E Code, Vendor Split/DOE, ยอด shipment, additional, FATP MIH และ `Grand Total`

**ทำได้:** แก้/ลบโปรแกรม, `Add Config / Side`, แก้/ลบแถว matrix, `Open Gate Sign-Off`

### 5.4 Program Setup & Products
ชื่อหน้า: *Product Master*  
หน้านี้แสดงรายการผลิตภัณฑ์เท่านั้น มี `Add Product`, ช่องค้นหา `Search model or family...` และปุ่มสลับมุมมอง `Board` / `Table` (ค่าเริ่มต้นคือ `Board`)
- `Board` — แสดงสินค้าเป็นการ์ด พร้อมปุ่มแก้/ลบ
- `Table` — แสดงตารางคอลัมน์ Model / Family / Status / PL / PE / References / Weight / Actions พร้อมปุ่มแก้/ลบ
- `Add Product` — เพิ่มสินค้าใหม่ ฟอร์มนี้ไม่มีส่วน Initialize Program
- `Edit Product` — แก้ข้อมูลสินค้า สินค้าที่มีอยู่แล้วจะมีส่วน `Initialize Program` อยู่ด้านล่างของฟอร์ม ให้ตรวจ `Model Code *`, `Build Phase`, `Product Family`, `Fan Side`, `MO (SPP Range)`, `Customer / FATP`, `Program Leader`, `Lead Engineer` แล้วกด `Initialize Program`

การค้นหามีผลกับทั้งมุมมอง `Board` และ `Table`

**ลำดับแนะนำ:** กด `Add Product` เพื่อเพิ่มสินค้าและ PL/PE → เปิด `Edit Product` ของสินค้านั้น → กรอกฟอร์มและกด `Initialize Program` → ไปที่ `Build Plan & Status` เพื่อเพิ่ม Config / Side

### 5.5 Build Timeline (Gantt)
ชื่อหน้า: *Build Timeline & Milestone Gantt*  
แสดงแท่งขั้นตอน, แท่ง conversion, milestone PBR, เส้น Today และสีสถานะ `Approved`, `Conditional`, `In Review`, `Not signed off`, `Blocked`

**ควบคุม:** `Today`, `Expand all` / `Collapse all`, `Side Sequence` (`LHS → Convert → RHS`, `RHS → Convert → LHS`, `By Build Readiness`), `Compact Config`, zoom `Weeks` / `Days`

**วิธีใช้:** ลากแท่งเพื่อเลื่อนหรือลากขอบเพื่อปรับระยะ (กด Esc ยกเลิก, ความขัดแย้งของช่วงเวลาจะถูกปฏิเสธ) หรือเปิด `Edit Build Timeline · …` เพื่อกรอกวันที่ คลิกแท่ง/จุด milestone เพื่อเปิด gate dossier

### 5.6 Tasks & AIL
ชื่อหน้า: *FDB Fan Assembly Tasks & AIL (Action Item List)*  
มีสองโหมด `List` และ `Kanban`, ช่องค้นหา `Search task ID, title, DRI...`, ตัวกรอง `All Process Steps`, `All Categories (AIL)`, ปุ่ม `Add Task`, `Open AIL` และ category chips

สถานะ: `To Do`, `In Progress`, `Blocked`, `Done`  
หมวด AIL ที่ใช้บ่อย: `Yield and Scrap`, `Cost reduction`, `Customer feedback`, `DOE`

ใน Kanban เปลี่ยนสถานะได้จาก dropdown ของการ์ด คลิกงานเพื่อเปิด `TaskDetailDrawer` ซึ่งมี `Category (AIL)`, `Update Task Status`, `Engineering Activity Log`, `Linked NPI Gate` และ `Post` สำหรับบันทึกข้อความ

### 5.7 Gate Sign-Off
ชื่อหน้า: *Gate Pass Sign-Off Center (PEN-81-0002 Rev B)*  
แถบ KPI, เลือกโปรแกรม, การ์ด 9 gate, `Config × Side Scope`, `Gate Exit Criteria`, `Linked Gate Tasks`, `Cross-Functional Sign-Off`, `Gate Evidence · Google Drive`, `Gate Sign-Off Audit Trail`, `Portfolio Dependency Matrix`

**วิธีเซ็น:**
1. เลือกโปรแกรมและ gate ที่ต้องการ
2. เลือก line (`All` / `RHS` / `LHS` / config เฉพาะ)
3. ติ๊ก `Gate Exit Criteria` และผูกงานที่เกี่ยวข้อง
4. กด `Add Drive link` → `Attach link` เพื่อแนบหลักฐาน
5. แต่ละบทบาทกด `Sign Off` เลือก `Approved`, `Conditional` หรือ `Rejected` พร้อม remark แล้วกด `Record Sign-Off (n)`
6. เมื่อครบ กด `Approve & Lock`

ชื่อผู้เซ็นมาจาก session Google เสมอ แก้หรือลบลายเซ็นของผู้อื่นไม่ได้

### 5.8 Sign-off Ledger
ชื่อหน้า: *Gate Decision Ledger (SignOffLog) & State Reconciliation*  
ตารางอ่านอย่างเดียวจาก `SignOffLog`: `When`, `Program`, `Line`, `Gate`, `Approver`, `Role`, `Decision`, `Remark`, `Rev` แสดงสถานะ reconciliation ว่า ledger ตรงกับ state ที่บันทึกหรือไม่ และรายการ decision ที่หายไป

**ทำได้:** `Refresh`, filter ตามโปรแกรม/การตัดสินใจ, ค้นหา approver/gate/remark, `Export CSV (n)`, `Open SignOffLog`

### 5.9 Cpk & Master Specs
ชื่อหน้า: *Process Capability (Cpk) & Master Specifications*  
มีสองแท็บ: `Station × Variable` (matrix CTQ × station) และ `Master Specifications (N)`

**Cpk Matrix:** แถวคือ CTQ parameter คอลัมน์คือ model·phase·config·side แสดงค่าล่าสุดต่อคอลัมน์/spec คลิกเพื่อดู distribution หรือการอ่านนั้น สีสถานะคือ `Capable (Cpk > 1.33)`, `Marginal (1.0 ≤ Cpk ≤ 1.33)`, `Incapable (Cpk < 1.0)`

**Process Capability Chart (read-only):** กราฟสร้างจาก `rawValues` ของ record เดียวที่ถูกเลือกเท่านั้น ห้ามแก้ mean/σ/n ใน modal และไม่มีการบันทึก telemetry จากกราฟ ก่อนรายงาน capability ระบบจะตรวจ distribution ก่อนเสมอ: ทดสอบความเป็น normal ด้วย Anderson–Darling (α = 0.05). ถ้าผ่านจะใช้สูตร Cpk ปกติ; ถ้าไม่ผ่านจะ fit ตัวเลือก `Lognormal/Weibull/Gamma/Exponential` (family ที่ต้องการค่าบวกจะถูกข้ามเมื่อมีค่า ≤ 0) แล้วเลือกตัวที่ A² ต่ำสุดและผ่าน critical value 5% จากนั้นรายงาน capability แบบ percentile (`Cpk_np/Cp_np/PPM`) ตาม fitted distribution. กราฟแสดง source file, Raw Data · Read-only, family/method, normality p หรือ fit A², sample size และหมายเหตุว่าไม่ได้ตรวจ SPC stability

**Compare modal:** `CpkDistributionCompareModal` ใช้ผล identification เดียวกันกับ matrix/share/family rollup และ chart แต่ละแถว จึงแสดงตัวเลขชุดเดียวกันและไม่ fallback เป็น mean/σ สำหรับแถวที่ไม่มีผล identification

**No-result / ไม่ถูกนับ:** `needs_raw_data` (อัปโหลดแบบ summary ไม่มี raw), `insufficient_data` (raw < 30 ค่า) หรือ `no_fit` (ไม่มี distribution ที่ผ่าน) จะโชว์เหตุผลชัดเจนและ**ไม่แสดง/ไม่นับ**ค่า capability แถวเหล่านี้ถูกตัดออกจาก bucket `green/yellow/orange/provisional` และ matrix จะแสดงจำนวน/เหตุผลที่ถูกข้าม โดยไม่เพิ่ม bucket ใหม่

**Master Spec:** กด `Add Spec` / `Edit Master Specification` กรอก `Param Code *`, `Parameter Name *`, `Model`, `Station / Process`, `Unit`, `Spec Type`, `LSL`, `Nominal`, `USL`, `Limits effective from *`, `Limit revisions (N)`, `Limits confirmed — count capability`, `CTQ Parameter`, `Target Cpk` (ค่าเริ่มต้น 1.33), `Metrology / Gage`, `Control Plan Doc`, `Limit owner`, `Confirm by` แล้วกด `Save Master Spec` / `Update Spec`

**Master Spec import:** ในแท็บ `Master Specifications (N)` กด `Import CSV / Excel` เพื่อเลือกไฟล์ `.csv`, `.tsv`, `.txt`, `.xlsx` หรือ `.xls` แล้วตรวจ preview ก่อนกด `Merge` (เพิ่ม/อัปเดต) หรือ `Replace all` (ลบเฉพาะ spec ของ model ที่มีในไฟล์) — การนำเข้าไม่ลบข้อมูล Cpk ที่วัดไปแล้ว

**กฎ revision:** ใช้ spec ล่าสุดที่มี effective date ≤ วันที่วัด; ข้อมูลที่บันทึกจะ freeze ขีดจำกัดที่ใช้ไว้; record เก่าที่ freeze แล้วขัดกับการแก้ภายหลังจะถูกปฏิเสธ; แก้เฉพาะ metadata จะไม่เพิ่ม revision; รายการวันเดียวกันที่ขัดแย้งกันจะถูกปฏิเสธ

**กฎสำคัญ:** `Provisional limits` เป็นค่าชั่วคราว แสดงแบบเป็นกลางและ**ไม่นับรวม**ใน `Cpk ≥ 1.33 share` หรือ family rollup. Cpk ปกติใช้สูตร min((mean−LSL)/(3σ),(USL−mean)/(3σ)) รองรับ spec ด้านเดียว, σ ขั้นต่ำ 0.00001 และประมาณ PPM แบบ normal; ส่วนข้อมูลที่ไม่ผ่าน normality จะใช้ `Cpk_np` จาก fitted distribution

**นำเข้าข้อมูล:** `Upload Excel / CSV` รองรับ `.xlsx`, `.xls`, `.csv`, `.tsv` เลือก `Merge / Upsert` (จับคู่ Model×Phase×Side×SpecId) หรือ `Replace Model×Phase` (แทนที่ทั้งหมดของคู่นั้น) มี `Drag & drop Excel (.xlsx, .xls) or CSV file here`, `Browse Excel / CSV`, `Load Sample OMM Raw CSV (64 pcs)`, `Raw CSV Template`, `Summary Template`, `Pipeline Notices (N)`, `Unmapped Numeric Columns Detected (N)` ไฟล์ summary ต้องมี ParamCode+Mean+StdDev แต่จะได้สถานะ `needs_raw_data` สำหรับ capability chart/identification จนกว่าจะมี raw readings; ไฟล์ raw จะ group ตาม Model×Phase×Side×Config แล้วคำนวณ mean/SD แถวที่ไม่มีวันที่ใช้วันนี้ spec ที่สร้างอัตโนมัติเป็น provisional, target 1.33, effective วันนี้ กด `Update Cpk Dashboard (N Matched)` เพื่อบันทึก `Export CSV` ส่งออก Master Specs

### 5.10 Projects & Cost Saving
ชื่อหน้า: *FFM Projects & Cost Saving Portfolio (VA/VE · Yield · HC)*  
มีแท็บ `Dashboard` และ `Projects (n)` Dashboard แสดงการใช้ budget, timeline 10 ขั้นตอน, ค่ามัธยฐาน, อายุโครงการ และ `Stalled — … days in one stage`

**เครื่องมือ:** `Import CSV / Excel`, `Export CSV`, `New Initiative` ฟอร์มมี `New Cost Initiative / Automation Project` และ `Edit Cost Initiative (id)` บันทึกด้วย `Save Initiative` / `Update Initiative` ต้องกรอก title และ model ก่อนบันทึก

2. ใส่ `Sheet id or URL` (เว้นว่างเพื่อใช้สเปรดชีตของ workspace นี้) → `Read sheet`
3. ตรวจ `Header mapping`, รายการ `New / Updated / Unchanged / Refused` และเหตุผลที่ปฏิเสธ
4. กด `Write N change(s)` — มีเฉพาะรายการเพิ่ม/อัปเดตที่ถูก merge เข้า workspace

Import แบบไฟล์จะให้เลือก `Merge (recommended)` หรือ `Replace all` ไฟล์ export ชื่อ `Cost_initiative_and_automation_Projects_Export.csv`

### 5.11 Customer Feedback
ชื่อหน้า: *FFM Customer Feedback, FA & 8D FACA Tracker (Y2026)*  
KPI: `Feedback Cases (all dates)`, `Total NG Qty`, `Open Action Cases`, `Type Split (FA / FB / Claim)`, annual claim ceiling, `8D Closure Rate`

filter ตาม category/location, `All Types (FA / FB / Claim)`, `All / Open / Closed` หรือค้นหา FACA#, model, issue ปุ่ม `Import CSV / Excel`, `Export CSV`, `Log Feedback` คอลัมน์ `8D Progress (Click to Toggle)` กดเพื่อสลับ milestone

ฟอร์ม `Log Customer Feedback / FACA Case` บังคับ `Location`, `Model`, `Issue Item` มีปุ่ม milestone 8D และสถานะ ส่งด้วย `Log Feedback` หรือ `Update Case`

### 5.12 Production Records
ชื่อหน้า: *Production Records (Yield, UPH & Efficiency)*  
แถบสรุป: `Total Input Qty`, `Calculated FPY`, `Calculated FY`, `Calculated Output UPH`, `Calculated Efficiency` ตัวกรอง `All Stations / Processes`, `Search defect, downtime, config...`, ปุ่ม `Master processes`, `Import CSV / Excel`, `Log Record`

**Master processes:** กด `Master processes` เพื่อเปิดหน้าต่าง `Master Processes` ใช้จัดการรายการกระบวนการ:
- เพิ่มกระบวนการ: กรอก `Process name` แล้วกด `Add`
- เปลี่ยนชื่อ: กดไอคอนดินสอ แก้ชื่อ แล้วกด `Save` หรือ `Cancel` การเปลี่ยนชื่อจะอัปเดตชื่อกระบวนการในบันทึกการผลิตเดิมและ Master Specs ที่ใช้ชื่อเดิมด้วย
- ลบ: กดไอคอนถังขยะ ระบบไม่ให้ลบกระบวนการที่ถูกใช้ในบันทึกการผลิตหรือ Master Spec หรือกระบวนการสุดท้าย
- ระบบไม่รับชื่อว่างหรือชื่อซ้ำ และแสดงจำนวนบันทึกที่ใช้แต่ละกระบวนการ
- ลำดับกระบวนการในรายการนี้กำหนดลำดับแท็บในฟอร์มบันทึก รายการ `Station / Process` และตัวกรอง

ฟอร์ม `Log Production Record` / `Edit Production Record` กรอกส่วนหัว `Product *`, `Family`, `Phase`, `Date`, `Config`, `Side` จากนั้นฟอร์มจะแสดงหนึ่งแท็บต่อหนึ่งกระบวนการ (ตามลำดับ Master processes) คลิกแท็บเพื่อกรอก `Station / Process`, `Input Qty`, `Planned Time (hr)` และตาราง defect (`Defect Mode`, `Fallout (Initial)`, `Salvage (Recov.)`, `Net Reject`) กับ downtime (category, reason, minutes) ของกระบวนการนั้น แต่ละแท็บมี live preview `Calc. FPY`, `Calc. FY`, `Calc. UPH`, `Calc. Eff.` แท็บที่มีข้อผิดพลาดจะมีจุดสีแดง กด `Add process` เพื่อเพิ่มกระบวนการในบันทึกนี้ หรือกดปุ่มถังขยะในแท็บเพื่อลบออก (เหลืออย่างน้อยหนึ่งกระบวนการ) ถ้าจำนวน input ไม่ต่อเนื่องกัน ระบบจะแสดงคำเตือนพร้อมปุ่มเติมจำนวนที่คาดไว้ แถวที่ขยายจะเห็น `Defects Breakdown` และ `Downtime Events`

สูตร: fallout = ผลรวม initial reject; salvage ถูก clamp; net reject = fallout − salvage; FPY = (input − fallout)/input; FY = (input − fallout + salvage)/input; final good = input − net reject; UPH = final good / planned hours; efficiency = output UPH / input UPH  
`Total Production = Shipment Req. (FBU + Main + REL) + Additional Req. (MBO + IQC + OQC + DOE + Est. Loss)`

ข้อมูลที่ผิดจะถูกปฏิเสธ: วันที่ขาด/อยู่ในอนาคต, input หรือ planned hours ไม่มากกว่า 0, ปริมาณเป็นไปไม่ได้, และแถวซ้ำตาม date-model-config-side-station; downtime ติดลบจะถูกปรับเป็น 0 ตัวเลขเหล่านี้ไปใช้ใน Overview และ Reports

### 5.13 Data Quality
ชื่อหน้า: *Data Quality Queue & Source Provenance*  
คิวข้อมูลที่ขาด, ขัดกับกฎ หรือเก่า ชิปกรอง `All`, `Blocker`, `Inconsistent`, `Missing`, `Stale` แต่ละแถวแสดง severity, area, จำนวน (ถ้ามี), title, detail และ `Open {areaLabel}` เพื่อไปยังหน้าที่เป็นเจ้าของ

พื้นที่ที่ตรวจ: `Production records`, `Cpk & Master Specs`, `Programs`, `Gate sign-off`, `Tasks`, `Customer feedback`, `Product Master` ตัวอย่างกฎ: production row ไม่ถูกต้อง, model ไม่ได้ register, spec/task/dossier ไร้เจ้าของ, ขาด matrix หรือ owner, plan เป็นศูนย์, claim ไม่มี FACA number, Cpk ชี้ไป spec ที่หาย, แหล่งข้อมูลเก่าเกิน 30 วัน และวันที่อยู่ในอนาคต ใช้ลิงก์ `Fix data` จาก `My Actions` หรือ KPI tile เพื่อมาที่หน้านี้ ควรแก้ที่ต้นทางแล้วกลับมาตรวจอีกครั้ง

### 5.14 MIH Risk & Capacity
ชื่อหน้า: *MIH Risk & Capacity Forecast (Predicted Slip, Drivers & Owner Load)*  
การ์ดสรุป: `MIH lines`, `At risk`, `Average predicted slip`, `Owners over capacity` ตาราง `Predicted MIH by line` แสดง `MIH line`, `Plan MIH`, `Predicted MIH`, `Slip`, `Risk`, `Drivers`, `Build`, `Next gate` และ `Actions` (`Gates` / `Tasks` / `Timeline`) ส่วน `Capacity forecast` ด้านล่างแสดงสถานะ over/tight/free

**กฎการคำนวณ:** ไม่นับ PBR; driver คือ `N gate(s) past plan`, `N task(s) late`, `Build behind the window`, `N gate(s) left` (จำกัด 45/10/30/30 วัน) และข้าม stage ที่เกิน 120 วัน ความเสี่ยง `Blocked` หรือ slip ≥ 14 วัน = high, `At Risk` หรือ slip ≥ 3 วัน = medium, ไม่มี plan date = unknown ภาระ owner คาดว่าจัดการได้ 8 รายการ/สัปดาห์ใน 4 สัปดาห์ โดยนับงานเปิดบวกกับลายเซ็น gate ที่ค้าง

**วิธีใช้:** ดูสายที่ slip สูง → เปิด `Gates`/`Tasks`/`Timeline` เพื่อหาต้นทาง → กลับมาที่ `My Actions` เพื่อสั่งการ

### 5.15 Team & Workload
ชื่อหน้า: *Team Members, Product Assignment & Workload*  
KPI: `Team Members`, `Programs Covered`, `Open Workload`, `Email on File` workload คืองานที่เปิดอยู่ของคนนั้นบวกกับลายเซ็น gate ที่ค้าง

- เฉพาะ owner ของสเปรดชีตกด `Add addresses` ได้ ใส่บรรทัด “Name, email” แล้ว `Apply addresses`
- งานที่ไม่มีคนรับจะอยู่ใน `Unassigned work` → `Assign to…`
- มี `Add member`, ค้นหา และ filter ตาม role/product
- คลิกตัวเลขเพื่อเปิด `Open tasks` หรือ `Signatures owed`; คลิกสมาชิกเพื่อเปิด `TeamWorkloadDrawer`

### 5.16 Reports & Snapshots
ชื่อหน้า: *Executive KPI Report & Snapshot Analysis*  
`Report setup` มี `Select all`, `Clear`, `From`, `To` และ preset `TODAY`, `WTD`, `MTD`, `YTD`, `FY YTD`, `FY{fiscalYear}`, `Last 90 days`, `Last 12 months` ค่าเริ่มต้นคือปีงบประมาณปัจจุบัน (ขึ้นปีใหม่ในวันที่ 1 เมษายน) ถ้ากำหนด From หลัง To ระบบจะสลับลำดับให้เอง

KPI หลักพร้อมเป้าหมาย: `First Pass Yield (FPY)` 98%, `Final Yield (FY)` 99.5%, `Line Efficiency` 90%, `Customer Claims` 5 เรื่อง, `Annual Cost Saving` 10 ล้านบาท, `Shipment to MIH Achieved` 100% แต่ละตัวเทียบกับช่วงก่อนหน้า

`Snapshot visualization & analysis` แสดง actual, target, profile และสถานะ `No data` / `On target` / `Off target` `Scope deep dive` แสดง family mix, การเคลื่อนไหวเทียบช่วงก่อน, fallout Pareto, downtime, claims และ `Deep analysis summary` `Executive summary` สรุปประเด็นสำคัญและ watch list

กด `Export report (3 pages)` เพื่อดาวน์โหลดไฟล์ `FFM-KPI-Report_<from>_to_<to>.html` **หมายเหตุ: หน้านี้ไม่มี export CSV** (CSV มีในหน้า Cpk, Cost และ Feedback)

### 5.17 Settings
ชื่อหน้า: *Application Settings & Data Tools*
- ข้อมูลระบบ: Web app, Version, Build, Data source, **Signed in as**, Sheet revision, Last saved
- `Scope defaults` — `All portfolios / NPI only / MP only` จะมีผล session ถัดไป
- `Gate approval matrix` — สองช่องสำหรับ roster ของแต่ละ gate ปล่อยว่างเพื่อใช้ค่าเริ่มต้น Engineering Manager + QA Manager; การเปลี่ยนจะแก้เฉพาะช่องที่ยังไม่เซ็น
- `Data & maintenance` — `Save now`, `Reload` (ทิ้งการแก้ไขที่ยังไม่บันทึก), `Open history`, `Open change history`
- `Theme` — `Switch to light/dark`

ถ้าไม่ใช่ owner ของสเปรดชีต จะเห็นข้อความ **“Read-only: these settings are shared by everyone…”**

---

## 6. เวิร์กโฟลว์แนะนำ

**ทุกเช้า (ทุกบทบาท):** เปิด `My Actions` → เลือก Owner ของตัวเอง → จัดการ `Owed signature`, `Blocked gate`, `Overdue task` ก่อน

**NPI engineer:** `Program Setup & Products` → `Add Product` หรือ `Edit Product` → `Initialize Program` → `Build Plan & Status` (เพิ่ม Config/Side) → `Tasks & AIL` → `Build Timeline` → `Gate Sign-Off` (แนบหลักฐานใน Drive + ให้แต่ละบทบาทเซ็น) → ตรวจ `Sign-off Ledger`

**Approver:** `My Actions` → `Owed signature` → `Gate Sign-Off` → ติ๊ก exit criteria → เซ็นด้วย decision ของตัวเอง → ตรวจ `Sign-off Ledger`

**ผู้บริหาร:** `Program Overview` → `Reports & Snapshots` เลือก FY YTD → ดู `Customer Feedback` และ `Projects & Cost Saving`

---

## 7. สิทธิ์และความรับผิดชอบ

- **Owner ของสเปรดชีต:** เปลี่ยน settings, roster, products และโปรแกรมได้ทั้งหมด
- **ผู้ใช้ทั่วไป:** ต้องมีชื่อใน roster ตรงกับอีเมล Google และต้องเป็นเจ้าของ model นั้นผ่าน roster products หรือ PL/PE ใน Product Master จึงแก้โปรแกรม/ product ได้
- **ลายเซ็น:** แก้หรือลบลายเซ็นของผู้อื่นไม่ได้ การบันทึกที่ไม่มีตัวตนจะถูกปฏิเสธ
- **สเปรดชีต:** ต้องได้รับแชร์เป็น Editor จาก owner มิฉะนั้นแอปเปิดข้อมูลไม่ได้

---

## 8. เมนูใน Google Sheet (เมื่อเปิดสเปรดชีตโดยตรง)

เมนู **FFM NPI Ops** มี:
- `Open Web Application`
- `Refresh Mirror Tabs…`
- `Verify / Setup Database Tabs`
- `Protect Managed Tabs (owner)`
- `Daily State Backup` → `Install / repair the daily trigger`, `Back up now`, `Backup status`

แท็บ `_FFM_STATE_STORE`, `_FFM_RECORD_HISTORY`, `AuditLog`, `SignOffLog` เป็นของแอป อย่าแก้ด้วยมือ (มี warning protection) แท็บ mirror ถูก rebuild จาก state จริง

---

## 9. คำศัพท์

| คำ | ความหมาย |
|---|---|
| Program | โปรแกรม NPI หนึ่งรายการ (model + phase + config/side) |
| Gate | ขั้นตอนอนุมัติ G1–G9 |
| Config / Side | รุ่นการประกอบและด้านของ fan (LHS/RHS) |
| AIL | Action Item List รายการงานที่ต้องตาม |
| MIH | Material In-House การรับวัตถุจาก FATP |
| FPY / FY | First Pass Yield / Final Yield |
| Cpk | Process Capability Index ค่าความสามารถของกระบวนการ |
| Provisional limits | ขีดจำกัดชั่วคราวที่ยังใช้ตัดสิน Cpk ไม่ได้ |
| Mirror tab | แท็บสรุปที่สร้างจาก state store |
| SignOffLog | บันทึกการตัดสินใจ gate แบบเพิ่มเติมเท่านั้น |

---

## 10. แก้ปัญหาที่พบบ่อย

| อาการ | สาเหตุ/วิธีแก้ |
|---|---|
| ขึ้น `Sign-in required` | ใช้บัญชีนอกโดเมน หรือไม่ได้ให้สิทธิ์อีเมล ลงชื่อใหม่ด้วย @minebea.co.th แล้ว reload |
| เปิดแล้วขึ้น error opening Sheet | ขอ owner แชร์สเปรดชีตเป็น Editor |
| บันทึกแล้วข้อมูลของอีกคนหาย | ถ้ามีคนบันทึกก่อน ระบบจะใช้ข้อมูลใน browser นี้ทับโดยอัตโนมัติ ให้กด **Reload** ก่อนแก้ถ้าต้องการรับข้อมูลล่าสุด |
| ตัวเลขใน mirror tab เก่า | เปิด Sheet → `FFM NPI Ops` → `Refresh Mirror Tabs…` หรือบันทึกแบบ manual |
| มีแถวหายหลังโหลด | อ่าน toast เตือนชื่อแถวที่ถูกปฏิเสธ จากนั้นแก้ข้อมูลต้นทาง |
| กด Restore ไม่ได้ | กำลังซิงก์อยู่ ให้รอให้เสร็จก่อน |
| สี/theme ไม่ตรงกับระบบ | theme จำต่อ browser ให้ใช้ปุ่มสลับใน header หรือ Settings |

---

*คู่มือนี้เขียนจากโค้ดของแอป เวอร์ชันที่ record ไว้ใน `PRODUCT.md` และพฤติกรรมของ UI ณ ปัจจุบัน หากหน้าจอเปลี่ยน ควรปรับปรุงไฟล์นี้ให้ตรงกัน*
