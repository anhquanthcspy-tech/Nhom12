const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { verifyToken, requireAdmin } = require('../middleware/auth');
const { hasScheduleConflict } = require('../utils/conflict');

const router = express.Router();

router.post('/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Vui lòng nhập username và password.' });
    }

    const [rows] = await pool.query(
      'SELECT user_id, username, password, full_name, email, role FROM users WHERE username = ? LIMIT 1',
      [username]
    );
    if (rows.length === 0) {
      return res.status(401).json({ message: 'Sai tài khoản hoặc mật khẩu.' });
    }

    const user = rows[0];
    const isBcryptHash = user.password.startsWith('$2a$') || user.password.startsWith('$2b$');
    const isValid = isBcryptHash
      ? await bcrypt.compare(password, user.password)
      : password === user.password;

    if (!isValid) {
      return res.status(401).json({ message: 'Sai tài khoản hoặc mật khẩu.' });
    }

    const token = jwt.sign(
      { user_id: user.user_id, username: user.username, full_name: user.full_name, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      user: {
        user_id: user.user_id,
        username: user.username,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi máy chủ khi đăng nhập.', error: err.message });
  }
});

router.get('/rooms', async (req, res) => {
  try {
    const [rooms] = await pool.query('SELECT * FROM rooms ORDER BY building, room_name');
    res.json(rooms);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách phòng.', error: err.message });
  }
});

router.get('/rooms/available', async (req, res) => {
  try {
    const { date, shift, building, min_capacity, equipment } = req.query;
    if (!date || !shift) {
      return res.status(400).json({ message: 'Cần truyền tham số date và shift.' });
    }

    let sql = `SELECT * FROM rooms WHERE status = 'Active'`;
    const params = [];

    if (building) {
      sql += ' AND building = ?';
      params.push(building);
    }
    if (min_capacity) {
      sql += ' AND capacity >= ?';
      params.push(Number(min_capacity));
    }
    if (equipment) {
      sql += ' AND equipment LIKE ?';
      params.push(`%${equipment}%`);
    }
    sql += ' ORDER BY building, room_name';

    const [candidateRooms] = await pool.query(sql, params);
    const availableRooms = [];

    for (const room of candidateRooms) {
      const check = await hasScheduleConflict(room.room_id, date, shift);
      if (!check.conflict) {
        availableRooms.push(room);
      }
    }

    res.json({ date, shift, total: availableRooms.length, rooms: availableRooms });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi tra cứu phòng trống.', error: err.message });
  }
});

router.post('/rooms', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { room_id, room_name, building, capacity, equipment, status = 'Active' } = req.body;
    if (!room_id || !room_name || !building || !capacity) {
      return res.status(400).json({ message: 'Thiếu thông tin bắt buộc của phòng.' });
    }

    await pool.query(
      `INSERT INTO rooms (room_id, room_name, building, capacity, equipment, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [room_id, room_name, building, Number(capacity), equipment || null, status]
    );
    res.status(201).json({ message: 'Thêm phòng thành công.' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi thêm phòng.', error: err.message });
  }
});

router.put('/rooms/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { room_name, building, capacity, equipment, status } = req.body;
    const [result] = await pool.query(
      `UPDATE rooms
       SET room_name = COALESCE(?, room_name),
           building = COALESCE(?, building),
           capacity = COALESCE(?, capacity),
           equipment = COALESCE(?, equipment),
           status = COALESCE(?, status)
       WHERE room_id = ?`,
      [room_name, building, capacity ? Number(capacity) : null, equipment, status, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy phòng.' });
    }
    res.json({ message: 'Cập nhật phòng thành công.' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi cập nhật phòng.', error: err.message });
  }
});

router.get('/schedules', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.*, r.room_name, r.building
       FROM schedules s
       JOIN rooms r ON s.room_id = r.room_id
       ORDER BY s.day_of_week, s.start_time, r.room_name`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy lịch học cố định.', error: err.message });
  }
});

