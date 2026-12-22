// The privacy notice, the common questions and the consent wording, in English and Bahasa Malaysia.
// Every statement must match what the app really does. Text in [square brackets] is still missing
// or not true yet, and is highlighted on the page. After any change, bump NOTICE_VERSION in options.ts.

export type Lang = "en" | "ms";
/** A plain line, or one that starts with a bold label. */
export type Line = string | readonly [label: string, text: string];
export type Section = { title: string; body: readonly (string | { list: readonly Line[] })[] };

const en: readonly Section[] = [
  {
    title: "1. Who we are",
    body: [
      "AEVORO AI Skin Intelligence is run by [registered company name] ([company number]), [address], Malaysia. For privacy questions, requests or complaints, contact [privacy contact] at [privacy email] or [phone].",
    ],
  },
  {
    title: "2. What we collect",
    body: [
      {
        list: [
          ["Account:", "name, age, email, mobile number, country and sign-in details."],
          ["Skin profile:", "your main skin concerns. If you choose: gender, skin type, routine, sensitivities, previous treatments and notes."],
          ["Face photos:", "the photos you take or upload. We remove location and camera details before storing them."],
          ["Face area outlines and photo quality checks:", "used to place results on your face map. We do not use them to recognise you."],
          ["Results and reports:", "AI observations about how your skin looks, suggestions to have an area checked by a doctor, and your PDF reports."],
          ["Lifestyle answers (optional):", "such as sun, sleep, food, smoking, stress and exercise."],
          ["Health answers (optional, separate consent):", "allergies, hormonal changes, pregnancy or breastfeeding, and prescription skin treatment."],
          ["Clinic records, if you link a clinic:", "visits, notes, before and after photos, and plans."],
          ["Technical and security records:", "IP address, browser type, sign-ins, consent choices, account changes and when staff open your record."],
        ],
      },
      "Most of this comes from you or your device. Clinic records come from your clinic. Results are produced from your photos.",
    ],
  },
  {
    title: "3. What is required",
    body: [
      "We need your name, age, email, mobile number, country, main skin concerns and a face photo to provide a skin analysis. Without them we cannot provide it. Everything marked optional is your choice. You must be 18 or over.",
    ],
  },
  {
    title: "4. Why we use it",
    body: [
      {
        list: [
          "To describe how your skin looks and prepare your report.",
          "To keep your history so you can compare reports.",
          "To suggest general skincare and daily steps.",
          "To let the clinic you choose advise you and record its work.",
          "To run and protect your account and meet our legal duties.",
          "To send news and offers, only if you agree.",
        ],
      },
      "The service describes appearance for cosmetic purposes. It is not a medical diagnosis.",
    ],
  },
  {
    title: "5. Sensitive data and AI",
    body: [
      "We treat face photos, skin results and health answers as sensitive. We use them only with your explicit consent, unless the law allows or requires otherwise.",
      "An AI model grades visible signs in the face part of your photo. Our software turns the grades into your report. The AI can be wrong, and light, make-up and camera quality affect it. We do not use your photos to train AI models. [You can ask for a person to review a result.]",
    ],
  },
  {
    title: "6. Who receives it",
    body: [
      {
        list: [
          ["Your linked clinic,", "only while sharing is on. It sees your profile, photos, reports, answers and its own notes. It does not see another clinic’s treatment notes. Access ends when you stop sharing, change clinic or ask us to delete your account."],
          ["Authorised AEVORO administrators,", "for support and security."],
          ["Database and storage provider:", "Supabase."],
          ["App hosting provider:", "Netlify, which also passes the face part of your photo to the AI service."],
          ["AI provider:", "Anthropic. We do not send it your name, age or contact details."],
          ["Email provider:", "Spaceship, for account emails."],
          ["Authorities and advisers,", "where the law requires it or to protect legal rights."],
        ],
      },
      "We do not sell your data. If you share a report by WhatsApp or email, that service’s own terms apply.",
    ],
  },
  {
    title: "7. Data sent outside Malaysia",
    body: [
      "Your data is stored in Ohio, United States. Hosting and AI processing also happen in the United States. Laws there may protect your data differently from Malaysian law. We ask for your separate, explicit consent to this transfer and use provider contracts to protect the data. The service cannot run without this transfer.",
    ],
  },
  {
    title: "8. How long we keep it",
    body: [
      {
        list: [
          ["Account, photos and reports:", "while your account is open."],
          ["Health answers:", "until you withdraw consent or your account is deleted."],
          ["Unused accounts:", "after 24 months without use, we email you. If the account stays unused for 30 days after that email, we delete it."],
          ["Deletion requests:", "finished within 21 days."],
          ["Security records:", "24 months. They hold no photos or skin results, but may keep your customer ID."],
          ["AI provider:", "states that it deletes requests within 30 days, or up to 2 years if its safety systems flag one."],
        ],
      },
    ],
  },
  {
    title: "9. How we protect it",
    body: [
      "Photos and reports are private and need a sign-in. Clinic staff and administrators must use two-step sign-in. When they open your record in the app, we keep a note of it, and you can see those notes on your Privacy page. No system is completely secure. If a breach is likely to cause you significant harm, we will tell you and the Commissioner as the law requires.",
    ],
  },
  {
    title: "10. Your choices and rights",
    body: [
      "You can see and correct your data, withdraw consent, stop sharing with a clinic and stop marketing. You can object to use that causes you damage or distress. You can ask for a copy, ask us to send data to another organisation where technically possible, or delete your account.",
      "Use your Profile and Privacy pages or contact us. We answer access and correction requests within 21 days; the law allows a short extension if we explain why. Turning off health answers deletes them at once. Turning off photo processing stops new analyses, but saved reports stay until you ask us to delete them.",
      "You may also complain to the Personal Data Protection Commissioner of Malaysia.",
    ],
  },
  {
    title: "11. Cookies",
    body: ["The app uses only cookies needed to keep you signed in. It has no advertising or analytics cookies."],
  },
  {
    title: "12. Changes and language",
    body: [
      "We show the version of this notice and tell you about important changes. We ask again when a change needs consent. This notice is available in English and Bahasa Malaysia. If they differ, [English / Bahasa Malaysia] applies.",
    ],
  },
];

