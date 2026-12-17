/**
 * Backend Google Apps Script (Web App API)
 * Instrumen Pemantauan Progres Penyelesaian Bantuan Pemerintah
 * Sarana Keterampilan Menulis SD Tahun 2026
 *
 * Struktur Sheet1 (1 tabel terpadu per sekolah sasaran):
 *   A: NPSN
 *   B: Nama Sekolah
 *   C: Kecamatan
 *   D: Status Pengisian         ("Sudah Mengisi")
 *   E: Waktu Pengiriman
 *   F: Nama Pengisi
 *   G: Jabatan
 *   H: No. WhatsApp
 *   I: Status Belanja SIPLah
 *   J: Status Penerimaan Barang
 *   K: Status Pembayaran
 *   L: Kendala Saat Ini
 *   M: Pertanyaan untuk Sesi Diskusi
 *
 * Cara pasang:
 * 1. Buka Google Sheets Anda -> menu Ekstensi (Extensions) -> Apps Script.
 * 2. Hapus seluruh isi Code.gs bawaan, lalu tempel seluruh kode ini & simpan (Ctrl+S).
 * 3. Klik Terapkan (Deploy) -> Deployment baru (New deployment) -> Aplikasi web (Web app):
 *    - Jalankan sebagai (Execute as): Saya (Me)
 *    - Yang memiliki akses (Who has access): Siapa saja (Anyone)
 * 4. Salin URL Web App (/exec) ke file `config.js` pada repository GitHub Pages Anda.
 */

// ID Google Sheets utama Anda (otomatis fallback ke ActiveSpreadsheet bila kosong)
const SPREADSHEET_ID = "1cLNi-N2Mo_V5Dscsmngzq0eP_Ny-tFzaX6jxRsQzlYg";

const SHEET_DATA = "Sheet1";
const SHEET_REKAP = "Rekap";
const TIMEZONE = "Asia/Jakarta";

const DATA_HEADERS = [
  "NPSN",
  "Nama Sekolah",
  "Kecamatan",
  "Status Pengisian",
  "Waktu Pengiriman",
  "Nama Pengisi",
  "Jabatan",
  "No. WhatsApp",
  "Status Belanja SIPLah",
  "Status Penerimaan Barang",
  "Status Pembayaran",
  "Kendala Saat Ini",
  "Pertanyaan untuk Sesi Diskusi"
];

const STATUS_SUDAH_MENGISI = "Sudah Mengisi";

// Indeks kolom (0-based) pada Sheet1
const COL = {
  NPSN: 0,              // A
  NAMA_SEKOLAH: 1,      // B
  KECAMATAN: 2,         // C
  STATUS_PENGISIAN: 3,  // D
  WAKTU: 4,             // E
  NAMA_PENGISI: 5,      // F
  JABATAN: 6,           // G
  NO_WA: 7,             // H
  STATUS_BELANJA: 8,    // I
  STATUS_BARANG: 9,     // J
  STATUS_BAYAR: 10,     // K
  KENDALA: 11,          // L
  URAIAN: 12            // M
};

// ============================================================
// MENU KUSTOM DI GOOGLE SHEETS
// ============================================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("SiMenulis 2026")
    .addItem("1. Cek Kesiapan & Progres Data", "cekKesiapanData")
    .addItem("2. Buat / Perbarui Sheet Rekap", "buatSheetRekap")
    .addToUi();
}

