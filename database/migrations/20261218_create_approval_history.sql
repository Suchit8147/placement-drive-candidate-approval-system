-- Migration: Add ApprovalHistory table for DBMS ACID Properties
-- Preserves all existing tables and records.

CREATE TABLE IF NOT EXISTS ApprovalHistory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    transaction_id VARCHAR(30) NOT NULL,
    application_id INT NOT NULL,
    previous_status VARCHAR(30) NOT NULL,
    decision ENUM('Pending', 'Approved', 'Rejected') NOT NULL,
    officer_name VARCHAR(100) NOT NULL,
    remarks VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_approval_history_app FOREIGN KEY (application_id) REFERENCES Applications(id) ON DELETE CASCADE,
    INDEX idx_approval_app_id (application_id),
    INDEX idx_approval_tx_id (transaction_id)
) ENGINE=InnoDB;
