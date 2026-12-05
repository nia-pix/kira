import { useApp } from '../lib/store';
import type { Shift } from '../lib/types';
import { formatHours, span, yen } from '../lib/time';
import { shiftPay } from '../lib/pay';

/** 今月の予測給料。自分のバイト先がある人にだけ、自分の分だけを表示する */
export default function PaySummary({ shifts, month }: { shifts: Shift[]; month: number }) {
  const { me, workplaces } = useApp();
  if (!workplaces.length) return null;

  const mine = shifts.filter((s) => s.user_id === me.id);
  const rows = workplaces
    .map((wp) => {
      const list = mine.filter((s) => s.workplace_id === wp.id);
      const minutes = list.reduce((sum, s) => {
        const [a, b] = span(s.start_time, s.end_time);
        return sum + (b - a) - s.break_minutes;
      }, 0);
      return { wp, count: list.length, minutes, pay: list.reduce((sum, s) => sum + (shiftPay(s, workplaces) ?? 0), 0) };
    })
    .filter((r) => r.count > 0);
  const total = rows.reduce((s, r) => s + r.pay, 0);
  const totalMinutes = rows.reduce((s, r) => s + r.minutes, 0);

  return (
    <section className="card pay">
      <h2>
        {month}月の予測給料 <span className="muted small">（自分だけに表示）</span>
      </h2>
      {rows.length === 0 ? (
        <p className="muted small">この月のシフトはまだありません</p>
      ) : (
        <table className="pay-table">
          <tbody>
            {rows.map((r) => (
              <tr key={r.wp.id}>
                <th>{r.wp.name}</th>
                <td className="muted small">
                  {r.count}回・{formatHours(r.minutes)}
                </td>
                <td className="num">{yen(r.pay)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>合計</th>
              <td className="muted small">{formatHours(totalMinutes)}</td>
              <td className="num total">{yen(total)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </section>
  );
}