router.post('/schedules', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { room_id, day_of_week, shift, start_time, end_time } = req.body;
    if (!room_id || !day_of_week || !shift || !start_time || !end_time) {
      return res.status(400).json({ message: 'Thiếu thông tin lịch học cố định.' });
    }

    const [result] = await pool.query(
      `INSERT INTO schedules (room_id, day_of_week, shift, start_time, end_time)
       VALUES (?, ?, ?, ?, ?)`,
      [room_id, Number(day_of_week), shift, start_time, end_time]
    );
    res.status(201).json({ message: 'Thêm lịch cố định thành công.', schedule_id: result.insertId });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi thêm lịch cố định.', error: err.message });
  }
});

router.delete('/schedules/:id', verifyToken, requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM schedules WHERE schedule_id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy lịch cố định.' });
    }
    res.json({ message: 'Xóa lịch cố định thành công.' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi xóa lịch cố định.', error: err.message });
  }
});

router.post('/bookings', verifyToken, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { room_id, booking_date, shift, purpose } = req.body;
    if (!room_id || !booking_date || !shift || !purpose) {
      conn.release();
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ room_id, booking_date, shift, purpose.' });
    }

    await conn.beginTransaction();

    const [rooms] = await conn.query(
      'SELECT room_id, room_name, status FROM rooms WHERE room_id = ? LIMIT 1',
      [room_id]
    );
    if (rooms.length === 0) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ message: 'Phòng không tồn tại.' });
    }
    if (rooms[0].status !== 'Active') {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ message: 'Phòng đang bảo trì, tạm ngưng cho mượn.' });
    }

    const check = await hasScheduleConflict(room_id, booking_date, shift, conn);
    if (check.conflict) {
      await conn.rollback();
      conn.release();
      return res.status(409).json({ message: check.reason });
    }

    const [insertRes] = await conn.query(
      `INSERT INTO bookings (user_id, room_id, booking_date, shift, purpose, status)
       VALUES (?, ?, ?, ?, ?, 'Pending')`,
      [req.user.user_id, room_id, booking_date, shift, purpose]
    );

    await conn.query(
      `INSERT INTO notifications (user_id, content)
       VALUES (?, ?)`,
      [
        req.user.user_id,
        `Đơn mượn phòng ${rooms[0].room_name} ngày ${booking_date} (${shift}) đã được gửi và đang chờ duyệt.`,
      ]
    );

    await conn.commit();
    conn.release();

    res.status(201).json({
      message: 'Gửi đơn mượn phòng thành công.',
      booking_id: insertRes.insertId,
      status: 'Pending',
    });
  } catch (err) {
    await conn.rollback();
    conn.release();
    res.status(500).json({ message: 'Lỗi tạo đơn mượn phòng.', error: err.message });
  }
});

