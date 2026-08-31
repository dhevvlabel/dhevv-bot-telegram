require('dotenv').config();
const { Bot, InlineKeyboard } = require('grammy');
const { createClient } = require('@supabase/supabase-js');

// Inisialisasi Supabase Client & Bot Telegram
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
const bot = new Bot(process.env.TELEGRAM_BOT_TOKEN);

// 1. Perintah /start -> Tampilkan Daftar Kategori dari Supabase
bot.command('start', async (ctx) => {
  const { data: categories, error } = await supabase
    .from('products')
    .select('category');

  if (error || !categories) {
    return ctx.reply('Aduh, maaf ya. Lagi gagal mengambil data produk dari server.');
  }

  // Filter kategori unik (menghilangkan duplikat)
  const uniqueCategories = [...new Set(categories.map(item => item.category))];

  const keyboard = new InlineKeyboard();
  uniqueCategories.forEach((cat) => {
    keyboard.text(`📁 ${cat}`, `cat_${cat}`).row();
  });

  await ctx.reply(`Selamat datang di Dhevv Premium Store! 🚀\n\nSilakan pilih kategori produk yang kamu cari di bawah ini:`, {
    reply_markup: keyboard,
  });
});

// 2. Pilih Kategori -> Tampilkan Daftar Aplikasi dalam Kategori Tersebut
bot.callbackQuery(/^cat_(.+)$/, async (ctx) => {
  const selectedCat = ctx.match[1];
  
  const { data: apps, error } = await supabase
    .from('products')
    .select('id, app_name')
    .eq('category', selectedCat);

  if (error || !apps) return ctx.answerCallbackQuery('Terjadi kesalahan data.');

  const keyboard = new InlineKeyboard();
  apps.forEach((app) => {
    keyboard.text(`📱 ${app.app_name}`, `app_${app.id}`).row();
  });
  keyboard.text('⬅️ Kembali ke Kategori', 'back_to_categories').row();

  await ctx.editMessageText(`Kategori: *${selectedCat}*\nPilih aplikasi yang kamu inginkan:`, {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery();
});

// 3. Navigasi Kembali ke Kategori Utama
bot.callbackQuery('back_to_categories', async (ctx) => {
  const { data: categories } = await supabase.from('products').select('category');
  const uniqueCategories = [...new Set(categories.map(item => item.category))];

  const keyboard = new InlineKeyboard();
  uniqueCategories.forEach((cat) => {
    keyboard.text(`📁 ${cat}`, `cat_${cat}`).row();
  });

  await ctx.editMessageText(`Selamat datang di Dhevv Premium Store! 🚀\n\nSilakan pilih kategori produk yang kamu cari:`, {
    reply_markup: keyboard,
  });
  await ctx.answerCallbackQuery();
});

// 4. Pilih Aplikasi -> Tampilkan Detail Varian & Harganya
bot.callbackQuery(/^app_(.+)$/, async (ctx) => {
  const appId = ctx.match[1];

  const { data: product, error } = await supabase
    .from('products')
    .select('*')
    .eq('id', appId)
    .single();

  if (error || !product) return ctx.answerCallbackQuery('Produk tidak ditemukan.');

  let caption = `*${product.app_name}*\n`;
  caption += `Kategori: ${product.category}\n\n`;
  caption += `*Pilihan Varian & Harga:*\n`;

  const keyboard = new InlineKeyboard();

  // Membaca array JSONB dari kolom variants di Supabase
  if (Array.isArray(product.variants)) {
    product.variants.forEach((v, index) => {
      const priceFormatted = new Intl.NumberFormat('id-ID').format(v.price);
      caption += `• ${v.type} (${v.duration || 'N/A'}): *Rp ${priceFormatted}*\n`;
      
      keyboard.text(`Beli ${v.type} - Rp ${priceFormatted}`, `buy_${product.id}_${index}`).row();
    });
  }

  keyboard.text('⬅️ Kembali', `cat_${product.category}`).row();

  // Jika ada URL foto/icon, kirim gambar + caption
  if (product.icon_url) {
    await ctx.replyWithPhoto(product.icon_url, {
      caption: caption,
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    });
  } else {
    await ctx.editMessageText(caption, {
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    });
  }
  
  await ctx.answerCallbackQuery();
});

// 5. Klik Beli -> Generate Invoice Unik & Bikin Link WhatsApp ke Admin
bot.callbackQuery(/^buy_(.+)_(.+)$/, async (ctx) => {
  const appId = ctx.match[1];
  const variantIndex = parseInt(ctx.match[2]);

  const { data: product } = await supabase
    .from('products')
    .select('*')
    .eq('id', appId)
    .single();

  const selectedVariant = product.variants[variantIndex];
  const orderId = `INV-${Math.floor(1000 + Math.random() * 9000)}`;
  const priceFormatted = new Intl.NumberFormat('id-ID').format(selectedVariant.price);

  const textWA = encodeURIComponent(
    `Halo Admin, saya mau order via Bot Telegram:\n\n` +
    `• Order ID: #${orderId}\n` +
    `• Produk: ${product.app_name}\n` +
    `• Varian: ${selectedVariant.type}\n` +
    `• Total Bayar: Rp ${priceFormatted}\n\n` +
    `Mohon info instruksi pembayaran/QRIS ya!`
  );

  const waLink = `https://wa.me/${process.env.ADMIN_WA_NUMBER}?text=${textWA}`;

  const keyboard = new InlineKeyboard()
    .url('💬 Lanjut Bayar via WA Admin', waLink)
    .row()
    .text('🏠 Menu Utama', 'back_to_categories');

  await ctx.reply(
    `✅ *Rincian Pesanan Kamu:*\n\n` +
    `• *Invoice:* #${orderId}\n` +
    `• *Item:* ${product.app_name} (${selectedVariant.type})\n` +
    `• *Total:* Rp ${priceFormatted}\n\n` +
    `Silakan klik tombol di bawah untuk kirim rincian pesanan langsung ke Admin via WhatsApp.`,
    {
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    }
  );

  await ctx.answerCallbackQuery();
});

// Jalankan Bot Telegram
bot.start();
console.log('⚡ Bot Dhevv Store Berhasil Berjalan!');