// ============================================================
// ENDPOINT HTTP WEB APP (UNTUK FRONTEND GITHUB PAGES)
// ============================================================
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || "ping").trim();

    if (action === "ping") {
      return jsonResponse_({
        ok: true,
        status: "ready",
        service: "Instrumen Pemantauan SiMenulis SD 2026",
        waktu: formatWaktuWIB_()
      });
    }

    if (action === "cekNpsn") {
      return jsonResponse_(cekNpsn(params.npsn));
    }

    if (action === "getDashboard") {
      return jsonResponse_(getDashboard());
    }

    return jsonResponse_({
      ok: false,
      error: "Parameter action tidak dikenali."
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  try {
    const body = parsePostBody_(e);
    const action = String(body.action || "simpanData").trim();

    if (action === "cekNpsn") {
      return jsonResponse_(cekNpsn(body.npsn));
    }

    if (action === "simpanData") {
      return jsonResponse_(simpanData(body));
    }

    return jsonResponse_({
      ok: false,
      error: "Action POST tidak dikenali."
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

// ============================================================
// LOGIKA INTI: CEK NPSN & SIMPAN DATA IN-PLACE (ANTI-DUPLIKAT)
// ============================================================
function cekNpsn(rawNpsn) {
  const npsn = normalizeNpsn_(rawNpsn);
  if (!/^\d{8}$/.test(npsn)) {
    return {
      ok: false,
      found: false,
      error: "Format NPSN harus 8 digit angka."
    };
  }

  const sheet = getDataSheet_();
  const record = findSchoolRow_(sheet, npsn);
  if (!record) {
    return {
      ok: true,
      found: false
    };
  }

  return {
    ok: true,
    found: true,
    alreadySubmitted: record.alreadySubmitted,
    namaSekolah: record.namaSekolah,
    kecamatan: record.kecamatan,
    submittedInfo: record.submittedInfo
  };
}

function simpanData(payload) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Data yang dikirim tidak valid." };
  }

  const npsn = normalizeNpsn_(payload.npsn);
  if (!/^\d{8}$/.test(npsn)) {
    return { ok: false, error: "Format NPSN tidak valid (harus 8 digit angka)." };
  }

  const namaPengisi = String(payload.namaPengisi || "").trim();
  const jabatan = String(payload.jabatan || "").trim();
  const noWaRaw = String(payload.noWa || "").trim();
  const noWaDigits = noWaRaw.replace(/\D/g, "");
  const statusBelanja = String(payload.statusBelanja || "").trim();
  const statusBarang = String(payload.statusBarang || "").trim();
  const statusPembayaran = String(payload.statusPembayaran || "").trim();
  const kendala = String(payload.kendala || "").trim();
  const pertanyaan = String(payload.pertanyaan || payload.uraianKendala || "").trim() || "-";

  if (!namaPengisi) {
    return { ok: false, error: "Nama pengisi wajib diisi." };
  }
  if (!(noWaDigits.length >= 10 && noWaDigits.length <= 15)) {
    return { ok: false, error: "Nomor WhatsApp tidak valid (10–15 digit angka)." };
  }
  if (!jabatan || !statusBelanja || !statusBarang || !statusPembayaran || !kendala) {
    return { ok: false, error: "Masih ada kolom wajib yang belum diisi." };
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (_lockErr) {
    return {
      ok: false,
      error: "Server sedang sibuk memproses kiriman sekolah lain. Silakan klik Kirim Data kembali."
    };
  }

  try {
    const sheet = getDataSheet_();
    const record = findSchoolRow_(sheet, npsn);
    if (!record) {
      return {
        ok: false,
        error: "NPSN tidak terdaftar dalam daftar sasaran bantuan."
      };
    }

    if (record.alreadySubmitted) {
      return {
        ok: false,
        duplicate: true,
        namaSekolah: record.namaSekolah,
        kecamatan: record.kecamatan,
        submittedInfo: record.submittedInfo
      };
    }

    const waktu = formatWaktuWIB_();
    // Hanya menulis kolom D..M (10 kolom) pada baris sekolah yang cocok; kolom A..C tetap utuh
    const updateValues = [
      STATUS_SUDAH_MENGISI,
      waktu,
      sanitizeCellText_(namaPengisi),
      sanitizeCellText_(jabatan),
      sanitizeCellText_(noWaRaw),
      sanitizeCellText_(statusBelanja),
      sanitizeCellText_(statusBarang),
      sanitizeCellText_(statusPembayaran),
      sanitizeCellText_(kendala),
      sanitizeCellText_(pertanyaan)
    ];

    // Format teks pada kolom E (Waktu) & H (No. WhatsApp) agar angka 0 di depan tidak hilang
    sheet.getRange(record.rowNumber, COL.WAKTU + 1).setNumberFormat("@");
    sheet.getRange(record.rowNumber, COL.NO_WA + 1).setNumberFormat("@");
    sheet.getRange(record.rowNumber, COL.STATUS_PENGISIAN + 1, 1, updateValues.length)
      .setValues([updateValues]);
    SpreadsheetApp.flush();

    return {
      ok: true,
      namaSekolah: record.namaSekolah,
      kecamatan: record.kecamatan,
      waktu: waktu
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// DATA DASHBOARD REKAPITULASI (READ-ONLY, TANPA NO. WA PUBLIK)
// ============================================================
function getDashboard() {
  const sheet = getDataSheet_();
  const lastRow = sheet.getLastRow();
  const schools = [];
  let sudahMengisi = 0;

  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, DATA_HEADERS.length).getDisplayValues();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const npsn = normalizeNpsn_(r[COL.NPSN]);
      const namaSekolah = String(r[COL.NAMA_SEKOLAH] || "").trim();
      const kecamatan = String(r[COL.KECAMATAN] || "").trim();
      if (!npsn && !namaSekolah) continue;

      const submitted = isRowSubmitted_(r);
      if (submitted) sudahMengisi++;

      const pertanyaanRaw = String(r[COL.URAIAN] || "").trim();

      schools.push({
        npsn: npsn,
        namaSekolah: namaSekolah,
        kecamatan: kecamatan,
        sudahMengisi: submitted,
        waktu: submitted ? String(r[COL.WAKTU] || "").trim() : "",
        namaPengisi: submitted ? String(r[COL.NAMA_PENGISI] || "").trim() : "",
        jabatan: submitted ? String(r[COL.JABATAN] || "").trim() : "",
        statusBelanja: submitted ? String(r[COL.STATUS_BELANJA] || "").trim() : "",
        statusBarang: submitted ? String(r[COL.STATUS_BARANG] || "").trim() : "",
        statusPembayaran: submitted ? String(r[COL.STATUS_BAYAR] || "").trim() : "",
        kendala: submitted ? String(r[COL.KENDALA] || "").trim() : "",
        pertanyaan: submitted && pertanyaanRaw !== "-" ? pertanyaanRaw : ""
      });
    }
  }

  const totalSekolah = schools.length;
  return {
    ok: true,
    updatedAt: formatWaktuWIB_(),
    summary: {
      totalSekolah: totalSekolah,
      sudahMengisi: sudahMengisi,
      belumMengisi: Math.max(0, totalSekolah - sudahMengisi)
    },
    schools: schools
  };
}

// ============================================================
// UTILITAS MENU: CEK KESIAPAN DATA & SHEET REKAP OTOMATIS
// ============================================================
function cekKesiapanData() {
  const sheet = getDataSheet_();
  const lastRow = sheet.getLastRow();
  const seen = {};
  let validCount = 0;
  let invalidCount = 0;
  let duplicateNpsnCount = 0;
  let submittedCount = 0;

  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 7).getDisplayValues();
    rows.forEach(function (r) {
      const npsn = normalizeNpsn_(r[COL.NPSN]);
      const nama = String(r[COL.NAMA_SEKOLAH] || "").trim();
      const kec = String(r[COL.KECAMATAN] || "").trim();
      if (!npsn && !nama && !kec) return;

      if (!/^\d{8}$/.test(npsn) || !nama || !kec) {
        invalidCount++;
        return;
      }
      if (seen[npsn]) {
        duplicateNpsnCount++;
      } else {
        seen[npsn] = true;
        validCount++;
      }

      if (isRowSubmitted_(r)) {
        submittedCount++;
      }
    });
  }

  const lines = [
    "Sheet aktif: " + sheet.getName(),
    "Total sekolah sasaran valid: " + validCount,
    "Sudah mengisi: " + submittedCount,
    "Belum mengisi: " + Math.max(0, validCount - submittedCount)
  ];

  if (invalidCount > 0) {
    lines.push("\n⚠ Ada " + invalidCount + " baris tidak lengkap / NPSN bukan 8 digit.");
  }
  if (duplicateNpsnCount > 0) {
    lines.push("⚠ Ada " + duplicateNpsnCount + " NPSN duplikat.");
  }
  if (invalidCount === 0 && duplicateNpsnCount === 0 && validCount > 0) {
    lines.push("\n✓ Data sasaran bersih dan siap digunakan.");
  }

  notifyUser_("Cek Kesiapan & Progres SiMenulis 2026", lines.join("\n"));
}

function buatSheetRekap() {
  const ss = getSpreadsheet_();
  const dataSheetName = getDataSheet_().getName();
  const ref = "'" + dataSheetName.replace(/'/g, "''") + "'";

  let sheet = ss.getSheetByName(SHEET_REKAP);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_REKAP);
  } else {
    sheet.clear();
  }

  const rows = [
    ["REKAP PEMANTAUAN PROGRES SIMENULIS SD TAHUN 2026", "", ""],
    ["Diperbarui otomatis dari sheet " + dataSheetName, "", ""],
    ["", "", ""],
    ["RINGKASAN PENGISIAN", "Jumlah", "Persentase"],
    ["Total Sekolah Sasaran", "=COUNTA(" + ref + "!A2:A)", ""],
    ["Sudah Mengisi", '=COUNTIF(' + ref + '!D2:D,"' + STATUS_SUDAH_MENGISI + '")', "=IF(B5>0,B6/B5,0)"],
    ["Belum Mengisi", "=MAX(0,B5-B6)", "=IF(B5>0,B7/B5,0)"],
    ["", "", ""],
    ["STATUS BELANJA MELALUI SIPLAH", "Jumlah", "Persentase"],
    ["Sudah belanja di SIPLah", "=COUNTIF(" + ref + "!$I$2:$I,A10)", "=IF($B$6>0,B10/$B$6,0)"],
    ["Masih proses pemilihan/pemesanan di SIPLah", "=COUNTIF(" + ref + "!$I$2:$I,A11)", "=IF($B$6>0,B11/$B$6,0)"],
    ["Belum melakukan belanja di SIPLah", "=COUNTIF(" + ref + "!$I$2:$I,A12)", "=IF($B$6>0,B12/$B$6,0)"],
    ["", "", ""],
    ["STATUS PENERIMAAN BARANG", "Jumlah", "Persentase"],
    ["Sudah diterima", "=COUNTIF(" + ref + "!$J$2:$J,A15)", "=IF($B$6>0,B15/$B$6,0)"],
    ["Masih proses pengiriman", "=COUNTIF(" + ref + "!$J$2:$J,A16)", "=IF($B$6>0,B16/$B$6,0)"],
    ["Belum dikirim / Belum belanja", "=COUNTIF(" + ref + "!$J$2:$J,A17)", "=IF($B$6>0,B17/$B$6,0)"],
    ["", "", ""],
    ["STATUS PEMBAYARAN KE PENYEDIA", "Jumlah", "Persentase"],
    ["Sudah melakukan pembayaran", "=COUNTIF(" + ref + "!$K$2:$K,A20)", "=IF($B$6>0,B20/$B$6,0)"],
    ["Belum melakukan pembayaran", "=COUNTIF(" + ref + "!$K$2:$K,A21)", "=IF($B$6>0,B21/$B$6,0)"],
    ["", "", ""],
    ["KENDALA UTAMA YANG DIHADAPI", "Jumlah Sekolah", "Persentase"],
    ["Tidak ada kendala (sudah tuntas)", "=COUNTIF(" + ref + "!$L$2:$L,A24)", "=IF($B$6>0,B24/$B$6,0)"],
    ["Kepala Sekolah/Bendahara belum menerima email/SMS aktivasi VA BSI", "=COUNTIF(" + ref + "!$L$2:$L,A25)", "=IF($B$6>0,B25/$B$6,0)"],
    ["Salah email/HP Kepala Sekolah/Bendahara", "=COUNTIF(" + ref + "!$L$2:$L,A26)", "=IF($B$6>0,B26/$B$6,0)"],
    ["Kendala pemesanan/penyedia di SIPLah", "=COUNTIF(" + ref + "!$L$2:$L,A27)", "=IF($B$6>0,B27/$B$6,0)"],
    ["Barang belum tiba", "=COUNTIF(" + ref + "!$L$2:$L,A28)", "=IF($B$6>0,B28/$B$6,0)"],
    ["Lainnya", '=COUNTIF(' + ref + '!$L$2:$L,"Lainnya:*")', "=IF($B$6>0,B29/$B$6,0)"]
  ];

  sheet.getRange(1, 1, rows.length, 3).setValues(rows);

  sheet.getRange("A1:C1").merge()
    .setBackground("#1E3A5F")
    .setFontColor("#FFFFFF")
    .setFontWeight("bold")
    .setFontSize(13)
    .setVerticalAlignment("middle");
  sheet.setRowHeight(1, 34);

  sheet.getRange("A2:C2").merge()
    .setFontColor("#64748B")
    .setFontStyle("italic")
    .setFontSize(10);

  [4, 9, 14, 19, 23].forEach(function (r) {
    sheet.getRange(r, 1, 1, 3)
      .setBackground("#DAEEF3")
      .setFontColor("#1E3A5F")
      .setFontWeight("bold");
  });

  sheet.getRange("B5:B29").setHorizontalAlignment("center").setNumberFormat("#,##0");
  sheet.getRange("C5:C29").setHorizontalAlignment("center").setNumberFormat("0.0%");
  sheet.setColumnWidth(1, 460);
  sheet.setColumnWidth(2, 130);
  sheet.setColumnWidth(3, 120);

  notifyUser_("Sheet Rekap Siap", "Sheet '" + SHEET_REKAP + "' berhasil dibuat dan terhubung otomatis ke '" + dataSheetName + "'.");
}

// ============================================================
// FUNGSI HELPER INTERNAL
// ============================================================
function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }
  if (SPREADSHEET_ID && String(SPREADSHEET_ID).trim()) {
    return SpreadsheetApp.openById(String(SPREADSHEET_ID).trim());
  }
  throw new Error(
    "Spreadsheet tidak ditemukan. Pastikan SPREADSHEET_ID diisi atau buka Apps Script dari dalam Google Sheets."
  );
}

