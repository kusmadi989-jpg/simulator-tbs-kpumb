# Kandidat sinkronisasi harga final
- Branch sinkron-harga-spb; tidak diterbitkan ke main atau produksi.
- Simulator lama bekerja offline; bagian penerbitan menggunakan login Super Admin yang sama dan endpoint RPC publish_price_period. Token hanya di memori sesi; password tidak disimpan, hanya publishable key, tidak ada service role.
- Periode eksplisit WIB, blok periode historis/bertumpang tindih dan periode dengan SPB verified. Mapping keempat kategori dengan mode deduct/add, harga swadaya pabrik harus sama.
- Optimistic lock p_previous; ID p_id stabil dengan pending non-kredensial. Readback wajib cocok sebelum menampilkan berhasil; retry tidak mengubah ID. Tidak mengubah harga pada SPB lama.
- Uji Node VM: 8 kelompok skenario LULUS (mock jaringan seluruhnya). Uji browser lokal gagal memulai executable Chromium yang tidak tersedia; workflow branch menguji UI dengan jaringan produksi seluruhnya dicegat/mocked. Jangan mengklaim koneksi Auth/RPC ujung-ke-ujung produksi sampai uji pemilik.
- Sebelum rilis, review hasil CI, kontrol keamanan, pastikan GitHub Pages main yang benar, persetujuan rilis dari pemilik; hanya uji produksi menggunakan harga resmi yang disetujui beserta tanggal awal/akhir, bukan harga simulasi.