const ms: readonly Section[] = [
  {
    title: "1. Siapa kami",
    body: [
      "AEVORO AI Skin Intelligence dikendalikan oleh [nama syarikat berdaftar] ([nombor syarikat]), [alamat], Malaysia. Untuk pertanyaan, permintaan atau aduan privasi, hubungi [pegawai privasi] di [e-mel privasi] atau [telefon].",
    ],
  },
  {
    title: "2. Data yang kami kumpul",
    body: [
      {
        list: [
          ["Akaun:", "nama, umur, e-mel, nombor telefon bimbit, negara dan butiran log masuk."],
          ["Profil kulit:", "masalah kulit utama anda. Jika anda memilih untuk memberi: jantina, jenis kulit, rutin, kepekaan, rawatan terdahulu dan nota."],
          ["Foto wajah:", "foto yang anda ambil atau muat naik. Kami membuang maklumat lokasi dan kamera sebelum menyimpannya."],
          ["Garis kawasan wajah dan semakan kualiti foto:", "digunakan untuk meletakkan keputusan pada peta wajah anda. Kami tidak menggunakannya untuk mengenal pasti anda."],
          ["Keputusan dan laporan:", "pemerhatian AI tentang rupa kulit anda, cadangan supaya sesuatu kawasan diperiksa oleh doktor, dan laporan PDF anda."],
          ["Jawapan gaya hidup (pilihan):", "seperti pendedahan matahari, tidur, makanan, merokok, tekanan dan senaman."],
          ["Jawapan kesihatan (pilihan, dengan persetujuan berasingan):", "alahan, perubahan hormon, kehamilan atau penyusuan, dan rawatan kulit preskripsi."],
          ["Rekod klinik, jika anda memautkan klinik:", "lawatan, nota, foto sebelum dan selepas, dan pelan."],
          ["Rekod teknikal dan keselamatan:", "alamat IP, jenis pelayar, log masuk, pilihan persetujuan, perubahan akaun dan masa kakitangan membuka rekod anda."],
        ],
      },
      "Kebanyakan data ini datang daripada anda atau peranti anda. Rekod klinik datang daripada klinik anda. Keputusan dihasilkan daripada foto anda.",
    ],
  },
  {
    title: "3. Data yang wajib",
    body: [
      "Kami memerlukan nama, umur, e-mel, nombor telefon bimbit, negara, masalah kulit utama dan foto wajah anda untuk menyediakan analisis kulit. Tanpanya, kami tidak dapat menyediakan perkhidmatan ini. Semua perkara yang ditandakan sebagai pilihan terpulang kepada anda. Anda mesti berumur 18 tahun ke atas.",
    ],
  },
  {
    title: "4. Tujuan penggunaan",
    body: [
      {
        list: [
          "Untuk menerangkan rupa kulit anda dan menyediakan laporan anda.",
          "Untuk menyimpan sejarah anda supaya anda boleh membandingkan laporan.",
          "Untuk mencadangkan penjagaan kulit umum dan langkah harian.",
          "Untuk membolehkan klinik pilihan anda memberi nasihat dan merekodkan kerjanya.",
          "Untuk mengendalikan dan melindungi akaun anda serta memenuhi kewajipan undang-undang kami.",
          "Untuk menghantar berita dan tawaran, hanya jika anda bersetuju.",
        ],
      },
      "Perkhidmatan ini menerangkan rupa kulit bagi tujuan kosmetik. Ia bukan diagnosis perubatan.",
    ],
  },
  {
    title: "5. Data sensitif dan AI",
    body: [
      "Kami menganggap foto wajah, keputusan kulit dan jawapan kesihatan sebagai data sensitif. Kami menggunakannya hanya dengan persetujuan nyata anda, kecuali jika undang-undang membenarkan atau menghendaki sebaliknya.",
      "Model AI menilai tanda yang kelihatan pada bahagian wajah dalam foto anda. Perisian kami menukarkan penilaian itu menjadi laporan anda. AI boleh tersilap, dan cahaya, solekan serta kualiti kamera boleh mempengaruhinya. Kami tidak menggunakan foto anda untuk melatih model AI. [Anda boleh meminta supaya keputusan disemak oleh manusia.]",
    ],
  },
  {
    title: "6. Siapa yang menerima data anda",
    body: [
      {
        list: [
          ["Klinik yang anda pautkan,", "hanya semasa perkongsian dihidupkan. Klinik melihat profil, foto, laporan, jawapan anda dan notanya sendiri. Klinik tidak melihat nota rawatan klinik lain. Akses tamat apabila anda berhenti berkongsi, menukar klinik atau meminta akaun anda dipadamkan."],
          ["Pentadbir AEVORO yang diberi kuasa,", "untuk sokongan dan keselamatan."],
          ["Penyedia pangkalan data dan storan:", "Supabase."],
          ["Penyedia pengehosan aplikasi:", "Netlify, yang turut menghantar bahagian wajah dalam foto anda kepada perkhidmatan AI."],
          ["Penyedia AI:", "Anthropic. Kami tidak menghantar nama, umur atau butiran hubungan anda kepadanya."],
          ["Penyedia e-mel:", "Spaceship, untuk e-mel akaun."],
          ["Pihak berkuasa dan penasihat,", "jika dikehendaki undang-undang atau untuk melindungi hak undang-undang."],
        ],
      },
      "Kami tidak menjual data anda. Jika anda berkongsi laporan melalui WhatsApp atau e-mel, terma perkhidmatan tersebut terpakai.",
    ],
  },
  {
    title: "7. Data yang dihantar ke luar Malaysia",
    body: [
      "Data anda disimpan di Ohio, Amerika Syarikat. Pengehosan dan pemprosesan AI juga berlaku di Amerika Syarikat. Undang-undang di sana mungkin melindungi data anda secara berbeza daripada undang-undang Malaysia. Kami meminta persetujuan nyata yang berasingan untuk pemindahan ini dan menggunakan kontrak dengan penyedia untuk melindungi data. Perkhidmatan ini tidak dapat berfungsi tanpa pemindahan tersebut.",
    ],
  },
  {
    title: "8. Tempoh penyimpanan",
    body: [
      {
        list: [
          ["Akaun, foto dan laporan:", "selagi akaun anda dibuka."],
          ["Jawapan kesihatan:", "sehingga anda menarik balik persetujuan atau akaun anda dipadamkan."],
          ["Akaun yang tidak digunakan:", "selepas 24 bulan tidak digunakan, kami menghantar e-mel kepada anda. Jika akaun itu masih tidak digunakan dalam tempoh 30 hari selepas e-mel tersebut, kami memadamkannya."],
          ["Permintaan pemadaman:", "diselesaikan dalam 21 hari."],
          ["Rekod keselamatan:", "24 bulan. Rekod ini tidak mengandungi foto atau keputusan kulit, tetapi mungkin menyimpan ID pelanggan anda."],
          ["Penyedia AI:", "menyatakan bahawa ia memadamkan permintaan dalam 30 hari, atau sehingga 2 tahun jika sistem keselamatannya menandakan sesuatu permintaan."],
        ],
      },
    ],
  },
  {
    title: "9. Cara kami melindungi data",
    body: [
      "Foto dan laporan adalah peribadi dan memerlukan log masuk. Kakitangan klinik dan pentadbir mesti menggunakan log masuk dua langkah. Apabila mereka membuka rekod anda dalam aplikasi, kami mencatatkannya, dan anda boleh melihat catatan itu pada halaman Privacy anda. Tiada sistem yang selamat sepenuhnya. Jika pelanggaran data berkemungkinan menyebabkan kemudaratan yang ketara kepada anda, kami akan memaklumkan anda dan Pesuruhjaya seperti yang dikehendaki undang-undang.",
    ],
  },
  {
    title: "10. Pilihan dan hak anda",
    body: [
      "Anda boleh melihat dan membetulkan data anda, menarik balik persetujuan, berhenti berkongsi dengan klinik dan menghentikan pemasaran. Anda boleh membantah penggunaan yang menyebabkan kerosakan atau distres. Anda boleh meminta salinan, meminta kami menghantar data kepada organisasi lain jika boleh dilakukan secara teknikal, atau memadamkan akaun anda.",
      "Gunakan halaman Profile dan Privacy anda atau hubungi kami. Kami menjawab permintaan akses dan pembetulan dalam 21 hari; undang-undang membenarkan lanjutan singkat jika kami menjelaskan sebabnya. Mematikan jawapan kesihatan akan memadamkannya serta-merta. Mematikan pemprosesan foto menghentikan analisis baharu, tetapi laporan yang disimpan kekal sehingga anda meminta kami memadamkannya.",
      "Anda juga boleh membuat aduan kepada Pesuruhjaya Perlindungan Data Peribadi Malaysia.",
    ],
  },
  {
    title: "11. Kuki",
    body: ["Aplikasi ini hanya menggunakan kuki yang diperlukan untuk mengekalkan log masuk anda. Tiada kuki pengiklanan atau analitik."],
  },
  {
    title: "12. Perubahan dan bahasa",
    body: [
      "Kami memaparkan versi notis ini dan memaklumkan perubahan penting. Kami akan meminta persetujuan semula apabila perubahan memerlukannya. Notis ini tersedia dalam Bahasa Inggeris dan Bahasa Malaysia. Jika terdapat perbezaan, versi [Bahasa Inggeris / Bahasa Malaysia] terpakai.",
    ],
  },
];

