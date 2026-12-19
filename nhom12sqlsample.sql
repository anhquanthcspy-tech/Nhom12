DROP DATABASE IF EXISTS room_borrow_management;

CREATE DATABASE room_borrow_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE room_borrow_management;

-- 1. Bảng User (Người dùng)
CREATE TABLE users (
    user_id VARCHAR(20) NOT NULL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    phone VARCHAR(15) NULL,
    role VARCHAR(20) NOT NULL,
    CONSTRAINT chk_users_role CHECK (role IN ('Admin', 'Member'))
);

-- 2. Bảng Room (Phòng học)
CREATE TABLE rooms (
    room_id VARCHAR(20) NOT NULL PRIMARY KEY,
    room_name VARCHAR(50) NOT NULL,
    building VARCHAR(50) NOT NULL,
    capacity INT NOT NULL,
    equipment TEXT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Active',
    CONSTRAINT chk_rooms_capacity CHECK (capacity > 0),
    CONSTRAINT chk_rooms_status CHECK (status IN ('Active', 'Maintenance'))
);

-- 3. Bảng Booking (Phiếu mượn phòng)
CREATE TABLE bookings (
    booking_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(20) NOT NULL,
    room_id VARCHAR(20) NOT NULL,
    booking_date DATE NOT NULL,
    shift VARCHAR(50) NOT NULL,
    purpose TEXT NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Pending',
    reject_reason VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT fk_bookings_room FOREIGN KEY (room_id) REFERENCES rooms(room_id),
    CONSTRAINT chk_bookings_status CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
    CONSTRAINT chk_bookings_reject_reason CHECK (status <> 'Rejected' OR (reject_reason IS NOT NULL AND TRIM(reject_reason) <> '')),
    INDEX idx_bookings_room_date_shift (room_id, booking_date, shift, status),
    INDEX idx_bookings_user_created (user_id, created_at)
);

-- 4. Bảng Schedule (Lịch học cố định)
CREATE TABLE schedules (
    schedule_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    room_id VARCHAR(20) NOT NULL,
    day_of_week INT NOT NULL,
    shift VARCHAR(50) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    CONSTRAINT fk_schedules_room FOREIGN KEY (room_id) REFERENCES rooms(room_id),
    CONSTRAINT chk_schedules_day_of_week CHECK (day_of_week BETWEEN 2 AND 8),
    CONSTRAINT chk_schedules_time_range CHECK (end_time > start_time),
    INDEX idx_schedules_room_day_shift (room_id, day_of_week, shift)
);

-- 5. Bảng Notification (Thông báo)
CREATE TABLE notifications (
    notification_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(20) NOT NULL,
    content VARCHAR(500) NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT chk_notifications_is_read CHECK (is_read IN (0, 1)),
    INDEX idx_notifications_user_read (user_id, is_read, created_at)
);

-- ==========================================
-- DỮ LIỆU MẪU (SAMPLE DATA)
-- ==========================================

INSERT INTO users (user_id, username, password, full_name, email, phone, role) VALUES
('ADMIN01', 'admin_qlp', '$2b$10$samplehashadmin0000000000000000000000000000000000000000', 'Nguyễn Văn Quản Lý', 'admin.phonghoc@hust.edu.vn', '0912345678', 'Admin'),
('202414782', 'quan.ha2414782', '$2b$10$samplehashmember00000000000000000000000000000000000000', 'Hoàng Anh Quân', 'quan.ha2414782@sis.hust.edu.vn', '0987654321', 'Member'),
('GV001', 'binh.nt', '$2b$10$samplehashlecturer000000000000000000000000000000000000', 'Nguyễn Thanh Bình', 'binh.nt@hust.edu.vn', '0901122334', 'Member');

INSERT INTO rooms (room_id, room_name, building, capacity, equipment, status) VALUES
('R_D3_502', 'D3-502', 'Nhà D3', 60, 'Máy chiếu, Điều hòa, Micro không dây, Bảng kính', 'Active'),
('R_B1_201', 'B1-201', 'Nhà B1', 40, '35 máy tính thực hành, Máy chiếu, Điều hòa', 'Active'),
('R_D9_401', 'D9-401', 'Nhà D9', 80, 'Máy chiếu đôi, Điều hòa, Hệ thống âm thanh', 'Maintenance');

INSERT INTO schedules (room_id, day_of_week, shift, start_time, end_time) VALUES
('R_D3_502', 2, 'Ca 1', '06:45:00', '09:10:00'),
('R_D3_502', 2, 'Ca 2', '09:20:00', '11:45:00'),
('R_B1_201', 3, 'Ca 3', '12:30:00', '14:55:00'),
('R_B1_201', 5, 'Ca 4', '15:05:00', '17:30:00');

INSERT INTO bookings (user_id, room_id, booking_date, shift, purpose, status, reject_reason, created_at) VALUES
('202414782', 'R_D3_502', '2026-12-10', 'Ca 3', 'Học bù môn Phân tích thiết kế hệ thống (35 người)', 'Pending', NULL, '2026-12-08 08:00:00'),
('GV001', 'R_B1_201', '2026-12-11', 'Ca 2', 'Hướng dẫn thực hành nhóm đồ án (25 người)', 'Approved', NULL, '2026-12-07 14:20:00'),
('202414782', 'R_B1_201', '2026-12-10', 'Ca 3', 'Sinh hoạt nhóm làm bài tập lớn (20 người)', 'Rejected', 'Trùng lịch học cố định của lớp chính khóa trên hệ thống.', '2026-12-07 16:05:00'),
('202414782', 'R_D3_502', '2026-12-09', 'Ca 4', 'Họp nhóm chuẩn bị demo (12 người)', 'Cancelled', NULL, '2026-12-06 10:15:00');

INSERT INTO notifications (user_id, content, is_read, created_at) VALUES
('202414782', 'Đơn mượn phòng D3-502 ngày 2026-12-10 (Ca 3) đã được ghi nhận và đang chờ duyệt.', 0, '2026-12-08 08:00:00'),
('GV001', 'Đơn mượn phòng B1-201 ngày 2026-12-11 (Ca 2) đã được phê duyệt.', 1, '2026-12-07 15:00:00'),
('202414782', 'Đơn mượn phòng B1-201 ngày 2026-12-10 (Ca 3) bị từ chối. Lý do: Trùng lịch học cố định của lớp chính khóa trên hệ thống.', 0, '2026-12-07 16:10:00');

-- Kiểm tra nhanh số lượng bản ghi ở cả 5 bảng
SELECT 'users' AS table_name, COUNT(*) AS total FROM users
UNION ALL SELECT 'rooms', COUNT(*) FROM rooms
UNION ALL SELECT 'schedules', COUNT(*) FROM schedules
UNION ALL SELECT 'bookings', COUNT(*) FROM bookings
UNION ALL SELECT 'notifications', COUNT(*) FROM notifications;