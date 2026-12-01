import React from 'react';

export const TheoryView: React.FC = () => {
  return (
    <div className="flex-1 overflow-y-auto bg-[#090D16] p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-slate-100">
            Cơ sở Lý thuyết Thủy lực Mạng lưới & Thuật toán Tối ưu Bầy đàn (PSO)
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Hệ phương trình vật lý được sử dụng trong lõi tính toán EPS (DDA/PDA) và bộ tối ưu hóa vận hành trạm bơm & van giảm áp.
          </p>
        </div>

        <section className="rounded-md border border-slate-800 bg-[#111827] p-5 space-y-3">
          <h2 className="text-base font-semibold text-cyan-400">
            01. Phương trình Cân bằng Thủy lực & Tổn thất Hazen-Williams
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Tại mỗi nút tiêu thụ <span className="font-mono text-slate-100">i</span>, tổng lưu lượng đi vào và đi ra phải thỏa mãn định luật bảo toàn khối lượng (Kirchhoff I), trong khi tổn thất cột áp dọc theo mỗi đoạn ống <span className="font-mono text-slate-100">k</span> tuân theo công thức thực nghiệm Hazen-Williams:
          </p>
          <div className="bg-[#0B111E] border border-slate-800 rounded p-3.5 font-mono text-xs text-slate-200 space-y-1.5">
            <div>∑ Q_in(i) − ∑ Q_out(i) = Q_demand(i) + C_emitter · P_i^0.5</div>
            <div>h_f(k) = 10.67 · L_k · C_k^(−1.852) · D_k^(−4.87) · |Q_k|^1.852 · sign(Q_k)</div>
          </div>
          <p className="text-xs text-slate-400">
            Hệ phương trình phi tuyến toàn mạng được giải bằng phương pháp Gradient Toàn cục (Todini & Pilati) kết hợp lặp Newton-Raphson có giảm chấn để đảm bảo hội tụ trên cả mạng vòng phức tạp lẫn mạng nhánh có van PRV.
          </p>
        </section>

        <section className="rounded-md border border-slate-800 bg-[#111827] p-5 space-y-3">
          <h2 className="text-base font-semibold text-cyan-400">
            02. So sánh Chế độ DDA và PDA (Wagner Pressure-Driven Analysis)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="bg-[#0B111E] border border-slate-800 rounded p-3.5 space-y-1.5">
              <div className="font-semibold text-slate-100">DDA — Demand-Driven Analysis</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Giả định lưu lượng tại mọi nút luôn đạt 100% nhu cầu bất kể áp lực tại nút cao hay thấp. Phù hợp giai đoạn thiết kế khi áp lực toàn mạng đạt chuẩn. Khi thiếu nguồn, DDA có thể xuất hiện áp lực âm phi vật lý.
              </p>
            </div>
            <div className="bg-[#0B111E] border border-slate-800 rounded p-3.5 space-y-1.5">
              <div className="font-semibold text-emerald-300">PDA — Pressure-Driven Analysis (Wagner)</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Lưu lượng cấp thực tế phụ thuộc vào áp lực dư tại nút theo hàm Wagner: đạt 100% khi P ≥ P_yêu_cầu, giảm theo căn bậc hai √((P − P_min)/(P_yc − P_min)) khi thiếu áp, và bằng 0 khi P ≤ P_min.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-md border border-slate-800 bg-[#111827] p-5 space-y-3">
          <h2 className="text-base font-semibold text-cyan-400">
            03. Luật Đồng dạng Bơm Biến tần & Máy Trạng thái Van PRV
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Khi thay đổi tốc độ quay tương đối <span className="font-mono text-amber-300">ω = n / n_định_mức</span> bằng biến tần, cột áp bơm và công suất điện biến thiên theo luật đồng dạng:
          </p>
          <div className="bg-[#0B111E] border border-slate-800 rounded p-3.5 font-mono text-xs text-slate-200 space-y-1.5">
            <div>H_bơm(Q, ω) = ω² · H_0 − a · Q²  (với khóa chặn ngược Q ≥ 0)</div>
            <div>P_điện(kW) = (9.81 · Q · H_bơm) / (η_bơm · η_động_cơ)</div>
          </div>
          <p className="text-xs text-slate-400">
            Van giảm áp PRV tự động chuyển đổi giữa 3 trạng thái vật lý: <strong className="text-slate-200">Điều áp (Active)</strong> giữ áp lực hạ lưu bằng giá trị đặt P_set, <strong className="text-slate-200">Mở hoàn toàn (Open)</strong> khi áp thượng lưu nhỏ hơn P_set, và <strong className="text-slate-200">Đóng chặn ngược (Closed)</strong> khi áp hạ lưu cao hơn thượng lưu.
          </p>
        </section>

        <section className="rounded-md border border-slate-800 bg-[#111827] p-5 space-y-3">
          <h2 className="text-base font-semibold text-cyan-400">
            04. Thuật toán Tối ưu Bầy đàn (Particle Swarm Optimization — PSO)
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Mỗi hạt <span className="font-mono text-slate-100">x_i</span> đại diện cho một phương án lịch trình 24 giờ gồm tốc độ các trạm bơm <span className="font-mono text-amber-300">ω(t)</span> và ngưỡng áp lực đặt các van PRV <span className="font-mono text-purple-300">P_set(t)</span>. Ở mỗi thế hệ lặp, vận tốc và vị trí hạt được cập nhật theo kinh nghiệm tốt nhất cá nhân (<span className="font-mono">pBest</span>) và kinh nghiệm tốt nhất toàn bầy đàn (<span className="font-mono">gBest</span>):
          </p>
          <div className="bg-[#0B111E] border border-slate-800 rounded p-3.5 font-mono text-xs text-slate-200 space-y-1.5">
            <div>v_i(k+1) = w · v_i(k) + c_1 · r_1 · (pBest_i − x_i(k)) + c_2 · r_2 · (gBest − x_i(k))</div>
            <div>x_i(k+1) = clamp(x_i(k) + v_i(k+1), x_min, x_max)</div>
            <div>F(x) = w_1 · Tiền_điện_24h + w_2 · Chỉ_số_rò_rỉ_áp_dư + Phạt_vi_phạm_TCVN</div>
          </div>
        </section>
      </div>
    </div>
  );
};