export const NOTICE = { en, ms } as const;

/** Common questions, including how to withdraw a consent. */
export const FAQ: Record<Lang, readonly (readonly [question: string, answer: string])[]> = {
  en: [
    ["How do I withdraw a consent?", "Sign in and open Profile, then Your choices. Untick photo processing, health answers, clinic sharing or news and offers, and press Save choices. It takes effect at once. The app can’t run without the privacy notice, report storage and overseas transfer, so to withdraw those, ask for your account to be deleted at the bottom of the same page."],
    ["What happens to my data when I withdraw?", "Health answers are deleted at once. Without photo processing you can’t start a new analysis, but your saved reports stay. Without clinic sharing your clinic can’t open your record any more, though the treatments it recorded stay in your history."],
    ["Can my clinic see my record because it uses AEVORO or VYRA?", "No. A clinic sees your record only after you enter its code and only while sharing is on."],
    ["How do I know who opened my record?", "Your Privacy page lists each time a clinic or AEVORO opened your record in the app."],
    ["Do you use my face to identify me?", "No. The app looks at how the skin appears. It does not compare your face with other people or use it to sign you in."],
    ["Is my skin report a medical diagnosis?", "No. It describes how your skin looks in a photo, and it can be wrong. See a doctor about anything that worries you."],
    ["How do I get a copy of my data?", "Open Privacy and press Download my data. You can also download each photo there, and each PDF report from its own page."],
    ["How do I correct something?", "Change your details in Profile. For a mistake in a clinic’s record or anything you can’t change yourself, contact us."],
    ["How do I delete everything?", "Open Profile and choose Request account deletion. Your clinic loses access straight away and we finish within 21 days."],
  ],
  ms: [
    ["Bagaimanakah saya menarik balik persetujuan?", "Log masuk dan buka Profile, kemudian Your choices. Nyahtanda pemprosesan foto, jawapan kesihatan, perkongsian klinik atau berita dan tawaran, dan tekan Save choices. Perubahan berkuat kuasa serta-merta. Aplikasi ini tidak dapat berfungsi tanpa notis privasi, penyimpanan laporan dan pemindahan ke luar negara. Untuk menarik balik persetujuan tersebut, minta akaun anda dipadamkan di bahagian bawah halaman yang sama."],
    ["Apakah yang berlaku kepada data saya selepas itu?", "Jawapan kesihatan dipadamkan serta-merta. Tanpa pemprosesan foto, anda tidak boleh memulakan analisis baharu, tetapi laporan yang disimpan kekal. Tanpa perkongsian klinik, klinik anda tidak lagi boleh membuka rekod anda, tetapi rawatan yang direkodkannya kekal dalam sejarah anda."],
    ["Bolehkah klinik melihat rekod saya kerana klinik itu menggunakan AEVORO atau VYRA?", "Tidak. Klinik melihat rekod anda hanya selepas anda memasukkan kodnya dan hanya semasa perkongsian dihidupkan."],
    ["Bagaimanakah saya tahu siapa yang membuka rekod saya?", "Halaman Privacy anda menyenaraikan setiap kali klinik atau AEVORO membuka rekod anda dalam aplikasi."],
    ["Adakah anda menggunakan wajah saya untuk mengenal pasti saya?", "Tidak. Aplikasi ini melihat rupa kulit. Ia tidak membandingkan wajah anda dengan orang lain atau menggunakannya untuk log masuk."],
    ["Adakah laporan kulit saya diagnosis perubatan?", "Tidak. Laporan ini menerangkan rupa kulit anda dalam foto dan boleh tersilap. Jumpa doktor tentang apa-apa yang membimbangkan anda."],
    ["Bagaimanakah saya mendapatkan salinan data saya?", "Buka Privacy dan tekan Download my data. Anda juga boleh memuat turun setiap foto di situ, dan setiap laporan PDF daripada halamannya sendiri."],
    ["Bagaimanakah saya membetulkan sesuatu?", "Ubah butiran anda di Profile. Untuk kesilapan dalam rekod klinik atau perkara yang anda tidak boleh ubah sendiri, hubungi kami."],
    ["Bagaimanakah saya memadamkan semuanya?", "Buka Profile dan pilih Request account deletion. Klinik anda hilang akses serta-merta dan kami selesaikannya dalam 21 hari."],
  ],
};