function getDataSheet_() {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(SHEET_DATA) || ss.getSheets()[0];
  if (!sheet) {
    throw new Error("Sheet data '" + SHEET_DATA + "' tidak ditemukan.");
  }
  return sheet;
}

function isRowSubmitted_(row) {
  const status = String(row[COL.STATUS_PENGISIAN] || "").trim();
  const waktu = String(row[COL.WAKTU] || "").trim();
  const namaPengisi = String(row[COL.NAMA_PENGISI] || "").trim();
  return Boolean(status || waktu || namaPengisi);
}

function findSchoolRow_(sheet, targetNpsn) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  // Baca kolom A..G (NPSN, Nama Sekolah, Kecamatan, Status Pengisian, Waktu, Nama Pengisi, Jabatan)
  const values = sheet.getRange(2, 1, lastRow - 1, 7).getDisplayValues();
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const npsn = normalizeNpsn_(row[COL.NPSN]);
    if (npsn === targetNpsn) {
      const submitted = isRowSubmitted_(row);
      return {
        rowNumber: i + 2,
        npsn: npsn,
        namaSekolah: String(row[COL.NAMA_SEKOLAH] || "").trim(),
        kecamatan: String(row[COL.KECAMATAN] || "").trim(),
        alreadySubmitted: submitted,
        submittedInfo: submitted
          ? {
              waktu: String(row[COL.WAKTU] || "-").trim(),
              namaPengisi: String(row[COL.NAMA_PENGISI] || "-").trim(),
              jabatan: String(row[COL.JABATAN] || "-").trim()
            }
          : null
      };
    }
  }
  return null;
}

