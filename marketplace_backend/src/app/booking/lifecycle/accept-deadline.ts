import { ProviderAvailability } from 'src/app/scheduling/entities/provider-availability.entity';
import { ProviderTimeOff } from 'src/app/scheduling/entities/provider-time-off.entity';
import type {
  AvailabilityWindow,
  TimeRange,
} from 'src/app/scheduling/slot-calculator';
import {
  addDays,
  dayOfWeekOf,
  timeToMinutes,
  todayInVietnam,
  vnDateTime,
} from 'src/shared/utils/vn-time';
import { EntityManager, LessThan, MoreThan } from 'typeorm';
import { ACCEPT_WORKING_MS } from './lifecycle-rules';

/**
 * Hạn nhận đơn: lúc thợ đã có đủ 30 phút làm việc cộng dồn kể từ khi đặt, nhưng không muộn hơn giờ hẹn.
 * Chỉ cộng thời gian trong ca đang bật (giờ Việt Nam), trừ các khoảng nghỉ.
 */
export function computeAcceptDeadline(input: {
  from: Date;
  scheduledStartAt: Date;
  windows: AvailabilityWindow[];
  timeOffs: TimeRange[];
}): Date {
  const end = input.scheduledStartAt.getTime();
  const lastDate = todayInVietnam(input.scheduledStartAt);
  const windows = input.windows
    .filter((window) => window.isActive)
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  const timeOffs = [...input.timeOffs].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime(),
  );
  let remaining = ACCEPT_WORKING_MS;

  for (
    let date = todayInVietnam(input.from);
    date <= lastDate;
    date = addDays(date, 1)
  ) {
    for (const window of windows) {
      if (window.dayOfWeek !== dayOfWeekOf(date)) continue;
      let cursor = Math.max(
        vnDateTime(date, window.startTime).getTime(),
        input.from.getTime(),
      );
      const windowEnd = Math.min(
        vnDateTime(date, window.endTime).getTime(),
        end,
      );
      // Đi qua từng đoạn làm việc nằm giữa các khoảng nghỉ
      for (const off of [...timeOffs, null]) {
        const segmentEnd = Math.min(
          windowEnd,
          off ? off.startAt.getTime() : windowEnd,
        );
        if (segmentEnd > cursor) {
          if (segmentEnd - cursor >= remaining) {
            return new Date(cursor + remaining);
          }
          remaining -= segmentEnd - cursor;
        }
        if (off) cursor = Math.max(cursor, off.endAt.getTime());
      }
    }
  }
  return new Date(end);
}

export async function loadAcceptDeadline(
  manager: EntityManager,
  providerId: string,
  from: Date,
  scheduledStartAt: Date,
): Promise<Date> {
  const [windows, timeOffs] = await Promise.all([
    manager
      .getRepository(ProviderAvailability)
      .find({ where: { providerId, isActive: true } }),
    manager.getRepository(ProviderTimeOff).find({
      where: {
        providerId,
        startAt: LessThan(scheduledStartAt),
        endAt: MoreThan(from),
      },
    }),
  ]);
  return computeAcceptDeadline({ from, scheduledStartAt, windows, timeOffs });
}
