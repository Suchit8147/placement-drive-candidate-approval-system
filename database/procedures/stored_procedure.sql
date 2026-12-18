-- =====================================================================
-- DBMS Engine: Stored Procedures for Placement Drive & Candidate Approval
-- Database: placement_management (MySQL / MariaDB InnoDB)
-- Procedures:
--   1. sp_update_application_status
--   2. sp_approve_candidate
--   3. sp_schedule_interview
--   4. sp_record_interview_result
--   5. sp_mark_final_selection
-- =====================================================================

USE placement_management;

DROP PROCEDURE IF EXISTS sp_update_application_status;
DROP PROCEDURE IF EXISTS sp_approve_candidate;
DROP PROCEDURE IF EXISTS sp_schedule_interview;
DROP PROCEDURE IF EXISTS sp_record_interview_result;
DROP PROCEDURE IF EXISTS sp_mark_final_selection;

DELIMITER $$

-- ---------------------------------------------------------------------
-- 1. Update Candidate Application Status
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_update_application_status (
    IN p_application_id INT,
    IN p_new_status VARCHAR(20),
    IN p_remarks VARCHAR(255),
    OUT p_rows_affected INT,
    OUT p_message VARCHAR(255)
)
BEGIN
    DECLARE v_exists INT DEFAULT 0;

    SELECT COUNT(*) INTO v_exists FROM Applications WHERE id = p_application_id;

    IF v_exists = 0 THEN
        SET p_rows_affected = 0;
        SET p_message = CONCAT('Error: Application ID ', p_application_id, ' does not exist.');
    ELSEIF p_new_status NOT IN ('applied', 'shortlisted', 'in_progress', 'selected', 'rejected') THEN
        SET p_rows_affected = 0;
        SET p_message = CONCAT('Error: Invalid status: ', p_new_status);
    ELSE
        UPDATE Applications
        SET status = p_new_status,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = p_application_id;

        SET p_rows_affected = ROW_COUNT();
        SET p_message = CONCAT('Success: Application #', p_application_id, ' status updated to ', p_new_status);
    END IF;
END$$

-- ---------------------------------------------------------------------
-- 2. Approve Candidate (Shortlist + Audit ApprovalHistory Atomically)
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_approve_candidate (
    IN p_application_id INT,
    IN p_officer_name VARCHAR(100),
    IN p_remarks VARCHAR(255),
    OUT p_success BOOLEAN,
    OUT p_message VARCHAR(255)
)
proc_approve: BEGIN
    DECLARE v_exists INT DEFAULT 0;
    DECLARE v_prev_status VARCHAR(30);
    DECLARE v_student_user_id INT;
    DECLARE v_drive_title VARCHAR(150);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_success = FALSE;
        SET p_message = 'Error: Database error occurred while approving candidate. Transaction rolled back.';
    END;

    IF p_officer_name IS NULL OR TRIM(p_officer_name) = '' THEN
        SET p_success = FALSE;
        SET p_message = 'Error: Officer name is required.';
        LEAVE proc_approve;
    END IF;

    START TRANSACTION;

    SELECT COUNT(*) INTO v_exists FROM Applications WHERE id = p_application_id;
    IF v_exists = 0 THEN
        ROLLBACK;
        SET p_success = FALSE;
        SET p_message = CONCAT('Error: Application #', p_application_id, ' does not exist.');
        LEAVE proc_approve;
    END IF;

    SELECT a.status, s.user_id, pd.title
    INTO v_prev_status, v_student_user_id, v_drive_title
    FROM Applications a
    JOIN Students s ON s.id = a.student_id
    JOIN PlacementDrives pd ON pd.id = a.drive_id
    WHERE a.id = p_application_id
    FOR UPDATE;

    UPDATE Applications
    SET status = 'shortlisted',
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_application_id;

    INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks)
    VALUES (
        CONCAT('SP-', p_application_id, '-', UNIX_TIMESTAMP()),
        p_application_id,
        v_prev_status,
        'Approved',
        TRIM(p_officer_name),
        COALESCE(p_remarks, CONCAT('Approved for ', v_drive_title))
    );

    INSERT INTO Notifications (user_id, title, message, status)
    VALUES (
        v_student_user_id,
        CONCAT('Application Approved: ', v_drive_title),
        CONCAT('Your application #', p_application_id, ' for ', v_drive_title, ' has been approved by ', TRIM(p_officer_name), '.'),
        'unread'
    );

    COMMIT;
    SET p_success = TRUE;
    SET p_message = CONCAT('Success: Application #', p_application_id, ' approved and logged to ApprovalHistory.');