function parsePostBody_(e) {
  if (e && e.postData && e.postData.contents) {
    const raw = String(e.postData.contents).trim();
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (_jsonErr) {
        // Fallback ke e.parameter bila bukan JSON
      }
    }
  }
  return (e && e.parameter) || {};
}

function normalizeNpsn_(val) {
  return String(val == null ? "" : val).replace(/\D/g, "");
}

function sanitizeCellText_(val) {
  const str = String(val == null ? "" : val).trim();
  if (!str || str === "-") return str || "-";
  // Cegah formula injection atau konversi tanda + / - / = oleh Google Sheets
  if (/^[=+\-@]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function formatWaktuWIB_() {
  const now = new Date();
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const parts = Utilities.formatDate(now, TIMEZONE, "dd-MM-yyyy-HH-mm").split("-");
  const tgl = parts[0];
  const bln = bulan[parseInt(parts[1], 10) - 1] || parts[1];
  const thn = parts[2];
  const jam = parts[3];
  const mnt = parts[4];
  return tgl + " " + bln + " " + thn + ", " + jam + "." + mnt + " WIB";
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function notifyUser_(title, message) {
  try {
    SpreadsheetApp.getUi().alert(title, message, SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (_headlessErr) {
    Logger.log(title + "\n" + message);
  }
}
