const pool = require('../config/db');

function getScheduleDayOfWeek(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  const jsDay = dateObj.getUTCDay();
  return jsDay === 0 ? 8 : jsDay + 1;
}

async function hasScheduleConflict(roomId, bookingDate, shift, dbConn = pool) {
  const dayOfWeek = getScheduleDayOfWeek(bookingDate);

  const [fixedSchedules] = await dbConn.query(
    `SELECT schedule_id, shift, start_time, end_time
     FROM schedules
     WHERE room_id = ? AND day_of_week = ? AND shift = ?
     LIMIT 1`,
    [roomId, dayOfWeek, shift]
  );

  if (fixedSchedules.length > 0) {
    return {
      conflict: true,
      reason: `Trùng lịch học cố định (${fixedSchedules[0].shift}: ${fixedSchedules[0].start_time} - ${fixedSchedules[0].end_time}).`,
    };
  }

  const [bookedSlots] = await dbConn.query(
    `SELECT booking_id, status
     FROM bookings
     WHERE room_id = ?
       AND booking_date = ?
       AND shift = ?
       AND status IN ('Pending', 'Approved')
     LIMIT 1`,
    [roomId, bookingDate, shift]
  );

  if (bookedSlots.length > 0) {
    return {
      conflict: true,
      reason: `Phòng đã có đơn mượn ở trạng thái ${bookedSlots[0].status} cho ngày ${bookingDate} (${shift}).`,
    };
  }

  return { conflict: false, reason: null };
}

module.exports = { getScheduleDayOfWeek, hasScheduleConflict };