END$$

-- ---------------------------------------------------------------------
-- 3. Schedule Interview (With Conflict Resource Allocation Checks)
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_schedule_interview (
    IN p_application_id INT,
    IN p_round_id INT,
    IN p_room_id INT,
    IN p_interviewer_id INT,
    IN p_start_time DATETIME,
    IN p_end_time DATETIME,
    IN p_notes VARCHAR(255),
    OUT p_schedule_id INT,
    OUT p_success BOOLEAN,
    OUT p_message VARCHAR(255)
)
proc_sched: BEGIN
    DECLARE v_app_exists INT DEFAULT 0;
    DECLARE v_round_exists INT DEFAULT 0;
    DECLARE v_room_exists INT DEFAULT 0;
    DECLARE v_inv_exists INT DEFAULT 0;
    DECLARE v_room_conflict INT DEFAULT 0;
    DECLARE v_inv_conflict INT DEFAULT 0;
    DECLARE v_cand_conflict INT DEFAULT 0;
    DECLARE v_student_id INT;
    DECLARE v_student_user_id INT;
    DECLARE v_room_number VARCHAR(30);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_schedule_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Database error occurred while scheduling interview. Transaction rolled back.';
    END;

    IF p_start_time IS NULL OR p_end_time IS NULL OR p_end_time <= p_start_time THEN
        SET p_schedule_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Invalid interview time window (end_time must be after start_time).';
        LEAVE proc_sched;
    END IF;

    SELECT COUNT(*) INTO v_app_exists FROM Applications WHERE id = p_application_id;
    SELECT COUNT(*) INTO v_round_exists FROM InterviewRounds WHERE id = p_round_id;
    SELECT COUNT(*) INTO v_room_exists FROM Rooms WHERE id = p_room_id AND is_active = TRUE;
    SELECT COUNT(*) INTO v_inv_exists FROM Interviewers WHERE id = p_interviewer_id;

    IF v_app_exists = 0 OR v_round_exists = 0 OR v_room_exists = 0 OR v_inv_exists = 0 THEN
        SET p_schedule_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Invalid application, round, active room, or interviewer reference.';
        LEAVE proc_sched;
    END IF;

    START TRANSACTION;

    SELECT a.student_id, s.user_id INTO v_student_id, v_student_user_id
    FROM Applications a
    JOIN Students s ON s.id = a.student_id
    WHERE a.id = p_application_id;

    SELECT room_number INTO v_room_number FROM Rooms WHERE id = p_room_id;

    -- Check Room conflict
    SELECT COUNT(*) INTO v_room_conflict
    FROM InterviewSchedules
    WHERE room_id = p_room_id AND status = 'scheduled'
      AND start_time < p_end_time AND end_time > p_start_time;

    IF v_room_conflict > 0 THEN
        ROLLBACK;
        SET p_schedule_id = NULL;
        SET p_success = FALSE;
        SET p_message = CONCAT('Error: Room ', v_room_number, ' already has a conflicting schedule in this time slot.');
        LEAVE proc_sched;
    END IF;

    -- Check Interviewer conflict
    SELECT COUNT(*) INTO v_inv_conflict
    FROM InterviewSchedules
    WHERE interviewer_id = p_interviewer_id AND status = 'scheduled'
      AND start_time < p_end_time AND end_time > p_start_time;

    IF v_inv_conflict > 0 THEN
        ROLLBACK;
        SET p_schedule_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Selected interviewer is already booked in this time slot.';
        LEAVE proc_sched;
    END IF;

    -- Check Candidate conflict
    SELECT COUNT(*) INTO v_cand_conflict
    FROM InterviewSchedules sch
    JOIN Applications a ON a.id = sch.application_id
    WHERE a.student_id = v_student_id AND sch.status = 'scheduled'
      AND sch.start_time < p_end_time AND sch.end_time > p_start_time;

    IF v_cand_conflict > 0 THEN
        ROLLBACK;
        SET p_schedule_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Candidate already has another interview scheduled in this time slot.';
        LEAVE proc_sched;
    END IF;

    INSERT INTO InterviewSchedules (application_id, round_id, room_id, interviewer_id, start_time, end_time, status, notes)
    VALUES (p_application_id, p_round_id, p_room_id, p_interviewer_id, p_start_time, p_end_time, 'scheduled', p_notes);

    SET p_schedule_id = LAST_INSERT_ID();

    UPDATE Applications
    SET status = 'in_progress',
        current_round_id = p_round_id,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_application_id;

    INSERT INTO Notifications (user_id, title, message, status)
    VALUES (
        v_student_user_id,
        'Interview Scheduled',
        CONCAT('Your interview is scheduled in ', v_room_number, ' from ', DATE_FORMAT(p_start_time, '%d-%m-%Y %h:%i %p'), ' to ', DATE_FORMAT(p_end_time, '%h:%i %p'), '.'),
        'unread'
    );

    COMMIT;
    SET p_success = TRUE;
    SET p_message = CONCAT('Success: Interview scheduled (#', p_schedule_id, ') in ', v_room_number, '.');
