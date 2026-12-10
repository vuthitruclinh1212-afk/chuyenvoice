export interface SampleScriptTemplate {
  id: string;
  title: string;
  languageLabel: string;
  suggestedFileName: string;
  content: string;
}

export const SAMPLE_SCRIPTS: SampleScriptTemplate[] = [
  {
    id: "vi-drama",
    title: "Kịch bản Tiếng Việt (Đa vai & Dẫn chuyện)",
    languageLabel: "Tiếng Việt · 3 vai",
    suggestedFileName: "chuyen-tau-dem-mua-thu",
    content: `Đêm thu Hà Nội se lạnh, ánh đèn vàng hắt xuống sân ga vắng lặng. Minh đứng bên khung cửa sổ tàu, ánh mắt trầm ngâm nhìn đồng hồ.
Minh (trầm ấm, xúc động): Em vẫn nhớ lời hứa năm ấy chứ, Lan? Đã năm năm rồi kể từ ngày chúng ta rời sân ga này.
Lan (dịu dàng, nghẹn ngào): Sao em quên được hả anh. Chỉ là đôi khi, cuộc sống cuốn chúng ta đi nhanh quá, đến mức em sợ mình không còn kịp quay lại.
Minh (kiên định, ấm áp): Đừng lo. Chuyến tàu này chính là khởi đầu mới của hai đứa mình.`,
  },
  {
    id: "en-podcast",
    title: "English Dialogue (Multi-Speaker Story)",
    languageLabel: "English · 3 roles",
    suggestedFileName: "midnight-observatory-dialogue",
    content: `Inside the glass dome of the mountain observatory, the telescope hummed softly against the starry sky.
Alex (enthusiastic, curious): Elena, look at the telemetry screen! Those signal harmonics are repeating every fourteen seconds.
Elena (surprised, focused): Wait a second... that pattern isn't background noise. It's a structured sequence coming from the outer nebula.
Alex (firm, excited): Record every single frame. Tonight might change everything we know about deep space.`,
  },
  {
    id: "zh-cinema",
    title: "中文配音剧本 (Hội thoại Tiếng Trung chuẩn)",
    languageLabel: "中文 (普通话) · 3 vai",
    suggestedFileName: "shanghai-rainy-evening",
    content: `夜幕降临，江南古镇的石板路上映着温暖的灯笼微光。
林峰（温和，深情）：苏晴，这么晚了，你还在茶馆等我吗？外面的雨越下越大了。
苏晴（轻柔，微笑）：我刚泡好了今年的新茶，知道你忙完一定会路过这里，就想留一盏灯给你。
林峰（感动，真诚）：有你这杯热茶，这一整天的疲惫全都消失了。`,
  },
  {
    id: "tri-lingual",
    title: "Đa Ngôn Ngữ (Việt · Anh · Trung kết hợp)",
    languageLabel: "VI + EN + ZH · 3 vai",
    suggestedFileName: "hoi-nghi-giao-thuong-quoc-te",
    content: `Tại phòng họp quốc tế, buổi ký kết hợp tác công nghệ giữa ba đại diện diễn ra trong không khí trang trọng.
Hoàng Nam (chuyên nghiệp, tự tin): Xin chào các đối tác! Hôm nay chúng tôi rất vinh dự được giới thiệu hệ thống lồng tiếng đa ngôn ngữ thế hệ mới tại Việt Nam.
Sarah (cheerful, articulate): Thank you, Nam! We are thrilled to integrate natural English voice synthesis with full emotional expression into this studio.
陈伟（沉稳，热情）：太棒了！有了标准的中文普通话配音支持，我们的跨国内容创作将变得更加高效和生动。`,
  },
];