router.get('/bookings/my', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT b.*, r.room_name, r.building
       FROM bookings b
       JOIN rooms r ON b.room_id = r.room_id
       WHERE b.user_id = ?
       ORDER BY b.created_at DESC`,
      [req.user.user_id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy lịch sử đơn mượn.', error: err.message });
  }
});

router.patch('/bookings/:id/cancel', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM bookings WHERE booking_id = ? LIMIT 1', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy đơn mượn.' });
    }

    const booking = rows[0];
    if (booking.user_id !== req.user.user_id && req.user.role !== 'Admin') {
      return res.status(403).json({ message: 'Bạn không có quyền hủy đơn này.' });
    }
    if (!['Pending', 'Approved'].includes(booking.status)) {
      return res.status(400).json({ message: `Không thể hủy đơn ở trạng thái ${booking.status}.` });
    }

    await pool.query(`UPDATE bookings SET status = 'Cancelled' WHERE booking_id = ?`, [req.params.id]);
    res.json({ message: 'Hủy đơn mượn phòng thành công.', status: 'Cancelled' });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi hủy đơn mượn.', error: err.message });
  }
});

router.get('/bookings', verifyToken, requireAdmin, async (req, res) => {
  try {
    const { status } = req.query;
    let sql = `SELECT b.*, r.room_name, r.building, u.full_name, u.email
               FROM bookings b
               JOIN rooms r ON b.room_id = r.room_id
               JOIN users u ON b.user_id = u.user_id`;
    const params = [];

    if (status) {
      sql += ' WHERE b.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY b.created_at DESC';

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy danh sách đơn.', error: err.message });
  }
});

router.patch('/bookings/:id/review', verifyToken, requireAdmin, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { action, reject_reason } = req.body;
    if (!['approve', 'reject'].includes(action)) {
      conn.release();
      return res.status(400).json({ message: "action phải là 'approve' hoặc 'reject'." });
    }
    if (action === 'reject' && (!reject_reason || !reject_reason.trim())) {
      conn.release();
      return res.status(400).json({ message: 'Vui lòng nhập lý do từ chối.' });
    }

    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT b.*, r.room_name
       FROM bookings b
       JOIN rooms r ON b.room_id = r.room_id
       WHERE b.booking_id = ? LIMIT 1`,
      [req.params.id]
    );
    if (rows.length === 0) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ message: 'Không tìm thấy đơn mượn.' });
    }

    const booking = rows[0];
    if (booking.status !== 'Pending') {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ message: `Đơn hiện ở trạng thái ${booking.status}, không thể duyệt lại.` });
    }

    if (action === 'approve') {
      const [otherApproved] = await conn.query(
        `SELECT booking_id FROM bookings
         WHERE room_id = ? AND booking_date = ? AND shift = ?
           AND status = 'Approved' AND booking_id <> ? LIMIT 1`,
        [booking.room_id, booking.booking_date, booking.shift, booking.booking_id]
      );
      if (otherApproved.length > 0) {
        await conn.rollback();
        conn.release();
        return res.status(409).json({ message: 'Khung giờ này đã có đơn khác được duyệt.' });
      }

      await conn.query(
        `UPDATE bookings SET status = 'Approved', reject_reason = NULL WHERE booking_id = ?`,
        [booking.booking_id]
      );
      await conn.query(
        `INSERT INTO notifications (user_id, content) VALUES (?, ?)`,
        [
          booking.user_id,
          `Đơn mượn phòng ${booking.room_name} ngày ${booking.booking_date} (${booking.shift}) đã được PHÊ DUYỆT.`,
        ]
      );
    } else {
      await conn.query(
        `UPDATE bookings SET status = 'Rejected', reject_reason = ? WHERE booking_id = ?`,
        [reject_reason.trim(), booking.booking_id]
      );
      await conn.query(
        `INSERT INTO notifications (user_id, content) VALUES (?, ?)`,
        [
          booking.user_id,
          `Đơn mượn phòng ${booking.room_name} ngày ${booking.booking_date} (${booking.shift}) bị TỪ CHỐI. Lý do: ${reject_reason.trim()}`,
        ]
      );
    }

    await conn.commit();
    conn.release();
    res.json({ message: 'Cập nhật trạng thái đơn thành công.' });
  } catch (err) {
    await conn.rollback();
    conn.release();
    res.status(500).json({ message: 'Lỗi xét duyệt đơn.', error: err.message });
  }
});

router.get('/notifications', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.user_id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy thông báo.', error: err.message });
  }
});

router.get('/stats/summary', verifyToken, requireAdmin, async (req, res) => {
  try {
    const [byRoom] = await pool.query(
      `SELECT r.room_id, r.room_name, r.building, COUNT(b.booking_id) AS total_bookings
       FROM rooms r
       LEFT JOIN bookings b ON r.room_id = b.room_id AND b.status = 'Approved'
       GROUP BY r.room_id, r.room_name, r.building
       ORDER BY total_bookings DESC`
    );

    const [byStatus] = await pool.query(
      `SELECT status, COUNT(*) AS count FROM bookings GROUP BY status`
    );

    res.json({ byRoom, byStatus });
  } catch (err) {
    res.status(500).json({ message: 'Lỗi lấy thống kê.', error: err.message });
  }
});

module.exports = router;