END$$

-- ---------------------------------------------------------------------
-- 4. Record Interview Result
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_record_interview_result (
    IN p_application_id INT,
    IN p_schedule_id INT,
    IN p_total_score DECIMAL(5, 2),
    IN p_decision VARCHAR(20),
    IN p_remarks VARCHAR(255),
    OUT p_result_id INT,
    OUT p_success BOOLEAN,
    OUT p_message VARCHAR(255)
)
proc_result: BEGIN
    DECLARE v_app_exists INT DEFAULT 0;
    DECLARE v_dup_result INT DEFAULT 0;
    DECLARE v_new_app_status VARCHAR(20);
    DECLARE v_prev_status VARCHAR(30);
    DECLARE v_student_user_id INT;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_result_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Database error occurred while recording interview result. Transaction rolled back.';
    END;

    IF p_decision NOT IN ('selected', 'rejected', 'on_hold') THEN
        SET p_result_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Decision must be selected, rejected, or on_hold.';
        LEAVE proc_result;
    END IF;

    IF p_total_score IS NULL OR p_total_score < 0.00 OR p_total_score > 100.00 THEN
        SET p_result_id = NULL;
        SET p_success = FALSE;
        SET p_message = 'Error: Total score must be between 0.00 and 100.00.';
        LEAVE proc_result;
    END IF;

    SELECT COUNT(*) INTO v_app_exists FROM Applications WHERE id = p_application_id;
    IF v_app_exists = 0 THEN
        SET p_result_id = NULL;
        SET p_success = FALSE;
        SET p_message = CONCAT('Error: Application #', p_application_id, ' does not exist.');
        LEAVE proc_result;
    END IF;

    SELECT COUNT(*) INTO v_dup_result FROM Results WHERE application_id = p_application_id;
    IF v_dup_result > 0 THEN
        SET p_result_id = NULL;
        SET p_success = FALSE;
        SET p_message = CONCAT('Error: Result already exists for Application #', p_application_id, '.');
        LEAVE proc_result;
    END IF;

    START TRANSACTION;

    SELECT a.status, s.user_id INTO v_prev_status, v_student_user_id
    FROM Applications a
    JOIN Students s ON s.id = a.student_id
    WHERE a.id = p_application_id
    FOR UPDATE;

    INSERT INTO Results (application_id, schedule_id, total_score, decision, remarks)
    VALUES (p_application_id, p_schedule_id, p_total_score, p_decision, p_remarks);

    SET p_result_id = LAST_INSERT_ID();

    IF p_schedule_id IS NOT NULL THEN
        UPDATE InterviewSchedules SET status = 'completed' WHERE id = p_schedule_id;
    END IF;

    SET v_new_app_status = IF(p_decision = 'on_hold', 'in_progress', p_decision);

    UPDATE Applications
    SET status = v_new_app_status,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_application_id;

    INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks)
    VALUES (
        CONCAT('RES-', p_application_id, '-', UNIX_TIMESTAMP()),
        p_application_id,
        v_prev_status,
        IF(p_decision = 'selected', 'Approved', IF(p_decision = 'rejected', 'Rejected', 'Pending')),
        'Interview Panel',
        COALESCE(p_remarks, CONCAT('Score: ', p_total_score, '/100'))
    );

    INSERT INTO Notifications (user_id, title, message, status)
    VALUES (
        v_student_user_id,
        CONCAT('Interview Result Declared: ', UPPER(p_decision)),
        CONCAT('Your interview evaluation for Application #', p_application_id, ' is recorded: ', UPPER(p_decision), ' (Score: ', p_total_score, '/100).'),
        'unread'
    );

    COMMIT;
    SET p_success = TRUE;
    SET p_message = CONCAT('Success: Result #', p_result_id, ' recorded (', p_decision, ') for Application #', p_application_id, '.');
