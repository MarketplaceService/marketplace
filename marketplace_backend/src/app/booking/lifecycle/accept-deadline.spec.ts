import { vnDateTime } from 'src/shared/utils/vn-time';
import { computeAcceptDeadline } from './accept-deadline';

// 2026-11-16 là thứ Hai
const at = (day: number, time: string) => vnDateTime(`2026-11-${day}`, time);
const daily = (startTime: string, endTime: string, isActive = true) =>
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    startTime,
    endTime,
    isActive,
  }));

describe('computeAcceptDeadline', () => {
  const compute = (
    from: Date,
    scheduledStartAt: Date,
    windows = daily('08:00', '18:00'),
    timeOffs: { startAt: Date; endAt: Date }[] = [],
  ) =>
    computeAcceptDeadline({
      from,
      scheduledStartAt,
      windows,
      timeOffs,
    }).toISOString();

  it.each([
    ['đặt trong giờ làm', at(16, '09:00'), at(16, '14:00'), at(16, '09:30')],
    [
      'đặt 22h, mở 8h, hẹn 10h',
      at(16, '22:00'),
      at(17, '10:00'),
      at(17, '08:30'),
    ],
    [
      'còn 15 phút cuối ca, cộng tiếp ca sau',
      at(16, '17:45'),
      at(17, '10:00'),
      at(17, '08:15'),
    ],
    [
      'hẹn đúng đầu ca: hạn là giờ hẹn',
      at(16, '22:00'),
      at(17, '08:00'),
      at(17, '08:00'),
    ],
    [
      'hẹn sớm hơn 30 phút làm việc',
      at(16, '09:00'),
      at(16, '09:20'),
      at(16, '09:20'),
    ],
  ])('%s', (_name, from, start, expected) => {
    expect(compute(from, start)).toBe(expected.toISOString());
  });

  it('trừ khoảng nghỉ giữa ca và cả ngày nghỉ', () => {
    expect(
      compute(at(16, '09:50'), at(16, '16:00'), undefined, [
        { startAt: at(16, '10:00'), endAt: at(16, '12:00') },
      ]),
    ).toBe(at(16, '12:20').toISOString());
    expect(
      compute(at(16, '17:50'), at(18, '16:00'), undefined, [
        { startAt: at(17, '00:00'), endAt: at(18, '00:00') },
      ]),
    ).toBe(at(18, '08:20').toISOString());
  });

  it('khoảng nghỉ chồng nhau không bị trừ hai lần', () => {
    expect(
      compute(at(16, '09:50'), at(16, '16:00'), undefined, [
        { startAt: at(16, '10:00'), endAt: at(16, '12:00') },
        { startAt: at(16, '10:30'), endAt: at(16, '11:00') },
      ]),
    ).toBe(at(16, '12:20').toISOString());
  });

  it('bỏ qua ca đang tắt; không có ca nào thì hạn là giờ hẹn', () => {
    expect(
      compute(at(16, '09:00'), at(16, '14:00'), daily('08:00', '18:00', false)),
    ).toBe(at(16, '14:00').toISOString());
  });
});
