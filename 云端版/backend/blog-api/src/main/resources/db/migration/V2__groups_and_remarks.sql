ALTER TABLE article
    ADD COLUMN publish_scope VARCHAR(20) NOT NULL DEFAULT 'public' AFTER visibility;

ALTER TABLE user_message
    ADD COLUMN message_type VARCHAR(30) NOT NULL DEFAULT 'text' AFTER content,
    ADD COLUMN related_id BIGINT NULL AFTER message_type;

CREATE TABLE user_group (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(80) NOT NULL,
    owner_id BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'forming',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_group_owner FOREIGN KEY (owner_id) REFERENCES user(id) ON DELETE CASCADE,
    INDEX idx_group_owner (owner_id),
    INDEX idx_group_status (status)
);

CREATE TABLE group_member (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    group_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'member',
    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_member_group FOREIGN KEY (group_id) REFERENCES user_group(id) ON DELETE CASCADE,
    CONSTRAINT fk_member_user FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE,
    UNIQUE KEY uk_group_member (group_id, user_id),
    INDEX idx_member_user (user_id)
);

CREATE TABLE group_invitation (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    group_id BIGINT NOT NULL,
    inviter_id BIGINT NOT NULL,
    invitee_id BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    responded_at DATETIME NULL,
    CONSTRAINT fk_invitation_group FOREIGN KEY (group_id) REFERENCES user_group(id) ON DELETE CASCADE,
    CONSTRAINT fk_invitation_inviter FOREIGN KEY (inviter_id) REFERENCES user(id) ON DELETE CASCADE,
    CONSTRAINT fk_invitation_invitee FOREIGN KEY (invitee_id) REFERENCES user(id) ON DELETE CASCADE,
    UNIQUE KEY uk_group_invitee (group_id, invitee_id),
    INDEX idx_invitee_status (invitee_id, status)
);

CREATE TABLE article_group (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    article_id BIGINT NOT NULL,
    group_id BIGINT NOT NULL,
    CONSTRAINT fk_article_group_article FOREIGN KEY (article_id) REFERENCES article(id) ON DELETE CASCADE,
    CONSTRAINT fk_article_group_group FOREIGN KEY (group_id) REFERENCES user_group(id) ON DELETE CASCADE,
    UNIQUE KEY uk_article_group (article_id, group_id),
    INDEX idx_article_group_group (group_id)
);

CREATE TABLE user_remark (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    owner_id BIGINT NOT NULL,
    target_user_id BIGINT NOT NULL,
    remark VARCHAR(50) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_remark_owner FOREIGN KEY (owner_id) REFERENCES user(id) ON DELETE CASCADE,
    CONSTRAINT fk_remark_target FOREIGN KEY (target_user_id) REFERENCES user(id) ON DELETE CASCADE,
    UNIQUE KEY uk_user_remark (owner_id, target_user_id)
);

CREATE TABLE group_remark (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    owner_id BIGINT NOT NULL,
    group_id BIGINT NOT NULL,
    remark VARCHAR(50) NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_group_remark_owner FOREIGN KEY (owner_id) REFERENCES user(id) ON DELETE CASCADE,
    CONSTRAINT fk_group_remark_group FOREIGN KEY (group_id) REFERENCES user_group(id) ON DELETE CASCADE,
    UNIQUE KEY uk_group_remark (owner_id, group_id)
);