END$$

-- ---------------------------------------------------------------------
-- 5. Mark Final Selection Status
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_mark_final_selection (
    IN p_application_id INT,
    IN p_final_status VARCHAR(20),
    IN p_officer_name VARCHAR(100),
    IN p_remarks VARCHAR(255),
    OUT p_success BOOLEAN,
    OUT p_message VARCHAR(255)
)
proc_final: BEGIN
    DECLARE v_exists INT DEFAULT 0;
    DECLARE v_prev_status VARCHAR(30);
    DECLARE v_student_user_id INT;
    DECLARE v_drive_title VARCHAR(150);
    DECLARE v_company_name VARCHAR(150);

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET p_success = FALSE;
        SET p_message = 'Error: Database error occurred while marking final selection. Transaction rolled back.';
    END;

    IF p_final_status NOT IN ('selected', 'rejected') THEN
        SET p_success = FALSE;
        SET p_message = 'Error: Final selection status must be selected or rejected.';
        LEAVE proc_final;
    END IF;

    IF p_officer_name IS NULL OR TRIM(p_officer_name) = '' THEN
        SET p_success = FALSE;
        SET p_message = 'Error: Officer name is required.';
        LEAVE proc_final;
    END IF;

    SELECT COUNT(*) INTO v_exists FROM Applications WHERE id = p_application_id;
    IF v_exists = 0 THEN
        SET p_success = FALSE;
        SET p_message = CONCAT('Error: Application #', p_application_id, ' does not exist.');
        LEAVE proc_final;
    END IF;

    START TRANSACTION;

    SELECT a.status, s.user_id, pd.title, c.company_name
    INTO v_prev_status, v_student_user_id, v_drive_title, v_company_name
    FROM Applications a
    JOIN Students s ON s.id = a.student_id
    JOIN PlacementDrives pd ON pd.id = a.drive_id
    JOIN Companies c ON c.id = pd.company_id
    WHERE a.id = p_application_id
    FOR UPDATE;

    UPDATE Applications
    SET status = p_final_status,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_application_id;

    INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks)
    VALUES (
        CONCAT('FIN-', p_application_id, '-', UNIX_TIMESTAMP()),
        p_application_id,
        v_prev_status,
        IF(p_final_status = 'selected', 'Approved', 'Rejected'),
        TRIM(p_officer_name),
        COALESCE(p_remarks, CONCAT('Final selection marked as ', p_final_status))
    );

    INSERT INTO Notifications (user_id, title, message, status)
    VALUES (
        v_student_user_id,
        CONCAT('Final Selection Decision: ', UPPER(p_final_status)),
        CONCAT('Final decision for ', v_company_name, ' (', v_drive_title, '): ', UPPER(p_final_status), '.'),
        'unread'
    );

    COMMIT;
    SET p_success = TRUE;
    SET p_message = CONCAT('Success: Application #', p_application_id, ' marked as ', p_final_status, '.');
END$$

DELIMITER ;
