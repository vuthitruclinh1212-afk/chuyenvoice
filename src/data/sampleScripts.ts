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
    title: "Chuyến Tàu Đêm Mùa Thu (Việt · 3 vai + Nghỉ)",
    languageLabel: "Tiếng Việt · Đa vai",
    suggestedFileName: "chuyen-tau-dem-mua-thu",
    content: `[Tựa đề] Chuyến Tàu Đêm Mùa Thu
Đêm thu Hà Nội se lạnh, ánh đèn vàng hắt xuống sân ga vắng lặng. Minh đứng bên khung cửa sổ tàu, ánh mắt trầm ngâm nhìn đồng hồ.
Minh (xúc động): Em vẫn nhớ lời hứa năm ấy chứ, Lan? Đã năm năm rồi kể từ ngày chúng ta rời sân ga này.
[Nghỉ 2s]
Lan (nghẹn ngào): Sao em quên được hả anh. Chỉ là đôi khi, cuộc sống cuốn chúng ta đi nhanh quá, đến mức em sợ mình không còn kịp quay lại.
Minh (ấm áp): Đừng lo. Chuyến tàu này chính là khởi đầu mới của hai đứa mình.`,
  },
  {
    id: "vi-two-males",
    title: "Hai Nhân Vật Nam Đối Thoại (Test cùng giới tính)",
    languageLabel: "Tiếng Việt · 2 Nam khác giọng",
    suggestedFileName: "cuoc-tro-chuyen-hai-nguoi-ban",
    content: `[Tựa đề] Cuộc Hẹn Dưới Ánh Đèn Cảng
Minh (trầm ấm): Hoàng này, cậu chắc chắn bản đồ hải trình lần này không có sai sót chứ?
Hoàng (quyết đoán): Yên tâm đi Minh. Tôi đã kiểm tra lại tọa độ ba lần rồi, gió đêm nay rất thuận lợi để ra khơi.
Lưu ý: Con tàu sẽ nhổ neo đúng lúc nửa đêm (00:00).`,
  },
  {
    id: "en-podcast",
    title: "Midnight Observatory (English · Multi-role)",
    languageLabel: "English · Multi-role",
    suggestedFileName: "midnight-observatory-dialogue",
    content: `[Tựa đề] Midnight at the Mountain Observatory
[Nghỉ 2s]
Alex (excited): Elena, look at the telemetry screen! Those signal harmonics are repeating every fourteen seconds.
Elena (calmly): Wait a second... that pattern isn't background noise. It's a structured sequence coming from the outer nebula.
Alex (firmly): Record every single frame. Tonight might change everything we know about deep space.`,
  },
  {
    id: "zh-cinema",
    title: "江南雨夜的茶馆 (Tiếng Trung chuẩn)",
    languageLabel: "中文 (普通话)",
    suggestedFileName: "shanghai-rainy-evening",
    content: `[Tựa đề] 江南雨夜的茶馆
夜幕降临，江南古镇的石板路上映着温暖的灯笼微光。
林峰（温柔）：苏晴，这么晚了，你还在茶馆等我吗？外面的雨越下越大了。
[Nghỉ 2s]
苏晴（轻声）：我刚泡好了今年的新茶，知道你忙完一定会路过这里，就想留一盏灯给你。
林峰（开心）：有你这杯热茶，这一整天的疲惫全都消失了。`,
  },
  {
    id: "tri-lingual",
    title: "Hội Nghị Quốc Tế (Việt · Anh · Trung)",
    languageLabel: "VI + EN + ZH",
    suggestedFileName: "hoi-nghi-giao-thuong-quoc-te",
    content: `[Tựa đề] Hội Nghị Giao Thương Quốc Tế
Hoàng Nam: Xin chào các đối tác! Hôm nay chúng tôi rất vinh dự giới thiệu phòng thu lồng tiếng đa ngôn ngữ (Multilingual Studio).
Sarah: Thank you, Nam! We are thrilled to experience natural English voice synthesis with true emotional nuance.
陈伟：太棒了！有了标准的中文普通话配音支持，我们的跨国内容创作将变得更加高效和生动。`,
  },
];
