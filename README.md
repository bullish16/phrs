# 🤖 FaroSwap Automated Bot — Pharos Atlantic Testnet

Bot otomatis untuk melakukan swap dan menambah likuiditas di FaroSwap (DODO) pada jaringan Pharos Atlantic Testnet.

## ✨ Fitur

- **Fully Automatic** — Jalankan sekali, bot akan mengeksekusi semua transaksi tanpa interaksi pengguna
- **Phase 1: 20 Swap** — Menukar PHRS ke USDT, USDC, WBTC, WETH (masing-masing 5x)
- **Phase 2: 20 Add Liquidity** — Menambah likuiditas ke pool WPHRS-USDT, WPHRS-WBTC, WPHRS-USDC, WPHRS-WETH
- **Error Handling** — Jika satu transaksi gagal, bot tetap lanjut ke transaksi berikutnya
- **Summary Report** — Laporan lengkap di akhir (sukses/gagal, gas terpakai, link explorer)

## 📋 Prasyarat

- Node.js v18+
- npm
- Private key wallet dengan saldo PHRS di Pharos Atlantic Testnet (minimal ~30 PHRS)

## 🚀 Cara Pakai

### 1. Install Dependencies

```bash
cd pharos-faroswap-bot
npm install
```

### 2. Konfigurasi

Salin file `.env.example` ke `.env` dan isi private key:

```bash
cp .env.example .env
```

Edit `.env`:
```
PRIVATE_KEY=your_private_key_here
```

⚠️ **PENTING:** Jangan pernah bagikan private key Anda! Gunakan wallet khusus testnet.

### 3. Jalankan Bot

```bash
npm run start
```

Bot akan otomatis:
1. Menampilkan alamat wallet dan saldo PHRS
2. Menjalankan 20 swap (Phase 1)
3. Menjalankan 20 operasi add liquidity (Phase 2)
4. Menampilkan laporan akhir

## 🔧 Konfigurasi Lanjutan

Edit `src/config.ts` untuk mengubah:
- `SWAP_AMOUNT_PHRS` — Jumlah PHRS per swap (default: 1)
- `SWAP_DELAY_MS` — Jeda antar transaksi dalam milidetik (default: 3000)
- `SWAPS_PER_TOKEN` — Jumlah swap per pasangan token (default: 5)
- `SLIPPAGE` — Slippage tolerance dalam persen (default: 1)

## 📊 Info Jaringan

| Parameter | Nilai |
|-----------|-------|
| Chain | Pharos Atlantic Testnet |
| Chain ID | 688689 |
| RPC | https://atlantic.dplabs-internal.com |
| Explorer | https://atlantic.pharosscan.xyz/ |

## 🪙 Token yang Didukung

| Token | Alamat | Desimal |
|-------|--------|---------|
| PHRS (native) | 0xEeee...eEEeE | 18 |
| WPHRS | 0x8388...9471 | 18 |
| USDC | 0xE0BE...4ec8 | 6 |
| USDT | 0xE7E8...82d5 | 6 |
| WBTC | 0x0c64...ccD5 | 18 |
| WETH | 0x7d21...ccD5 | 18 |

## ⚠️ Peringatan

- Bot ini untuk **testnet saja**. Jangan gunakan di mainnet!
- Pastikan wallet memiliki cukup PHRS untuk gas dan swap
- Setiap swap menggunakan 1 PHRS, total ~30 PHRS direkomendasikan
- Jika API DODO tidak tersedia, beberapa transaksi mungkin gagal

## 📁 Struktur Project

```
pharos-faroswap-bot/
├── src/
│   ├── index.ts      # Bot utama (entry point)
│   └── config.ts     # Konstanta dan konfigurasi
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```

## 🔍 Troubleshooting

- **"PRIVATE_KEY not found"** — Pastikan file `.env` ada dan berisi private key
- **"Low balance"** — Dapatkan PHRS testnet dari faucet Pharos
- **Swap gagal** — Mungkin likuiditas pool rendah, bot akan lanjut ke transaksi berikutnya
- **Rate limit** — Bot otomatis retry dengan delay jika kena rate limit API DODO