export type ConsentKey = "privacy_notice" | "image_processing" | "report_storage" | "overseas_transfer" | "health_information" | "clinic_sharing" | "marketing";

export const CONSENTS: Record<ConsentKey, { title: string; en: string; ms: string }> = {
  privacy_notice: {
    title: "Privacy notice",
    en: "I have read the AEVORO privacy notice.",
    ms: "Saya telah membaca notis privasi AEVORO.",
  },
  image_processing: {
    title: "Photo processing",
    en: "I agree that AEVORO may process my face photos with AI to describe how my skin looks. I can withdraw this at any time.",
    ms: "Saya bersetuju AEVORO memproses foto wajah saya menggunakan AI untuk menerangkan rupa kulit saya. Saya boleh menarik balik persetujuan ini pada bila-bila masa.",
  },
  report_storage: {
    title: "Report storage",
    en: "I agree that AEVORO may store my photos and skin reports so I can see and compare my history.",
    ms: "Saya bersetuju AEVORO menyimpan foto dan laporan kulit saya supaya saya boleh melihat dan membandingkan sejarah saya.",
  },
  overseas_transfer: {
    title: "Overseas transfer",
    en: "I agree that my personal data, including face photos, skin results and any health answers I give, may be sent to AEVORO’s database, hosting, AI and email providers in the United States to provide this service.",
    ms: "Saya bersetuju data peribadi saya, termasuk foto wajah, keputusan kulit dan apa-apa jawapan kesihatan yang saya berikan, dihantar kepada penyedia pangkalan data, pengehosan, AI dan e-mel AEVORO di Amerika Syarikat untuk menyediakan perkhidmatan ini.",
  },
  health_information: {
    title: "Health answers",
    en: "I agree that AEVORO may keep my health answers and show them to my linked clinic. If I withdraw this, they are deleted.",
    ms: "Saya bersetuju AEVORO menyimpan jawapan kesihatan saya dan menunjukkannya kepada klinik yang saya pautkan. Jika saya menarik balik persetujuan, jawapan itu akan dipadamkan.",
  },
  clinic_sharing: {
    title: "Clinic sharing",
    en: "Share my profile, photos, reports and answers with the clinic I link, so it can advise me.",
    ms: "Kongsi profil, foto, laporan dan jawapan saya dengan klinik yang saya pautkan supaya klinik itu boleh menasihati saya.",
  },
  marketing: {
    title: "News and offers",
    en: "Send me AEVORO news and offers by email.",
    ms: "Hantar berita dan tawaran AEVORO kepada saya melalui e-mel.",
  },
};

/** Shown beside the camera, before a photo is taken or uploaded. */
export const PHOTO_DISCLOSURE: Record<Lang, readonly string[]> = {
  en: [
    "Use a photo of your own face only, not someone else’s and not a child’s.",
    "The face part of your photo goes to an AI model run by Anthropic in the United States. Your name and contact details are not sent.",
    "The photo and report are saved privately in your record, also in the United States. A clinic can see them only if you share your record with it.",
    "The AI describes how skin looks and can be wrong. It is not a medical diagnosis. Your photo is not used to train AI models.",
  ],
  ms: [
    "Gunakan foto wajah anda sendiri sahaja, bukan wajah orang lain dan bukan wajah kanak-kanak.",
    "Bahagian wajah dalam foto anda dihantar kepada model AI yang dikendalikan oleh Anthropic di Amerika Syarikat. Nama dan butiran hubungan anda tidak dihantar.",
    "Foto dan laporan disimpan secara peribadi dalam rekod anda, juga di Amerika Syarikat. Klinik boleh melihatnya hanya jika anda berkongsi rekod anda dengannya.",
    "AI menerangkan rupa kulit dan boleh tersilap. Ia bukan diagnosis perubatan. Foto anda tidak digunakan untuk melatih model AI.",
  ],
};
